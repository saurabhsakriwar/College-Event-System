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

async function findById(id, exec = null) {
  return db.get(`${SELECT_REGISTRATION} WHERE r.id = ?`, [id], exec);
}

async function findByEventAndStudent(eventId, studentId, exec = null) {
  return db.get('SELECT * FROM registrations WHERE event_id = ? AND student_id = ?', [eventId, studentId], exec);
}

async function countConfirmed(eventId, exec = null) {
  const row = await db.get(
    "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status = 'confirmed'",
    [eventId],
    exec
  );
  return Number(row.count);
}

async function create(eventId, studentId, exec = null) {
  const inserted = await db.get(
    "INSERT INTO registrations (event_id, student_id, status) VALUES (?, ?, 'confirmed') RETURNING id",
    [eventId, studentId],
    exec
  );
  return findById(inserted.id, exec);
}

/** A student who cancelled earlier can register again: the old row is reactivated. */
async function reactivate(id, exec = null) {
  await db.run("UPDATE registrations SET status = 'confirmed', cancelled_at = NULL WHERE id = ?", [id], exec);
  return findById(id, exec);
}

async function cancel(id) {
  await db.run("UPDATE registrations SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
  return findById(id);
}

/** Registrations of one event, optionally filtered by student name or email. */
async function listByEvent(eventId, { search = null, status = null } = {}) {
  const where = ['r.event_id = ?'];
  const params = [eventId];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(LOWER(u.name) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?))');
    params.push(`%${search}%`, `%${search}%`);
  }
  const rows = await db.all(
    `SELECT r.*, u.name AS student_name, u.email AS student_email
       FROM registrations r
       JOIN users u ON u.id = r.student_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.created_at ASC, r.id ASC`,
    params
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    registered_at: row.created_at,
    cancelled_at: row.cancelled_at,
    student: { id: row.student_id, name: row.student_name, email: row.student_email },
  }));
}

/** A student's own registrations, soonest event first. */
async function listByStudent(studentId, { status = null } = {}) {
  const where = ['r.student_id = ?'];
  const params = [studentId];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  const rows = await db.all(
    `${SELECT_REGISTRATION} WHERE ${where.join(' AND ')} ORDER BY e.starts_at ASC`,
    params
  );
  return rows.map(toApi);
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
