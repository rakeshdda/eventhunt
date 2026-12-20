const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const redisClient = require("../redis");

const authenticateToken = require("../middleware/auth");

const { sendLoginOTP } = require("../utils/email");

const { generateOTP, hashOTP } = require("../utils/otp");

const router = express.Router();

const demoEmails = (process.env.DEMO_EMAILS || "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const validateSignup = (req, res, next) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({
      message: "Name, email and password are required",
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      message: "Password must be at least 8 characters",
    });
  }

  next();
};

router.post("/signup", validateSignup, async function (req, res) {
  try {
    const { name, email, password } = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (name, email, password)
             VALUES ($1, $2, $3)
             RETURNING id, name, email, created_at`,
      [name, email, hashedPassword],
    );

    res.status(201).json({
      message: "User created successfully",
      user: result.rows[0],
    });
  } catch (error) {
    console.log(error);

    if (error.code == "23505") {
      return res.status(409).json({
        message: "Email already resistered",
      });
    }

    res.status(500).json({
      message: "Something went wrong",
    });
  }
});

router.post("/login", async function (req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const isBlocked = await redisClient.get(`login-block:${email}`);

    if (isBlocked) {
      return res.status(429).json({
        message: "Login attempt limit exceeded.Please retry after 20 minutes.",
      });
    }

    const isPassWordBlocked = await redisClient.get(`pw-block:${email}`);

    if (isPassWordBlocked) {
      return res.status(429).json({
        message: "Too many incorrect password. Please retry after 20 minutes.",
      });
    }

    const result = await pool.query(
      `SELECT * FROM users
      WHERE email =$1`,
      [email],
    );

    if (result.rows.length === 0) {
      const fails = await redisClient.incr(`pw-fails:${email}`);

      if (fails === 1) {
        await redisClient.expire(`pw-fails:${email}`, 1200);
      }
      if (fails >= 5) {
        await redisClient.set(`pw-block:${email}`, "blocked", { EX: 1200 });

        return res.status(429).json({
          message:
            "Entered wrong password many times.Please retry after 20 minutes.",
        });
      }

      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const user = result.rows[0];

    const isPasswordCorrect = await bcrypt.compare(password, user.password);

    if (!isPasswordCorrect) {
      const fails = await redisClient.incr(`pw-fails:${email}`);

      if (fails === 1) {
        await redisClient.expire(`pw-fails:${email}`, 1200);
      }
      if (fails >= 5) {
        await redisClient.set(`pw-block:${email}`, "blocked", { EX: 1200 });

        return res.status(429).json({
          message:
            "Entered wrong password many times.Please retry after 20 minutes.",
        });
      }

      return res.status(401).json({
        message: "Invaid email or password",
      });
    }

    await redisClient.del(`pw-fails:${email}`);

    const normalizedEmail = email.trim().toLowerCase();

    if (demoEmails.includes(normalizedEmail)) {
      const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 1000,
        path: "/",
      });

      return res.status(200).json({
        message: "Demo login successful",
      });
    }

    const otp = generateOTP();

    const hashedOTP = hashOTP(otp);

    await redisClient.set(
      `login-otp:${email}`,
      JSON.stringify({
        userId: user.id,
        otp: hashedOTP,
      }),
      { EX: 300 },
    );

    try {
      await sendLoginOTP(email, otp);
    } catch (error) {
      await redisClient.del(`login-otp:${email}`);
      console.dir(error, { depth: null });

      return res.status(502).json({
        message: "Unable to send OTP email.Please try again.",
      });
    }

    return res.status(200).json({
      message: "Password varified. OTP send to your email.",
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Something went wrong",
    });
  }
});

router.post("/verify-login-otp", async function (req, res) {
  try {
    const { email, otp } = req.body;

    const isBlocked = await redisClient.get(`login-block:${email}`);

    if (isBlocked) {
      return res.status(429).json({
        message: "Login attempt limit exceeded.Please retry after 20 minutes.",
      });
    }

    const storedOtp = await redisClient.get(`login-otp:${email}`);

    if (!storedOtp) {
      return res.status(400).json({
        message: "OTP expired or not found",
      });
    }

    const data = JSON.parse(storedOtp);

    const hashedOTP = hashOTP(otp);

    if (hashedOTP !== data.otp) {
      const loginAttempts = await redisClient.incr(`login-attempts:${email}`);

      if (loginAttempts === 1) {
        await redisClient.expire(`login-attempts:${email}`, 1200);
      }

      if (loginAttempts >= 5) {
        await redisClient.set(`login-block:${email}`, "blocked", { EX: 1200 });

        await redisClient.del(`login-otp:${email}`);

        return res.status(429).json({
          message:
            "Login attempt limit exceeded.Please retry after 20 minutes.",
        });
      }

      return res.status(401).json({
        message: `Invalid OTP. ${5 - loginAttempts} attempts remaining`,
      });
    }

    await redisClient.del(`login-otp:${email}`);

    await redisClient.del(`login-attempts:${email}`);

    const token = jwt.sign({ userId: data.userId }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 1000,
      path: "/",
    });

    return res.status(200).json({
      message: "Login successful",
    });
  } catch (error) {
    console.log(error);

    return res.status(500).json({
      message: "Something went wrong",
    });
  }
});

router.post("/logout", function (req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });

  return res.status(200).json({
    message: "Logged out successfully",
  });
});

router.get("/me", authenticateToken, function (req, res) {
  return res.status(200).json({
    user: req.user,
  });
});
module.exports = router;
