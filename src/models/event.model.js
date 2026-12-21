const db = require('../db');

/**
 * Base query shared by every read: joins the organizer and counts the confirmed
 * registrations, so "available seats" is always derived from live data.
 */
const SELECT_EVENT = `
  SELECT e.*,
         u.name  AS organizer_name,
         u.email AS organizer_email,
         (SELECT COUNT(*) FROM registrations r
           WHERE r.event_id = e.id AND r.status = 'confirmed') AS registered_count
  FROM events e
  JOIN users u ON u.id = e.organizer_id
`;

function toApi(row) {
  if (!row) return null;
  const registered = Number(row.registered_count || 0);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    venue: row.venue,
    starts_at: row.starts_at,
    registration_deadline: row.registration_deadline,
    capacity: row.capacity,
    registered_count: registered,
    available_seats: Math.max(row.capacity - registered, 0),
    is_full: registered >= row.capacity,
    status: row.status,
    organizer: {
      id: row.organizer_id,
      name: row.organizer_name,
      email: row.organizer_email,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getById(id) {
  return toApi(await db.get(`${SELECT_EVENT} WHERE e.id = ?`, [id]));
}

/** SQL that matches one calendar day, in UTC, on either engine. */
function sameDaySql(column) {
  return db.dialect === 'pg' ? `(${column} AT TIME ZONE 'UTC')::date = ?::date` : `date(${column}) = ?`;
}

/**
 * Filters: scope (upcoming | past | all), status (published | cancelled | all),
 * free-text search, category, a single calendar date, organizer, plus pagination.
 */
async function list({ scope = 'all', status = 'all', search = null, category = null, date = null, organizerId = null, page = 1, limit = 10 } = {}) {
  const where = [];
  const params = [];
  const nowIso = new Date().toISOString();

  if (scope === 'upcoming') {
    where.push('e.starts_at >= ?');
    params.push(nowIso);
  } else if (scope === 'past') {
    where.push('e.starts_at < ?');
    params.push(nowIso);
  }

  if (status !== 'all') {
    where.push('e.status = ?');
    params.push(status);
  }
  if (category) {
    where.push('LOWER(e.category) = LOWER(?)');
    params.push(category);
  }
  if (organizerId) {
    where.push('e.organizer_id = ?');
    params.push(organizerId);
  }
  if (date) {
    where.push(sameDaySql('e.starts_at'));
    params.push(date);
  }
  if (search) {
    where.push(`(LOWER(e.title) LIKE LOWER(?)
                 OR LOWER(e.description) LIKE LOWER(?)
                 OR LOWER(e.category) LIKE LOWER(?)
                 OR LOWER(e.venue) LIKE LOWER(?))`);
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await db.get(`SELECT COUNT(*) AS count FROM events e ${whereSql}`, params);
  const offset = (page - 1) * limit;
  const rows = await db.all(
    `${SELECT_EVENT} ${whereSql} ORDER BY e.starts_at ASC, e.id ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const total = Number(totalRow.count);
  return {
    events: rows.map(toApi),
    total,
    page,
    limit,
    total_pages: Math.max(Math.ceil(total / limit), 1),
  };
}

async function create({ organizer_id, title, description, category, venue, starts_at, registration_deadline, capacity }) {
  const inserted = await db.get(
    `INSERT INTO events
       (organizer_id, title, description, category, venue, starts_at, registration_deadline, capacity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    [organizer_id, title, description, category, venue, starts_at, registration_deadline, capacity]
  );
  return getById(inserted.id);
}

/** Partial update: only the columns present in `changes` are written. */
async function update(id, changes) {
  const allowed = ['title', 'description', 'category', 'venue', 'starts_at', 'registration_deadline', 'capacity', 'status'];
  const sets = [];
  const params = [];
  for (const column of allowed) {
    if (changes[column] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(changes[column]);
    }
  }
  if (sets.length === 0) return getById(id);
  sets.push('updated_at = CURRENT_TIMESTAMP');
  params.push(id);
  await db.run(`UPDATE events SET ${sets.join(', ')} WHERE id = ?`, params);
  return getById(id);
}

async function cancel(id) {
  await db.run("UPDATE events SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
  return getById(id);
}

/** Raw row (without the joined organizer) for ownership checks. */
async function findRaw(id) {
  return db.get('SELECT * FROM events WHERE id = ?', [id]);
}

/**
 * Organizer dashboard: every event with its registration totals, seats left and
 * a fill percentage. Admin sees all events, an organizer sees only their own.
 */
async function dashboard({ organizerId = null } = {}) {
  const where = organizerId ? 'WHERE e.organizer_id = ?' : '';
  const params = organizerId ? [organizerId] : [];
  const rows = await db.all(
    `SELECT e.id, e.title, e.category, e.venue, e.starts_at, e.registration_deadline,
            e.capacity, e.status,
            COUNT(r.id) AS registered_count
       FROM events e
       LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'confirmed'
       ${where}
       GROUP BY e.id, e.title, e.category, e.venue, e.starts_at, e.registration_deadline, e.capacity, e.status
       ORDER BY e.starts_at ASC`,
    params
  );

  const nowIso = new Date().toISOString();
  const events = rows.map((row) => {
    const registered = Number(row.registered_count);
    const startsAt = row.starts_at instanceof Date ? row.starts_at.toISOString() : row.starts_at;
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      venue: row.venue,
      starts_at: startsAt,
      registration_deadline: row.registration_deadline,
      capacity: row.capacity,
      registered_count: registered,
      available_seats: Math.max(row.capacity - registered, 0),
      fill_rate: row.capacity === 0 ? 0 : Math.round((registered / row.capacity) * 1000) / 10,
      status: row.status,
      timing: startsAt >= nowIso ? 'upcoming' : 'past',
    };
  });

  const summary = events.reduce(
    (acc, event) => {
      acc.events += 1;
      acc.total_capacity += event.capacity;
      acc.total_registrations += event.registered_count;
      if (event.timing === 'upcoming' && event.status === 'published') acc.upcoming_events += 1;
      if (event.status === 'cancelled') acc.cancelled_events += 1;
      return acc;
    },
    { events: 0, upcoming_events: 0, cancelled_events: 0, total_capacity: 0, total_registrations: 0 }
  );
  summary.available_seats = Math.max(summary.total_capacity - summary.total_registrations, 0);

  return { summary, events };
}

module.exports = { getById, list, create, update, cancel, findRaw, dashboard, toApi, sameDaySql };
