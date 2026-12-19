require("dotenv").config();

const express = require("express");

const redisClient = require("./redis");
const pool = require("./db");

const eventRouter = require("./routes/events");
const authRouter = require("./routes/auth");
const seatRouter = require("./routes/seats");
const paymentRouter = require("./routes/payments");
const uploadRouter = require("./routes/upload");
const expirePendingBookings = require("./bookingExpiry");

const cookieParser = require("cookie-parser");

const path = require("path");

const {
  globalLimiter,
  authLimiter,
  seatLimiter,
} = require("./middleware/rateLimiter");

const app = express();

app.use(express.static(path.join(__dirname, "frontend")));

app.set("trust proxy", 1);

app.use(express.json());
app.use(cookieParser());

app.get("/health", (req, res) => {
  res.status(200).send("ok");
});

app.use(
  ["/auth/login", "/auth/verify-login-top", "/auth/signup", "/auth/resned-otp"],
  authLimiter,
);

app.use("/seats", seatLimiter);
app.use(globalLimiter);

app.use((req, res, next) => {
  console.log(req.method);
  console.log(req.url);

  next();
});

app.use("/events", eventRouter);
app.use("/auth", authRouter);
app.use("/seats", seatRouter);
app.use("/payments", paymentRouter);

app.use("/upload", uploadRouter);

//redis

const port = process.env.PORT || 10000;

redisClient
  .connect()
  .then(async function () {
    console.log("Redis connected successfully");

    app.listen(port, "0.0.0.0", () => {
      console.log(`Server running on 0.0.0.0:${port}`);
    });
  })
  .catch(function (err) {
    console.log(("Redis error:", err));
  });

setInterval(() => {
  expirePendingBookings();
}, 60000);
