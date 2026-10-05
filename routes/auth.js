const express = require("express");
const bcrypt = require("bcrypt");

const jwt = require("jsonwebtoken");

const pool = require("../db");

const router = express.Router();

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
      res.status(409).json({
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

    const result = await pool.query(
      `SELECT * FROM users
      WHERE email =$1`,
      [email],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const user = result.rows[0];

    const isPasswordCorrect = await bcrypt.compare(password, user.password);

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: "Invaid email or password",
      });
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    res.status(200).json({
      message: "Login successful",
      token: token,
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Something went wrong",
    });
  }
});
module.exports = router;
