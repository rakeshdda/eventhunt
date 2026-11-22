const { Pool, types } = require("pg");

types.setTypeParser(1082, (value) => value);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 120000,
  keepAlive: true,
});
module.exports = pool;
