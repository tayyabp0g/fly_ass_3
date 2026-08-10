// db/taskRepository.js
// The Postgres repository - swapped in for A2's db.js (SQLite).
// This is the ONLY file that talks directly to the database. server.js
// never writes raw SQL - it only calls these functions, exactly like it
// called the better-sqlite3 statements before.
//
// Honest note: every function here is async, where the A2 versions were
// synchronous (better-sqlite3 runs in-process; pg talks to a real network
// server, so every call returns a Promise). That's the one necessary change
// server.js had to make - route handlers became `async` and calls got an
// `await` in front of them. No route's behaviour, status code, or response
// shape changed.

const pool = require('./pool');

// Create the table if it doesn't exist yet, then seed 3 example tasks only
// if the table is currently empty - same first-run rule as A1/A2.
async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id    SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      done  BOOLEAN NOT NULL DEFAULT false
    )
  `);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM tasks');

  if (rows[0].count === 0) {
    // Wrapped in a transaction so the 3 inserts are all-or-nothing, same
    // reasoning as the A2 seed transaction: a crash mid-seed shouldn't be
    // able to leave 1 or 2 rows behind and quietly break the "empty" check
    // on the next run.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO tasks (title, done) VALUES ($1, $2)', ['Learn SQLite basics', false]);
      await client.query('INSERT INTO tasks (title, done) VALUES ($1, $2)', ['Connect API to database', false]);
      await client.query('INSERT INTO tasks (title, done) VALUES ($1, $2)', ['Push project to GitHub', true]);
      await client.query('COMMIT');
      console.log('Seeded 3 example tasks (table was empty).');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    console.log(`Table already has ${rows[0].count} task(s) - skipping seed.`);
  }
}

async function getAll() {
  const { rows } = await pool.query('SELECT * FROM tasks ORDER BY id');
  return rows;
}

async function getAllSorted() {
  const { rows } = await pool.query('SELECT * FROM tasks ORDER BY title');
  return rows;
}

async function getById(id) {
  const { rows } = await pool.query('SELECT * FROM tasks WHERE id = $1', [id]);
  return rows[0];
}

// Note: A2's SQLite version used LIKE, which SQLite treats as
// case-insensitive for plain ASCII by default. Postgres's LIKE is
// case-sensitive, so this uses ILIKE to keep the same case-insensitive
// search behaviour a user would expect - the one deliberate (and
// documented) behavioural tweak in this whole swap.
async function search(term) {
  const { rows } = await pool.query('SELECT * FROM tasks WHERE title ILIKE $1 ORDER BY id', [`%${term}%`]);
  return rows;
}

async function filterByDone(done) {
  const { rows } = await pool.query('SELECT * FROM tasks WHERE done = $1 ORDER BY id', [done]);
  return rows;
}

async function insert(title) {
  const { rows } = await pool.query(
    'INSERT INTO tasks (title, done) VALUES ($1, $2) RETURNING *',
    [title, false]
  );
  return rows[0];
}

async function update(id, title, done) {
  const { rows } = await pool.query(
    'UPDATE tasks SET title = $1, done = $2 WHERE id = $3 RETURNING *',
    [title, done, id]
  );
  return rows[0];
}

async function remove(id) {
  await pool.query('DELETE FROM tasks WHERE id = $1', [id]);
}

async function count() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS total FROM tasks');
  return rows[0].total;
}

async function countDone() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS done FROM tasks WHERE done = true');
  return rows[0].done;
}

module.exports = {
  init,
  getAll,
  getAllSorted,
  getById,
  search,
  filterByDone,
  insert,
  update,
  remove,
  count,
  countDone,
};
