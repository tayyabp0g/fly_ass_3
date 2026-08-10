// server.js
// Same endpoints as A1/A2. Only the storage underneath changed again -
// SQLite rows -> Postgres rows, via db/taskRepository.js. Route logic,
// status codes, validation, and response shapes are unchanged from A2.
// The one structural change: handlers are now `async` because the
// Postgres driver is asynchronous (see the note in taskRepository.js).

const express = require('express');
const repo = require('./db/taskRepository');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

function toApiTask(row) {
  return { id: row.id, title: row.title, done: row.done };
}

// ---------------------------------------------------------------------------
// GET /tasks  (+ optional ?search=, ?done=, ?sort=title)
// ---------------------------------------------------------------------------
app.get('/tasks', async (req, res) => {
  const { search, done, sort } = req.query;
  let rows;

  if (search) {
    rows = await repo.search(search);
  } else if (done === 'true' || done === 'false') {
    rows = await repo.filterByDone(done === 'true');
  } else if (sort === 'title') {
    rows = await repo.getAllSorted();
  } else {
    rows = await repo.getAll();
  }

  res.status(200).json(rows.map(toApiTask));
});

// ---------------------------------------------------------------------------
// GET /stats
// ---------------------------------------------------------------------------
app.get('/stats', async (req, res) => {
  const total = await repo.count();
  const done = await repo.countDone();
  res.status(200).json({ total, done, remaining: total - done });
});

// ---------------------------------------------------------------------------
// GET /tasks/:id
// ---------------------------------------------------------------------------
app.get('/tasks/:id', async (req, res) => {
  const row = await repo.getById(req.params.id);
  if (!row) {
    return res.status(404).json({ error: 'Task not found' });
  }
  res.status(200).json(toApiTask(row));
});

// ---------------------------------------------------------------------------
// POST /tasks
// ---------------------------------------------------------------------------
app.post('/tasks', async (req, res) => {
  const { title } = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Title is required' });
  }

  const newRow = await repo.insert(title.trim());
  res.status(201).json(toApiTask(newRow));
});

// ---------------------------------------------------------------------------
// PUT /tasks/:id
// ---------------------------------------------------------------------------
app.put('/tasks/:id', async (req, res) => {
  const existing = await repo.getById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const { title, done } = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (typeof done !== 'boolean') {
    return res.status(400).json({ error: 'done must be true or false' });
  }

  const updated = await repo.update(req.params.id, title.trim(), done);
  res.status(200).json(toApiTask(updated));
});

// ---------------------------------------------------------------------------
// DELETE /tasks/:id
// ---------------------------------------------------------------------------
app.delete('/tasks/:id', async (req, res) => {
  const existing = await repo.getById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Task not found' });
  }

  await repo.remove(req.params.id);
  res.status(204).send();
});

// Initialize the database (create table + seed if empty) before accepting
// requests - if the DB isn't reachable, fail loudly instead of serving
// requests against a broken connection.
repo.init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`FlyRank A3 server running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
