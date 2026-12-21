const db = require('../db');

const SELECT_REGISTRATION = `
  SELECT r.*,
         e.title            AS event_title,
         e.venue            AS event_venue,
         e.category         AS event_category,
         e.starts_at        AS event_starts_at,
         e.registration_deadline AS event_registration_deadline,
         e.capacity         AS event_capacity,
         e.status           AS event_status,
         e.organizer_id     AS event_organizer_id,
         u.name             AS student_name,
         u.email            AS student_email
  FROM registrations r
  JOIN events e ON e.id = r.event_id
  JOIN users  u ON u.id = r.student_id
`;

function toApi(row) {
  if (!row) return null;
  return {
    id: row.id,
    event_id: row.event_id,
    student_id: row.student_id,
    status: row.status,
    registered_at: row.created_at,
    cancelled_at: row.cancelled_at,
    event: {
      id: row.event_id,
      title: row.event_title,
      venue: row.event_venue,
      category: row.event_category,
      starts_at: row.event_starts_at,
      registration_deadline: row.event_registration_deadline,
      capacity: row.event_capacity,
      status: row.event_status,
    },
  };
}

function findById(id) {
  return db.prepare(`${SELECT_REGISTRATION} WHERE r.id = ?`).get(id) || null;
}

function findByEventAndStudent(eventId, studentId) {
  return db
    .prepare('SELECT * FROM registrations WHERE event_id = ? AND student_id = ?')
    .get(eventId, studentId) || null;
}

function countConfirmed(eventId) {
  return db
    .prepare("SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status = 'confirmed'")
    .get(eventId).count;
}

function create(eventId, studentId) {
  const info = db
    .prepare("INSERT INTO registrations (event_id, student_id, status) VALUES (?, ?, 'confirmed')")
    .run(eventId, studentId);
  return findById(Number(info.lastInsertRowid));
}

/** A student who cancelled earlier can register again: the old row is reactivated. */
function reactivate(id) {
  db.prepare("UPDATE registrations SET status = 'confirmed', cancelled_at = NULL WHERE id = ?").run(id);
  return findById(id);
}

function cancel(id) {
  db.prepare("UPDATE registrations SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ?").run(id);
  return findById(id);
}

/** Registrations of one event, optionally filtered by student name or email. */
function listByEvent(eventId, { search = null, status = null } = {}) {
  const where = ['r.event_id = ?'];
  const params = [eventId];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(u.name LIKE ? COLLATE NOCASE OR u.email LIKE ? COLLATE NOCASE)');
    params.push(`%${search}%`, `%${search}%`);
  }
  return db
    .prepare(
      `SELECT r.*, u.name AS student_name, u.email AS student_email
         FROM registrations r
         JOIN users u ON u.id = r.student_id
        WHERE ${where.join(' AND ')}
        ORDER BY r.created_at ASC, r.id ASC`
    )
    .all(...params)
    .map((row) => ({
      id: row.id,
      status: row.status,
      registered_at: row.created_at,
      cancelled_at: row.cancelled_at,
      student: { id: row.student_id, name: row.student_name, email: row.student_email },
    }));
}

/** A student's own registrations, newest event first. */
function listByStudent(studentId, { status = null } = {}) {
  const where = ['r.student_id = ?'];
  const params = [studentId];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  return db
    .prepare(`${SELECT_REGISTRATION} WHERE ${where.join(' AND ')} ORDER BY e.starts_at ASC`)
    .all(...params)
    .map(toApi);
}

module.exports = {
  findById,
  findByEventAndStudent,
  countConfirmed,
  create,
  reactivate,
  cancel,
  listByEvent,
  listByStudent,
  toApi,
};
