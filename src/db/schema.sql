-- College Event & Registration Management System - database schema (SQLite)
-- The schema is idempotent: it is executed on every start and only creates what is missing.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'student'
                        CHECK (role IN ('student', 'organizer', 'admin')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  organizer_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title                 TEXT    NOT NULL,
  description           TEXT    NOT NULL DEFAULT '',
  category              TEXT    NOT NULL DEFAULT 'general',
  venue                 TEXT    NOT NULL,
  starts_at             TEXT    NOT NULL,   -- ISO 8601 UTC, e.g. 2026-12-31T18:00:00.000Z
  registration_deadline TEXT    NOT NULL,   -- ISO 8601 UTC
  capacity              INTEGER NOT NULL CHECK (capacity > 0),
  status                TEXT    NOT NULL DEFAULT 'published'
                                CHECK (status IN ('published', 'cancelled')),
  created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (registration_deadline <= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_events_starts_at  ON events(starts_at);
CREATE INDEX IF NOT EXISTS idx_events_organizer  ON events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_events_status     ON events(status);

CREATE TABLE IF NOT EXISTS registrations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  student_id   INTEGER NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  status       TEXT    NOT NULL DEFAULT 'confirmed'
                       CHECK (status IN ('confirmed', 'cancelled')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  cancelled_at TEXT,
  -- One row per student per event: the database itself blocks duplicate registrations.
  UNIQUE (event_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_registrations_event   ON registrations(event_id, status);
CREATE INDEX IF NOT EXISTS idx_registrations_student ON registrations(student_id, status);
