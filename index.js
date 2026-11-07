require("dotenv").config();

const express = require("express");

const redisClient = require("./redis");

const eventRouter = require("./routes/events");
const authRouter = require("./routes/auth");
const seatRouter = require("./routes/seats");
const paymentRouter = require("./routes/payments");
const expirePendingBookings = require("./bookingExpiry");

const cookieParser = require("cookie-parser");

const path = require("path");

const { globalLimiter, authLimiter } = require("./middleware/rateLimiter");

const app = express();
const port = 3000;

app.use(express.static(path.join(__dirname, "../frontend")));

app.set("trust proxy", 1);

app.use(express.json());
app.use(cookieParser());

app.use(globalLimiter);
app.use("/auth", authLimiter);

app.use((req, res, next) => {
  console.log(req.method);
  console.log(req.url);

  next();
});

app.use("/events", eventRouter);
app.use("/auth", authRouter);
app.use("/seats", seatRouter);
app.use("/payments", paymentRouter);

//redis

redisClient
  .connect()
  .then(async function () {
    console.log("Redis connected successfully");
  })
  .catch(function (err) {
    console.log(("Redis error:", err));
  });

setInterval(() => {
  expirePendingBookings();
}, 60000);

app.listen(port, () => {
  console.log("Server running on http://localhost:3000");
});
