const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

/**
 * Single shared SQLite connection for the whole process.
 * better-sqlite3 is synchronous, so no connection pool is needed.
 */
const isMemory = config.dbFile === ':memory:';
const dbFile = isMemory ? ':memory:' : path.resolve(config.dbFile);

if (!isMemory) {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
}

const db = new Database(dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create the tables/indexes if they do not exist yet.
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

if (config.nodeEnv !== 'test') {
  console.log(`[db] SQLite database: ${dbFile}`);
}

module.exports = db;
