const { ApiError } = require('./errors');

/**
 * Small hand-written validators. Each one either returns a clean value or throws
 * an ApiError(400) that names the offending field, so bad input never reaches SQL.
 */
function fail(message, field) {
  throw ApiError.badRequest(message, field);
}

function isBlank(value) {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function requireString(value, field, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') fail(`${field} is required and must be text`, field);
  const text = value.trim();
  if (text.length < min) fail(`${field} must be at least ${min} characters long`, field);
  if (text.length > max) fail(`${field} must be at most ${max} characters long`, field);
  return text;
}

function optionalString(value, field, { max = 500 } = {}) {
  if (isBlank(value)) return null;
  if (typeof value !== 'string') fail(`${field} must be text`, field);
  const text = value.trim();
  if (text.length > max) fail(`${field} must be at most ${max} characters long`, field);
  return text;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function requireEmail(value, field = 'email') {
  if (typeof value !== 'string') fail(`${field} is required`, field);
  const email = value.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) fail(`${field} must be a valid email address`, field);
  if (email.length > 160) fail(`${field} must be at most 160 characters long`, field);
  return email;
}

function requirePassword(value, field = 'password') {
  if (typeof value !== 'string') fail(`${field} is required`, field);
  if (value.length < 8) fail(`${field} must be at least 8 characters long`, field);
  if (value.length > 72) fail(`${field} must be at most 72 characters long`, field);
  return value;
}

function toInteger(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '' && /^-?\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return NaN;
}

function requireInt(value, field, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = toInteger(value);
  if (!Number.isInteger(number)) fail(`${field} must be a whole number`, field);
  if (number < min) fail(`${field} must be at least ${min}`, field);
  if (number > max) fail(`${field} must be at most ${max}`, field);
  return number;
}

function optionalInt(value, field, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (isBlank(value)) return null;
  return requireInt(value, field, { min, max });
}

/** Positive database id, e.g. from a route param. Rejects "abc", "1.5", "-3", "0". */
function parseId(value, field = 'id') {
  const number = toInteger(value);
  if (!Number.isInteger(number) || number <= 0) fail(`${field} must be a positive integer`, field);
  return number;
}

/** Accepts an ISO 8601 timestamp ("2026-12-31T18:00:00Z") or a plain date ("2026-12-31"). */
function requireDate(value, field) {
  if (isBlank(value)) fail(`${field} is required`, field);
  const raw = String(value).trim();
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw;
  const date = new Date(candidate);
  if (Number.isNaN(date.getTime())) {
    fail(`${field} must be a valid date, e.g. 2026-12-31T18:00:00Z or 2026-12-31`, field);
  }
  return date.toISOString();
}

function optionalDate(value, field) {
  if (isBlank(value)) return null;
  return requireDate(value, field);
}

function requireEnum(value, field, allowed, { fallback = null } = {}) {
  if (isBlank(value)) {
    if (fallback !== null) return fallback;
    fail(`${field} is required (one of: ${allowed.join(', ')})`, field);
  }
  const text = String(value).trim().toLowerCase();
  if (!allowed.includes(text)) fail(`${field} must be one of: ${allowed.join(', ')}`, field);
  return text;
}

function optionalEnum(value, field, allowed, { fallback = null } = {}) {
  if (isBlank(value)) return fallback;
  return requireEnum(value, field, allowed);
}

module.exports = {
  isBlank,
  requireString,
  optionalString,
  requireEmail,
  requirePassword,
  requireInt,
  optionalInt,
  parseId,
  requireDate,
  optionalDate,
  requireEnum,
  optionalEnum,
};
