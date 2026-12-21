const fs = require('fs');
const path = require('path');
const config = require('../config');

/**
 * One small data-access layer over two engines:
 *
 *   DATABASE_URL set  -> PostgreSQL (the live deployment on Render + Neon)
 *   otherwise         -> SQLite file (a laptop with no setup, and the test suite)
 *
 * Models write plain SQL with `?` placeholders and call all/get/run. For
 * PostgreSQL the placeholders are rewritten to $1, $2, ... so the same query
 * text works on both engines. Everything is async so both engines look alike
 * to the controllers.
 */
const databaseUrl = process.env.DATABASE_URL || '';
const dialect = databaseUrl ? 'pg' : 'sqlite';

let pool = null;
let sqlite = null;

if (dialect === 'pg') {
  const { Pool } = require('pg');
  const needsSsl = /sslmode=require|neon\.tech|render\.com/.test(databaseUrl);
  pool = new Pool({
    connectionString: databaseUrl,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
} else {
  const Database = require('better-sqlite3');
  const isMemory = config.dbFile === ':memory:';
  const dbFile = isMemory ? ':memory:' : path.resolve(config.dbFile);
  if (!isMemory) fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  sqlite = new Database(dbFile);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
}

/** Rewrites `?` placeholders to $1..$n for PostgreSQL. */
function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function executor(exec) {
  return exec || (dialect === 'pg' ? pool : sqlite);
}

async function all(sql, params = [], exec = null) {
  if (dialect === 'pg') {
    const result = await executor(exec).query(toPgPlaceholders(sql), params);
    return result.rows;
  }
  return executor(exec).prepare(sql).all(...params);
}

async function get(sql, params = [], exec = null) {
  const rows = await all(sql, params, exec);
  return rows.length ? rows[0] : null;
}

async function run(sql, params = [], exec = null) {
  if (dialect === 'pg') {
    const result = await executor(exec).query(toPgPlaceholders(sql), params);
    return { changes: result.rowCount, rows: result.rows };
  }
  const info = executor(exec).prepare(sql).run(...params);
  return { changes: info.changes, rows: [] };
}

/**
 * Runs `fn(exec)` inside one transaction and returns its result.
 * PostgreSQL: BEGIN/COMMIT on a dedicated client, so the same connection is
 * used throughout. SQLite: BEGIN IMMEDIATE, which takes the write lock up
 * front and serialises concurrent writers.
 */
async function tx(fn) {
  if (dialect === 'pg') {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(sqlite);
    sqlite.exec('COMMIT');
    return result;
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

/** Locks one event row for the "is there a free seat?" check (PostgreSQL only). */
async function lockEventRow(eventId, exec) {
  if (dialect !== 'pg') return;
  await all('SELECT id FROM events WHERE id = ? FOR UPDATE', [eventId], exec);
}

async function close() {
  if (dialect === 'pg') {
    await pool.end();
  } else if (sqlite) {
    sqlite.close();
  }
}

/** Creates the tables/indexes if they are missing. */
async function migrate() {
  const file = dialect === 'pg' ? 'schema.pg.sql' : 'schema.sql';
  const sql = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (dialect === 'pg') {
    await pool.query(sql);
  } else {
    sqlite.exec(sql);
  }
}

const ready = migrate().then(() => {
  if (config.nodeEnv !== 'test') {
    console.log(
      dialect === 'pg'
        ? '[db] PostgreSQL (DATABASE_URL)'
        : `[db] SQLite database: ${config.dbFile}`
    );
  }
});

module.exports = { dialect, ready, all, get, run, tx, close, lockEventRow, toPgPlaceholders };
