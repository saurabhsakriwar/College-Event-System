const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/user.model');
const { ApiError } = require('../utils/errors');

/** Reads "Authorization: Bearer <token>" and returns the raw token, or null. */
function readBearerToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (!token || scheme.toLowerCase() !== 'bearer') return null;
  return token;
}

/**
 * Verifies the JWT, loads the user from the database (so a deleted user or a changed
 * role takes effect immediately) and attaches it as req.user.
 */
async function authenticate(req, res, next) {
  try {
    const token = readBearerToken(req);
    if (!token) {
      throw ApiError.unauthorized('Missing token. Send "Authorization: Bearer <token>".');
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') throw ApiError.unauthorized('Token has expired. Please log in again.');
      throw ApiError.unauthorized('Invalid token.');
    }

    const user = await User.findById(Number(payload.sub));
    if (!user) throw ApiError.unauthorized('The account for this token no longer exists.');

    req.user = user;
    req.tokenPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

/** Route guard: only the listed roles may continue. Must run after authenticate(). */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `This action is restricted to: ${roles.join(', ')}. Your role is ${req.user.role}.`
        )
      );
    }
    next();
  };
}

module.exports = { authenticate, requireRole, readBearerToken };
