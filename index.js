const express = require("express");

const eventRouter = require("./routes/events");
const authRouter = require("./routes/auth");

const app = express();
const port = 3000;

app.use(express.json());

app.use((req, res, next) => {
  console.log(req.method);
  console.log(req.url);

  next();
});

app.use("/events", eventRouter);
app.use("/auth", authRouter);

app.listen(port, () => {
  console.log("Server running on http://localhost:3000");
});
