const { createClient } = require("redis");

const client = createClient({
  url: process.env.REDIS_URL,
});

client.on("error", function (err) {
  console.error("Redis Client Error:", err);
});

module.exports = client;
