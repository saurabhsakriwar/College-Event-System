const bcrypt = require('bcryptjs');

/** bcrypt work factor. 10 is the common default: fast enough for a demo, slow enough to resist guessing. */
const SALT_ROUNDS = 10;

async function hash(plainPassword) {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

async function compare(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

module.exports = { hash, compare, SALT_ROUNDS };
