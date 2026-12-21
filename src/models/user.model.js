const db = require('../db');

const INSERT = db.prepare(
  'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
);
const SELECT_BY_ID = db.prepare('SELECT * FROM users WHERE id = ?');
const SELECT_BY_EMAIL = db.prepare('SELECT * FROM users WHERE email = ?');
const UPDATE_ROLE = db.prepare('UPDATE users SET role = ? WHERE id = ?');
const COUNT_ALL = db.prepare('SELECT COUNT(*) AS count FROM users');

function create({ name, email, password_hash, role = 'student' }) {
  const info = INSERT.run(name, email, password_hash, role);
  return findById(Number(info.lastInsertRowid));
}

function findById(id) {
  return SELECT_BY_ID.get(id) || null;
}

function findByEmail(email) {
  return SELECT_BY_EMAIL.get(String(email).trim().toLowerCase()) || null;
}

function list({ role = null, search = null } = {}) {
  const where = [];
  const params = [];
  if (role) {
    where.push('role = ?');
    params.push(role);
  }
  if (search) {
    where.push('(name LIKE ? OR email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db
    .prepare(`SELECT * FROM users ${whereSql} ORDER BY id ASC`)
    .all(...params);
}

function updateRole(id, role) {
  UPDATE_ROLE.run(role, id);
  return findById(id);
}

function count() {
  return COUNT_ALL.get().count;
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
