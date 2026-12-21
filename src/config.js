require('dotenv').config({ quiet: true });

/**
 * Central configuration. Everything that can change between machines lives here
 * so the rest of the code never reads process.env directly.
 */
const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me-in-env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2h',
  dbFile: process.env.DB_FILE || './data/app.db',
};

if (config.nodeEnv === 'production' && config.jwtSecret === 'dev-only-secret-change-me-in-env') {
  console.warn('[config] WARNING: JWT_SECRET is not set. Set it in .env before deploying.');
}

module.exports = config;
