const User = require('../models/user.model');
const password = require('../utils/password');
const V = require('../utils/validate');
const { ApiError } = require('../utils/errors');

const ROLES = ['student', 'organizer', 'admin'];

/** GET /api/users?role=&search= (admin) */
async function list(req, res) {
  const role = V.optionalEnum(req.query.role, 'role', ROLES);
  const search = V.optionalString(req.query.search, 'search', { max: 100 });
  const users = (await User.list({ role, search })).map(User.toPublic);
  res.json({ count: users.length, users });
}

/**
 * POST /api/users (admin)
 * The only way to create an organizer or another admin, since public
 * sign-up always creates students.
 */
async function create(req, res) {
  const body = req.body || {};
  const name = V.requireString(body.name, 'name', { min: 2, max: 80 });
  const email = V.requireEmail(body.email);
  const plainPassword = V.requirePassword(body.password);
  const role = V.requireEnum(body.role, 'role', ROLES, { fallback: 'student' });

  if (await User.findByEmail(email)) {
    throw ApiError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
  }

  const user = await User.create({
    name,
    email,
    password_hash: await password.hash(plainPassword),
    role,
  });
  res.status(201).json({ message: `${role} account created.`, user: User.toPublic(user) });
}

/** PATCH /api/users/:id/role (admin) - an admin cannot change their own role. */
async function updateRole(req, res) {
  const userId = V.parseId(req.params.userId, 'userId');
  const role = V.requireEnum((req.body || {}).role, 'role', ROLES);

  if (userId === req.user.id) {
    throw ApiError.badRequest('You cannot change your own role.', 'role');
  }
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound(`User ${userId} was not found.`, 'USER_NOT_FOUND');

  const updated = await User.updateRole(userId, role);
  res.json({ message: `Role updated to ${role}.`, user: User.toPublic(updated) });
}

module.exports = { list, create, updateRole };
