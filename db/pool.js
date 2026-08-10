// db/pool.js
// One shared connection pool to Postgres, built from DATABASE_URL in .env.
// Nothing else in the app should create its own connection - everyone
// borrows from this pool.

require('dotenv').config();
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

module.exports = pool;
