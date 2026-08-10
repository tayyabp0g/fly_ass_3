# FlyRank Backend Internship — W1 — A3: Containerize your stack

Same CRUD task API from A1/A2, now backed by a real **PostgreSQL** database running in
**Docker**, instead of the SQLite file from A2. Endpoints, request/response shapes, and
status codes are unchanged — only the storage layer moved from a SQLite file to a
containerized Postgres server, and the whole stack (app + database) now starts with a
single command.

## What actually changed from A2 (read this before the diff)

- `db.js` (better-sqlite3) was replaced by `db/pool.js` + `db/taskRepository.js` (pg,
  Postgres). Same function shapes — `getAll`, `getById`, `search`, `filterByDone`,
  `insert`, `update`, `remove`, `count`, `countDone` — just pointed at a different engine.
- **Honest note on the one thing that *did* have to change in `server.js`:** every route
  handler is now `async`/`await`. better-sqlite3 runs in-process and returns rows
  synchronously; `pg` talks to a real network server and every query returns a Promise.
  That's a structural necessity, not a design choice — no route's logic, status codes,
  validation, or response shape changed. This is the "architecture proving itself" the
  brief describes: only the repository and the sync→async plumbing around it moved.
- `search` uses `ILIKE` instead of SQLite's `LIKE`, to keep the same case-insensitive
  search behaviour a user would expect (Postgres's `LIKE` is case-sensitive by default,
  SQLite's isn't). This is the one deliberate, documented behavioural tweak in the swap.

## Why Postgres now (vs SQLite in A2)

SQLite was a single file — great for a single process, but it doesn't behave like the
database a real multi-server backend runs on. Postgres runs as its own server, which is
what lets multiple app instances (and later, other services) talk to the same database
over the network — the setup every later week of this program assumes.

## Run it — one command

```bash
cp .env.example .env      # only needed if you also want to run the app outside Docker
docker compose up
```

That's it — `docker compose up` builds the app image, starts Postgres in its own
container with a named volume, and starts the API. On first boot the app creates the
`tasks` table and seeds 3 example tasks; on every later boot it detects existing rows
and skips seeding.

Server is reachable at `http://localhost:3000`.

### Running without Docker (optional, for local dev)

```bash
docker run --name taskdb -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=tasks \
  -p 5432:5432 -v taskdata:/var/lib/postgresql/data -d postgres:17
npm install
npm start
```

## Configuration

Connection string lives in `.env` (git-ignored). `.env.example` is committed with the
same keys and placeholder values:

```
DATABASE_URL=postgres://postgres:dev@localhost:5432/tasks
PORT=3000
```

Inside `docker-compose.yml`, the app reaches the database by its **service name** `db`,
not `localhost` — that's set directly as an environment variable on the `api` service.

No password or connection string is hardcoded anywhere in the app code.

## Running containers — proof (`docker ps`)

Both containers (api + db) running after `docker compose up`:

```
CONTAINER ID   IMAGE                        COMMAND                  CREATED AT                      STATUS                    PORTS                                         NAMES
a6cec689caeb   fly_rank_ass3_postgres-api   "docker-entrypoint.s…"   2026-08-10 10:57:46 +0500 PKT   Up 25 seconds             0.0.0.0:3000->3000/tcp, [::]:3000->3000/tcp   fly_rank_ass3_postgres-api-1
15042e6f68ce   postgres:17                  "docker-entrypoint.s…"   2026-08-10 10:57:46 +0500 PKT   Up 32 seconds (healthy)   5432/tcp                                      fly_rank_ass3_postgres-db-1
```

- `fly_rank_ass3_postgres-api-1` — the Node.js Express app, port 3000 mapped.
- `fly_rank_ass3_postgres-db-1` — Postgres 17, healthcheck passing (`healthy`).

## Endpoints (unchanged from A1/A2)

| Method | Route          | Success | Errors   |
|--------|----------------|---------|----------|
| GET    | `/tasks`       | 200     | —        |
| GET    | `/tasks/:id`   | 200     | 404      |
| POST   | `/tasks`       | 201     | 400      |
| PUT    | `/tasks/:id`   | 200     | 400, 404 |
| DELETE | `/tasks/:id`   | 204     | 404      |
| GET    | `/stats`       | 200     | — (extra)|

## Persistence — how I proved it

1. `docker compose up -d`, confirmed both containers running with `docker ps`.
2. Created 3 new tasks via `POST /tasks`:
   - `{"title":"Buy milk"}` → id 4
   - `{"title":"Finish Docker assignment"}` → id 5
   - `{"title":"Review Postgres notes"}` → id 6
3. `GET /tasks` returned all 6 tasks (3 seeded + 3 new).
4. **`docker compose down`** — stopped and removed both containers:
   ```
   Container fly_rank_ass3_postgres-api-1  Removed
   Container fly_rank_ass3_postgres-db-1   Removed
   Network fly_rank_ass3_postgres_default  Removed
   ```
   (Note: volume `fly_rank_ass3_postgres_taskdata` was **not** removed — `down` without `-v` keeps volumes.)
5. **`docker compose up -d`** — fresh containers created from scratch:
   ```
   Container fly_rank_ass3_postgres-db-1   Created
   Container fly_rank_ass3_postgres-db-1   Healthy
   Container fly_rank_ass3_postgres-api-1  Started
   ```
6. **`GET /tasks` after restart** — all 6 tasks still present:
   ```
   HTTP/1.1 200 OK
   Content-Type: application/json; charset=utf-8
   Content-Length: 315

   [{"id":1,"title":"Learn SQLite basics","done":false},{"id":2,"title":"Connect API to database","done":false},{"id":3,"title":"Push project to GitHub","done":true},{"id":4,"title":"Buy milk","done":false},{"id":5,"title":"Finish Docker assignment","done":false},{"id":6,"title":"Review Postgres notes","done":false}]
   ```

**Conclusion:** Named volume `taskdata` persists data across `docker compose down` / `up` cycles. Containers are disposable, data is not.

### curl commands — real output

After proving persistence, I tested the remaining endpoints against the existing data.

**POST /tasks** — 201 Created *(Output captured when creating the "Buy milk" task above)*:

```
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
Content-Length: 40

{"id":4,"title":"Buy milk","done":false}
```

**GET /tasks/999** — 404 Not Found:

```
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Content-Length: 26

{"error":"Task not found"}
```

**PUT /tasks/4** — 200 OK (mark as done):

```
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 39

{"id":4,"title":"Buy milk","done":true}
```

**DELETE /tasks/6** — 204 No Content:

```
HTTP/1.1 204 No Content
```

**GET /stats** — 200 OK:

```
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 34

{"total":6,"done":1,"remaining":5}
```

All status codes match what the endpoint table above documents.

## Database proof (psql)

*(Please find the actual image screenshot of the DB attached in the repository as `db_screenshot.png`)*

![Database Screenshot](./db_screenshot.png)

For completeness, here is the raw terminal output from querying the database container directly:

### Tables in the `tasks` database (`\dt`):

```
docker exec fly_rank_ass3_postgres-db-1 psql -U postgres -d tasks -c "\dt"

         List of relations
 Schema | Name  | Type  |  Owner
--------+-------+-------+----------
 public | tasks | table | postgres
(1 row)
```

### All rows (`SELECT * FROM tasks`):

```
docker exec fly_rank_ass3_postgres-db-1 psql -U postgres -d tasks -c "SELECT * FROM tasks;"

 id |          title           | done
----+--------------------------+------
  1 | Learn SQLite basics      | f
  2 | Connect API to database  | f
  3 | Push project to GitHub   | t
  5 | Finish Docker assignment | f
  4 | Buy milk                 | t
(5 rows)
```

(5 rows because task id 6 — "Review Postgres notes" — was deleted via `DELETE /tasks/6` during the curl testing above.)

## Repository swap — honesty check

Per the brief: **the service/route logic in `server.js` was not changed**, other than the
sync→async conversion required by switching drivers (explained above). Every route still
does exactly what it did in A2 — validate, call the repository, shape the response,
return the same status code. Swapping `db/taskRepository.js` for a different
implementation (SQLite, Postgres, anything with the same function names) is the only
thing that needed to change to move storage engines. That's the thing this assignment is
actually testing.

## Discrepancies found (and fixed)

Two issues were discovered during the first `docker compose up` run:

1. **Postgres 18+ breaking change (data directory):**
   The original `docker-compose.yml` used `image: postgres` (latest), which pulled Postgres 18+.
   Postgres 18 changed its default data directory layout to use `pg_ctlcluster`-style
   version-specific subdirectories. The volume mount at `/var/lib/postgresql/data` caused the
   container to error out immediately:
   ```
   Error: in 18+, these Docker images are configured to store database data in a
          format which is compatible with "pg_ctlcluster"...
   ```
   **Fix:** Pinned to `image: postgres:17` in `docker-compose.yml`, which uses the traditional
   data directory layout compatible with the existing volume mount path.

2. **API container DNS failure (cascading from #1):**
   Because the `db` container crashed, the `api` container couldn't resolve hostname `db`:
   ```
   Failed to initialize database: Error: getaddrinfo EAI_AGAIN db
   ```
   **Fix:** Added a `healthcheck` on the `db` service and changed `depends_on` to use
   `condition: service_healthy`, so the API container only starts after Postgres is actually
   ready to accept connections. Also added `restart: unless-stopped` to both services.

Both fixes are committed in `docker-compose.yml`. After applying them, the stack starts
cleanly every time.

## Stretch goals — not implemented, here's the plan

- **Redis in compose:** add a third service (`image: redis`) to `docker-compose.yml`,
  install `redis` (npm) or `ioredis`, and `PING` it once on startup next to the Postgres
  connection check.
- **Index + EXPLAIN ANALYZE:** `CREATE INDEX idx_tasks_title ON tasks(title);` would speed
  up the `ILIKE` search once the table is large — run
  `EXPLAIN ANALYZE SELECT * FROM tasks WHERE title ILIKE '%milk%';` before and after adding
  the index and compare the query plan / execution time in this section.
