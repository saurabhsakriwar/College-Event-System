const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/user.model');
const password = require('../utils/password');
const V = require('../utils/validate');
const { ApiError } = require('../utils/errors');

function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

/**
 * POST /api/auth/register
 * Public sign-up. It always creates a STUDENT: a request body asking for
 * role "admin" or "organizer" is ignored, so roles cannot be self-assigned.
 * Organizer and admin accounts are created by an admin through POST /api/users.
 */
async function register(req, res) {
  const body = req.body || {};
  const name = V.requireString(body.name, 'name', { min: 2, max: 80 });
  const email = V.requireEmail(body.email);
  const plainPassword = V.requirePassword(body.password);

  if (await User.findByEmail(email)) {
    throw ApiError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
  }

  const user = await User.create({
    name,
    email,
    password_hash: await password.hash(plainPassword),
    role: 'student',
  });

  res.status(201).json({
    message: 'Student account created.',
    user: User.toPublic(user),
    token: signToken(user),
  });
}

/** POST /api/auth/login -> JWT valid for JWT_EXPIRES_IN (default 2h). */
async function login(req, res) {
  const body = req.body || {};
  const email = V.requireEmail(body.email);
  const plainPassword = V.requirePassword(body.password);

  const user = await User.findByEmail(email);
  // Same message for "no such user" and "wrong password" so the API does not leak which emails exist.
  const ok = user ? await password.compare(plainPassword, user.password_hash) : false;
  if (!ok) {
    throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  res.json({
    message: 'Logged in.',
    user: User.toPublic(user),
    token: signToken(user),
    expires_in: config.jwtExpiresIn,
  });
}

/** GET /api/auth/me -> the account behind the token. */
async function me(req, res) {
  res.json({ user: User.toPublic(req.user) });
}

module.exports = { register, login, me, signToken };
