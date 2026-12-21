const db = require('../db');

async function create({ name, email, password_hash, role = 'student' }) {
  const inserted = await db.get(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id',
    [name, email, password_hash, role]
  );
  return findById(inserted.id);
}

async function findById(id) {
  return db.get('SELECT * FROM users WHERE id = ?', [id]);
}

async function findByEmail(email) {
  return db.get('SELECT * FROM users WHERE email = ?', [String(email).trim().toLowerCase()]);
}

async function list({ role = null, search = null } = {}) {
  const where = [];
  const params = [];
  if (role) {
    where.push('role = ?');
    params.push(role);
  }
  if (search) {
    where.push('(LOWER(name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?))');
    params.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db.all(`SELECT * FROM users ${whereSql} ORDER BY id ASC`, params);
}

async function updateRole(id, role) {
  await db.run('UPDATE users SET role = ? WHERE id = ?', [role, id]);
  return findById(id);
}

async function count() {
  const row = await db.get('SELECT COUNT(*) AS count FROM users');
  return Number(row.count);
}

/** Never send password_hash to a client. */
function toPublic(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    created_at: user.created_at,
  };
}

module.exports = { create, findById, findByEmail, list, updateRole, count, toPublic };
