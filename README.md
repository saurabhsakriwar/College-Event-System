# College Event & Registration Management System

Assignment 3 — a REST API where students find and register for college events, organizers create and run
them, and an admin manages accounts.

Built with **Node.js + Express 5**, **SQLite** locally or **PostgreSQL** when `DATABASE_URL` is set,
**JWT** authentication and **bcrypt** password hashing. No paid services, no Docker, no database server to
install for local work.

---

Live demo: **https://college-event-system-nwsu.onrender.com/** (Render free tier, so the first request after a
quiet spell takes 30-60 seconds to wake up).

## 1. Run it (two commands)

```bash
npm install
npm start
```

That is it. On the first start the app creates the SQLite file at `data/app.db`, creates the tables and
loads the demo data (5 accounts, 7 events, 8 registrations). (On Windows you can also just double-click
`start.bat`, and on macOS/Linux `./start.sh` — both run `npm install` for you the first time.) You should see:

```
  College Event & Registration Management System
  API running at http://localhost:4000
  Health check:  http://localhost:4000/api/health
```

Check it works:

```bash
curl http://localhost:4000/api/health
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm start` | Starts the API on port 4000 |
| `npm run dev` | Same, but restarts on file changes (Node 18.11+) |
| `npm test` | Runs the automated test suite (40 tests) on whichever database is configured |
| `npm run seed` | Loads demo data if the database is empty |
| `npm run seed -- --force` | Wipes everything and reloads the demo data |

Requirements: **Node.js 18.17 or newer** (`node -v`). Tested on Node 22. Port and other settings can be
changed by copying `.env.example` to `.env`.

The app picks its database from the environment:

| Environment | Database |
| --- | --- |
| no `DATABASE_URL` | SQLite file at `data/app.db` (default, zero setup) |
| `DATABASE_URL` set | PostgreSQL, e.g. `postgresql://user:pass@host/db?sslmode=require` |

```bash
# same app, same endpoints, on PostgreSQL
DATABASE_URL='postgresql://user:pass@host/db?sslmode=require' npm start
```

> If `npm install` fails while building `better-sqlite3`, your Node version is newer than the prebuilt
> binaries. Install Node 20 or 22 LTS (`nvm install 22 && nvm use 22`) and run `npm install` again.

## 2. Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@college.edu` | `Admin@123` |
| Organizer | `organizer@college.edu` | `Organizer@123` |
| Student | `student@college.edu` | `Student@123` |
| Student | `aisha@college.edu` | `Student@123` |
| Student | `karan@college.edu` | `Student@123` |

Demo events: an **AI & ML Seminar**, a **Robotics Workshop that is already full** (3 of 3 seats),
a **hackathon**, the **cultural fest**, **Startup Pitch Night**, a **past** sports meet and a
**cancelled** photography walk — one of each case the brief asks for.

## 3. Web demo (the page at `/`)

The API also serves a small web page, so the project can be shown without Postman. Open
**http://localhost:4000/** (or the live URL) and sign in with one of the demo accounts above.

* **Login screen** lists the demo accounts as buttons: tap one and you are signed in, no typing.
* **As a student:** the upcoming events with venue, date, seats left and a Register button; your own
  registrations below with a Cancel button. Full events, duplicates and closed deadlines are disabled on the
  button and explained in a message if they still happen.
* **As an organizer:** your events with registrations, seats taken and seats left, and a "View students"
  panel with a search box that filters the registered students by name or email.
* **As an admin:** the same event view, but across every event.
* The footer links to `/api/health`.

It is plain HTML, CSS and `fetch` in `public/` - no framework, no build step, no extra npm packages. It calls
the same endpoints documented in section 6.

## 4. Features (mapped to the brief)

| Requirement | Where it is implemented |
| --- | --- |
| Student registration and login | `POST /api/auth/register`, `POST /api/auth/login` |
| bcrypt password hashing | `src/utils/password.js` (bcrypt, cost factor 10) |
| JWT authentication | `src/middleware/auth.js`, token signed in `src/controllers/auth.controller.js` |
| Three roles: student, organizer, admin | `users.role` column + `requireRole()` middleware |
| Create event (title, description, venue, date, deadline, capacity) | `POST /api/events` (organizer/admin) |
| Update and cancel event | `PUT /api/events/:id`, `DELETE /api/events/:id` |
| List upcoming and past events | `GET /api/events?scope=upcoming\|past\|all` |
| Search by title / category / date | `GET /api/events?search=&category=&date=` |
| Only authorized roles create or manage events | `requireRole` + ownership check (`organizer_id`) |
| Student registers for an upcoming event | `POST /api/events/:id/register` |
| No duplicate registration | controller check **and** `UNIQUE (event_id, student_id)` |
| Reject after the deadline | 409 `REGISTRATION_CLOSED` |
| Reject when the event is full | 409 `EVENT_FULL`, seat check inside a transaction |
| Student cancels their own registration | `DELETE /api/registrations/:id` |
| Organizer sees registered students | `GET /api/events/:id/registrations` |
| Total registrations, seats left, status per event | `GET /api/organizer/dashboard` |
| Search registered students by name or email | `GET /api/events/:id/registrations?search=` |
| Students see only their own registrations | `GET /api/registrations/my` (filtered by `req.user.id`) |
| Organizers manage only their own events | ownership check in `loadManageableEvent()` |
| Validate dates and capacity | `src/utils/validate.js` + `CHECK` constraints in `schema.sql` |
| Meaningful errors for bad ids, duplicates, full events | central error handler, `src/middleware/error.js` |

## 5. Project structure

```
college-event-system/
├── src/
│   ├── app.js                 Express app (middleware, routes, error handling)
│   ├── server.js              Starts the server, seeds demo data on first run
│   ├── config.js              Port, JWT secret, DB path (from .env)
│   ├── db/
│   │   ├── index.js           SQLite connection (better-sqlite3)
│   │   ├── schema.sql         Tables, constraints and indexes
│   │   └── seed.js            Demo users, events and registrations
│   ├── routes/                URL -> controller mapping (one file per resource)
│   ├── controllers/           Request validation + business rules
│   ├── models/                All SQL (users, events, registrations)
│   ├── middleware/
│   │   ├── auth.js            JWT verification + requireRole()
│   │   └── error.js           404 handler + central error handler
│   └── utils/                 ApiError, validators, password hashing
├── public/                    the web demo: index.html, styles.css, app.js
├── tests/                     node:test + fetch test suite (40 tests)
├── docs/VIVA.md               Likely viva questions with answers
├── api.http                   VS Code / JetBrains REST Client collection
├── postman_collection.json    Postman collection
└── data/app.db                SQLite file (created automatically)
```

Request flow: `route -> authenticate -> requireRole -> controller -> model -> SQLite -> JSON`.

## 6. API reference

Base URL: `http://localhost:4000/api`. Every endpoint except `register`, `login` and `health` needs:

```
Authorization: Bearer <token>
```

| # | Method | Endpoint | Who | Description |
| --- | --- | --- | --- | --- |
| 1 | POST | `/auth/register` | anyone | Create a student account, returns a token |
| 2 | POST | `/auth/login` | anyone | Log in, returns a JWT |
| 3 | GET | `/auth/me` | any logged-in user | Current account |
| 4 | POST | `/events` | organizer, admin | Create an event |
| 5 | GET | `/events` | any logged-in user | List / search / filter events |
| 6 | GET | `/events/:id` | any logged-in user | One event (+ your registration) |
| 7 | PUT | `/events/:id` | owner organizer, admin | Update an event |
| 8 | DELETE | `/events/:id` | owner organizer, admin | Cancel an event |
| 9 | POST | `/events/:id/register` | student | Register for an event |
| 10 | GET | `/events/:id/registrations` | owner organizer, admin | Registered students + search |
| 11 | GET | `/registrations/my` | student | My registrations |
| 12 | DELETE | `/registrations/:id` | owner student, organizer, admin | Cancel a registration |
| 13 | GET | `/organizer/dashboard` | organizer, admin | Totals, seats left, status per event |
| 14 | GET | `/users` | admin | List accounts (`?role=`, `?search=`) |
| 15 | POST | `/users` | admin | Create an organizer/admin account |
| 16 | PATCH | `/users/:id/role` | admin | Change a role |
| 17 | GET | `/health` | anyone | Health check |

### 6.1 Auth

**POST /api/auth/register** — public sign-up. Always creates a `student`; a `role` field in the body is ignored.

```json
{ "name": "Neha Gupta", "email": "neha@college.edu", "password": "Secret@123" }
```
`201 Created`
```json
{
  "message": "Student account created.",
  "user": { "id": 6, "name": "Neha Gupta", "email": "neha@college.edu", "role": "student", "created_at": "..." },
  "token": "eyJhbGciOi..."
}
```

**POST /api/auth/login**

```json
{ "email": "organizer@college.edu", "password": "Organizer@123" }
```
`200 OK` → `{ "message": "Logged in.", "user": {...}, "token": "...", "expires_in": "2h" }`

**GET /api/auth/me** → `{ "user": { ... } }`

### 6.2 Events

**POST /api/events** (organizer or admin)

```json
{
  "title": "Cloud Computing Bootcamp",
  "description": "Hands-on session on deploying to the cloud.",
  "category": "workshop",
  "venue": "Seminar Hall 2",
  "starts_at": "2026-12-30T10:00:00Z",
  "registration_deadline": "2026-12-27T18:00:00Z",
  "capacity": 40
}
```

`category` is one of `technical`, `cultural`, `sports`, `workshop`, `seminar`, `general` (default `general`).
Dates accept ISO 8601 (`2026-12-30T10:00:00Z`) or a plain date (`2026-12-30` = midnight UTC).

`201 Created`
```json
{
  "message": "Event created.",
  "event": {
    "id": 8, "title": "Cloud Computing Bootcamp", "description": "...", "category": "workshop",
    "venue": "Seminar Hall 2", "starts_at": "2026-12-30T10:00:00.000Z",
    "registration_deadline": "2026-12-27T18:00:00.000Z",
    "capacity": 40, "registered_count": 0, "available_seats": 40, "is_full": false,
    "status": "published",
    "organizer": { "id": 2, "name": "Priya Sharma", "email": "organizer@college.edu" },
    "created_at": "...", "updated_at": "..."
  }
}
```

**GET /api/events** — query parameters, all optional:

| Parameter | Values | Meaning |
| --- | --- | --- |
| `scope` | `upcoming` (default `all`), `past`, `all` | Compare `starts_at` with now |
| `status` | `published`, `cancelled`, `all` (default) | Filter by event status |
| `search` | text | Matches title, description, category or venue |
| `category` | text | Exact category, case-insensitive |
| `date` | `YYYY-MM-DD` | Events starting on that day (UTC) |
| `mine` | `true` | Only events created by the caller |
| `page`, `limit` | numbers | Pagination, `limit` max 100, default 10 |

`200 OK`
```json
{
  "filters": { "scope": "upcoming", "status": "all", "search": null, "category": null, "date": null, "mine": false },
  "count": 2, "total": 5, "page": 1, "limit": 2, "total_pages": 3,
  "events": [ { "id": 5, "title": "Startup Pitch Night", "...": "..." } ]
}
```

**GET /api/events/:id** → `{ "event": {...}, "my_registration": { "id": 3, "status": "confirmed", "registered_at": "..." } }`
(`my_registration` is `null` when the caller is not a registered student.)

**PUT /api/events/:id** — send only the fields you want to change. `capacity` cannot go below the number of
confirmed registrations, and the deadline must stay on or before the start time.

**DELETE /api/events/:id** — cancels the event (soft delete). Its registrations are kept as a record;
new registrations return `409 EVENT_CANCELLED`.

### 6.3 Registrations

**POST /api/events/:id/register** (student)

`201 Created`
```json
{
  "message": "Registered successfully.",
  "registration": { "id": 9, "event_id": 4, "student_id": 3, "status": "confirmed", "registered_at": "...", "cancelled_at": null, "event": {...} },
  "event": { "id": 4, "title": "Annual Cultural Fest - Rhythms", "capacity": 200, "registered_count": 2, "available_seats": 198, "starts_at": "..." }
}
```

**GET /api/registrations/my?status=confirmed|cancelled**

```json
{
  "count": 2,
  "registrations": [
    {
      "id": 1, "event_id": 1, "student_id": 3, "status": "confirmed",
      "registered_at": "2026-12-21 05:32:27", "cancelled_at": null,
      "event": { "id": 1, "title": "AI & ML Seminar", "venue": "Seminar Hall 1, Block A", "category": "seminar",
                 "starts_at": "...", "registration_deadline": "...", "capacity": 60, "status": "published" }
    }
  ]
}
```

**GET /api/events/:id/registrations?search=&status=** (owner organizer or admin)

```json
{
  "event": { "id": 1, "title": "AI & ML Seminar", "capacity": 60, "registered_count": 2,
             "available_seats": 58, "status": "published", "starts_at": "...", "registration_deadline": "..." },
  "count": 2,
  "registrations": [
    { "id": 1, "status": "confirmed", "registered_at": "...", "cancelled_at": null,
      "student": { "id": 3, "name": "Rahul Verma", "email": "student@college.edu" } }
  ]
}
```

**DELETE /api/registrations/:id** — a student cancels their own registration (before the event starts);
the event's organizer or an admin can cancel any registration on that event.

### 6.4 Organizer dashboard and admin

**GET /api/organizer/dashboard** (organizer: own events, admin: all events)

```json
{
  "scope": "my_events",
  "summary": { "events": 7, "upcoming_events": 5, "cancelled_events": 1,
               "total_capacity": 468, "total_registrations": 8, "available_seats": 460 },
  "events": [
    { "id": 2, "title": "Robotics Workshop", "category": "workshop", "venue": "Robotics Lab, Block B",
      "starts_at": "...", "registration_deadline": "...", "capacity": 3, "registered_count": 3,
      "available_seats": 0, "fill_rate": 100, "status": "published", "timing": "upcoming" }
  ]
}
```

**GET /api/users?role=student&search=rahul** · **POST /api/users** (`{ "name", "email", "password", "role" }`)
· **PATCH /api/users/:id/role** (`{ "role": "organizer" }`) — admin only. An admin cannot change their own role.

## 7. Validation and business rules

| Rule | Response |
| --- | --- |
| Email must look like an email, password at least 8 characters | 400 `VALIDATION_ERROR`, `error.field` names the field |
| Capacity must be a whole number above 0 | 400 |
| `registration_deadline` must be on or before `starts_at` | 400 |
| `starts_at` must be in the future when creating/updating | 400 |
| Capacity cannot drop below confirmed registrations | 400 |
| Non-numeric or unknown id | 400 / 404 |
| No token, bad token, expired token | 401 `UNAUTHORIZED` |
| Wrong role, or not the owner of the event | 403 `FORBIDDEN` |
| Duplicate email, duplicate registration, full event, deadline passed, cancelled event | 409 with a specific code |
| Wrong password | 401 `INVALID_CREDENTIALS` |

Every error looks the same, so the client can handle it in one place:

```json
{ "error": { "code": "EVENT_FULL", "message": "This event is full." } }
{ "error": { "code": "VALIDATION_ERROR", "message": "capacity must be at least 1", "field": "capacity" } }
```

Error codes: `VALIDATION_ERROR`, `INVALID_JSON`, `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `FORBIDDEN`,
`EVENT_NOT_FOUND`, `REGISTRATION_NOT_FOUND`, `USER_NOT_FOUND`, `ROUTE_NOT_FOUND`, `EMAIL_TAKEN`,
`ALREADY_REGISTERED`, `ALREADY_CANCELLED`, `EVENT_FULL`, `EVENT_CANCELLED`, `EVENT_STARTED`,
`REGISTRATION_CLOSED`, `CANCELLATION_CLOSED`, `INTERNAL_ERROR`.

Status codes used: 200, 201, 400, 401, 403, 404, 409, 500.

## 8. Database

Three tables in `src/db/schema.sql`:

```
users(id, name, email UNIQUE, password_hash, role CHECK(student|organizer|admin), created_at)

events(id, organizer_id -> users.id, title, description, category, venue,
       starts_at, registration_deadline, capacity CHECK(>0), status CHECK(published|cancelled),
       created_at, updated_at, CHECK(registration_deadline <= starts_at))

registrations(id, event_id -> events.id, student_id -> users.id,
              status CHECK(confirmed|cancelled), created_at, cancelled_at,
              UNIQUE(event_id, student_id))
```

* `UNIQUE (event_id, student_id)` makes a duplicate registration impossible even if two requests race.
* `ON DELETE CASCADE` and `foreign_keys = ON` keep the data consistent.
* Dates are stored as ISO 8601 UTC text, so string comparison and `date()` both work.
* Cancelling a registration keeps the row (`status = 'cancelled'`) instead of deleting it: the history
  stays, and a student who changes their mind is reactivated rather than duplicated.

## 9. Tests

```bash
npm test
```

40 tests with Node's built-in test runner (`node:test`) against a real HTTP server and a throwaway
database — no extra dependencies. By default they use a temporary SQLite file; set `DATABASE_URL` and they
run the same suite against PostgreSQL (use `--test-concurrency=1`, because each file reseeds the database).
They cover:

* **Auth** (9): sign-up, role escalation blocked, duplicate email, validation, login, wrong password,
  protected routes, `/me`, 404 for unknown routes.
* **Events** (11): create, role enforcement, payload validation, upcoming vs past, search, category and
  date filters, pagination, single event, ownership on update, capacity floor, cancel + its side effects.
* **Registrations** (16): register, duplicate, full event, closed deadline, cancelled event, missing event,
  role rules, my registrations, organizer list + search, cancellation, re-registration, cross-student
  protection, 404/400 ids, dashboard.
* **Users** (4): admin listing, role guard, creating organizers, changing roles.

Run one file: `node --test tests/registrations.test.js`.

## 10. Trying it by hand

`api.http` (VS Code "REST Client" or JetBrains HTTP client) and `postman_collection.json` contain every
request in order. Log in first, then paste the token into the `@token` variable (Postman stores it
automatically after the login request).

With curl:

```bash
# 1. log in as the organizer
TOKEN=$(curl -s -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"organizer@college.edu","password":"Organizer@123"}' | jq -r .token)

# 2. see the upcoming events
curl -s "http://localhost:4000/api/events?scope=upcoming" -H "Authorization: Bearer $TOKEN" | jq

# 3. the dashboard
curl -s http://localhost:4000/api/organizer/dashboard -H "Authorization: Bearer $TOKEN" | jq .summary
```

## 11. Live deployment (Render + Neon)

The deployed copy runs on Render's free web service with a free Neon PostgreSQL database. Both are on the
free tier and need no card.

1. **Database:** create a project on [console.neon.tech](https://console.neon.tech) and copy the connection
   string (pooled or direct, `?sslmode=require`). The app creates its tables and seeds the demo data on the
   first start, so there is no separate migration step.
2. **Web service:** on [render.com](https://render.com) create a **Web Service** from this GitHub repo.
   - Build command: `npm install`
   - Start command: `npm start`
   - Environment variables: `DATABASE_URL` (the Neon string), `JWT_SECRET` (any long random string),
     `NODE_ENV=production`, `NODE_VERSION=22`
3. Open the service URL: the page at `https://<service>.onrender.com/` and the health check at
   `https://<service>.onrender.com/api/health`.

Free instances sleep after 15 minutes without traffic, so the first request after a quiet spell takes
30-60 seconds. Anything registered while the instance sleeps stays in PostgreSQL; only the server process
restarts.

## 12. Design decisions worth knowing

* **One data layer, two engines.** `src/db/index.js` exposes `all/get/run/tx` and picks PostgreSQL when
  `DATABASE_URL` is set, SQLite otherwise. Models write plain SQL with `?` placeholders, which are rewritten
  to `$1, $2, ...` for PostgreSQL, so the same query text runs on both. The schema lives in two files,
  `src/db/schema.sql` (SQLite) and `src/db/schema.pg.sql` (PostgreSQL). That is why the assignment still
  runs on a laptop with no setup while the live demo uses a real server database.
* **Why SQLite locally.** The assignment only needs one machine and a small dataset. SQLite is a real SQL
  database with foreign keys and constraints, and it needs no server to install.
* **`bcryptjs` instead of `bcrypt`.** Same bcrypt algorithm, written in plain JavaScript, so `npm install`
  never needs a C++ compiler on Windows. The hash format is identical.
* **JWT with the role inside, but the user re-read from the database on every request.** The token stays
  small and stateless, yet a role change or a deleted account takes effect immediately.
* **Seat counting inside a transaction.** Checking "is there a seat?" and inserting the registration are
  one atomic step. On PostgreSQL the event row is locked with `SELECT ... FOR UPDATE` for that transaction;
  SQLite serialises the write with `BEGIN IMMEDIATE`. Either way the last seat cannot be given away twice.
* **Soft cancel for events and registrations.** Nothing is silently destroyed; the API can always explain
  what happened to a registration.
