# Viva preparation — College Event & Registration Management System

Read this once before the demo. Every answer points at a file you can open on screen.

---

## A. The 60-second explanation

"This is a REST API for college event registration. A student signs up, gets a JWT and browses events.
An organizer creates events with a date, a registration deadline and a seat limit. A student registers
until the deadline or until the seats run out, and can cancel before the event starts. Organizers get a
dashboard with registrations per event and seats left, and can search the students registered for their
event. An admin creates organizer accounts and changes roles. The API is Node.js with Express, data is in
SQLite, passwords are bcrypt hashes and every protected request is checked against a JWT."

---

## B. Questions they usually ask

**1. Why JWT and not a session?**
The API has no server-side session store, so it scales horizontally and works the same for a browser, a
mobile app or Postman. The token is signed with a secret (`JWT_SECRET`) and carries the user id and role.
Trade-off: a token cannot be revoked before it expires, so the lifetime is short (2 hours) and the user is
re-read from the database on every request (`src/middleware/auth.js`), which means a deleted account or a
changed role takes effect immediately.

**2. How is the password stored?**
Never in plain text. `src/utils/password.js` hashes it with bcrypt, cost factor 10, which generates a random
salt per password and is deliberately slow. Login hashes the submitted password and compares with
`bcrypt.compare`. `password_hash` is never returned by any endpoint — see `User.toPublic()`.

**3. How do you stop a student registering twice?**
Two layers. The controller checks for an existing confirmed registration and returns `409 ALREADY_REGISTERED`,
and the table has `UNIQUE (event_id, student_id)`, so even two simultaneous requests cannot both succeed.

**4. Two students click "register" for the last seat at the same moment. What happens?**
Counting the confirmed registrations and inserting the new one happen inside a single
`db.transaction(...)` (`src/controllers/registrations.controller.js`). SQLite serialises writes, so one
transaction commits first and the second one sees the seat already taken and gets `409 EVENT_FULL`.

**5. What is the difference between 401 and 403?**
401 means "I don't know who you are" (no token, invalid token, expired token, wrong password). 403 means
"I know who you are, but you are not allowed" (a student calling an organizer endpoint, or an organizer
editing an event they did not create).

**6. How is "organizers manage only their own events" enforced?**
`loadManageableEvent()` in `src/controllers/events.controller.js` loads the event, returns 404 if it does
not exist, and returns 403 when `event.organizer_id !== req.user.id` unless the caller is an admin. The same
check guards the registration list.

**7. Why 409 for a full event instead of 400?**
400 means the request itself is malformed. Here the request is fine but conflicts with the current state of
the resource, which is exactly what 409 Conflict means. The `error.code` tells the client which conflict
(`EVENT_FULL`, `ALREADY_REGISTERED`, `REGISTRATION_CLOSED`, `EVENT_CANCELLED`).

**8. Where is validation done?**
Three levels: request validation in `src/utils/validate.js` (types, lengths, email format, dates, enums),
business rules in the controllers (deadline, capacity, ownership, duplicates), and `CHECK`/`UNIQUE`/
`FOREIGN KEY` constraints in `src/db/schema.sql`. Defence in depth — the database is the last line even if
a future endpoint forgets a check.

**9. How are dates handled?**
Everything is stored as an ISO 8601 UTC string (`2026-12-30T10:00:00.000Z`). That sorts correctly as text
and SQLite's `date()` can still group by calendar day. The API also accepts a plain `2026-12-30` and treats
it as midnight UTC. The `date=` filter matches the UTC day.

**10. Why keep cancelled rows instead of deleting them?**
`DELETE /api/events/:id` sets `status = 'cancelled'` and `DELETE /api/registrations/:id` sets
`status = 'cancelled'` with a timestamp. The history stays (useful for the organizer's report), the row can
be reactivated if the student registers again, and nothing silently disappears from the database.

**11. How does a student who cancelled register again if there is a UNIQUE constraint?**
The constraint is on `(event_id, student_id)` regardless of status, so the controller finds the old row and
sets it back to `confirmed` with `cancelled_at = NULL` instead of inserting a second row.

**12. Is SQL injection possible?**
No raw string concatenation of user input. Every query is a prepared statement with bound parameters
(`db.prepare('... WHERE id = ?').get(id)`). Dynamic filters only ever append fixed SQL fragments and push
their values into the parameter array (`src/models/event.model.js`).

**13. What happens when an event is cancelled? Do its registrations disappear?**
No. The event shows `status: "cancelled"`, no new registrations are accepted (`409 EVENT_CANCELLED`), and
the student's own registration list still shows the event with its cancelled status so they can see why.

**14. How would you add email notifications?**
A `notifications` table plus a job that runs after a registration is committed: on register, on cancel and
on event cancellation. Because the write already happens in a transaction, the notification can be queued
in the same transaction and sent afterwards, so nothing is sent for a rolled-back registration.

**15. How would you scale this to the whole university?**
Move to PostgreSQL (`src/db/index.js` and the SQL in `src/models/` are the only places that change), add a
connection pool, cache the event list, and run several stateless instances behind a load balancer since the
JWT carries the identity. Add rate limiting on `/auth/login` and refresh tokens.

**16. Why SQLite? Isn't it a toy database?**
It is a real SQL engine with transactions, foreign keys and constraints, used in production for embedded
and single-server workloads. For one college and a few thousand registrations it removes an entire
installation step, which is why `npm install && npm start` is the whole setup.

**17. What does the token contain and what do you do with it on the client?**
`sub` (user id) and `role`, plus `iat`/`exp`. The client sends it as `Authorization: Bearer <token>`. In a
browser front end it would live in memory or an http-only cookie, never in localStorage if you can avoid it.

**18. Show me the tests.**
`npm test` — 40 tests using Node's built-in test runner against a real server and a temporary database.
They cover the happy path plus every rejection: duplicate email, role escalation, bad payload, past
deadline, full event, cancelled event, wrong owner, double cancel, missing ids.

---

## C. Five-minute demo script

1. `npm start` — point at the console output: tables created, demo data seeded, port 4000.
2. `GET /api/health` in the browser → `{"status":"ok"}`.
3. Log in as the organizer in Postman/`api.http` → show the JWT in the response, paste it as the token.
4. `POST /api/events` with the sample body → 201, `available_seats` equals `capacity`.
5. `GET /api/events?scope=upcoming` → show the list, point at `registered_count` and `available_seats`.
6. Log in as the student, `POST /api/events/4/register` → 201, seats go down by one.
7. Run it again → 409 `ALREADY_REGISTERED`. Register for the Robotics Workshop (3/3) → 409 `EVENT_FULL`.
8. `GET /api/registrations/my` → only that student's rows.
9. Back as the organizer: `GET /api/events/1/registrations` → the student names; add `?search=Aisha`.
10. `GET /api/organizer/dashboard` → totals, seats left, fill rate.
11. Break it on purpose: call `POST /api/events` with the student token → 403; call `GET /api/events/999999`
    → 404; send `capacity: 0` → 400 with `error.field`.
12. Finish with `npm test` → 40 passing.

## D. "Break it" checklist the examiner may try

| Try this | Expected |
| --- | --- |
| No `Authorization` header | 401 `UNAUTHORIZED` |
| Token from another user | Their own data only, never someone else's |
| Student calls `POST /api/events` | 403 `FORBIDDEN` |
| Organizer edits an event they did not create | 403 |
| Register twice | 409 `ALREADY_REGISTERED` |
| Register for a full event | 409 `EVENT_FULL` |
| Register after the deadline | 409 `REGISTRATION_CLOSED` |
| Register for a cancelled event | 409 `EVENT_CANCELLED` |
| Register with an id like `abc` | 400, `error.field: "eventId"` |
| Register with an id that does not exist | 404 `EVENT_NOT_FOUND` |
| `capacity: -5` or `"ten"` | 400, `error.field: "capacity"` |
| Deadline after the start date | 400, `error.field: "registration_deadline"` |
| Register as an organizer | 403 |
| Cancel someone else's registration | 403 |
| Cancel the same registration twice | 409 `ALREADY_CANCELLED` |
| Login with a wrong password | 401 `INVALID_CREDENTIALS`, no hint about which field |
| Send broken JSON | 400 `INVALID_JSON` |
