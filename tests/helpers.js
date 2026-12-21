/**
 * Shared test helpers.
 *
 * Each test file runs in its own Node process, so every file gets its own
 * temporary SQLite database: the tests never touch data/app.db.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('node:events');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.DB_FILE = path.join(os.tmpdir(), `college-events-test-${process.pid}-${Date.now()}.db`);

const app = require('../src/app');
const db = require('../src/db');
const { seed } = require('../src/db/seed');

let server = null;
let baseUrl = null;

async function startTestServer() {
  await db.ready;
  await seed({ force: true });
  server = app.listen(0);
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  return baseUrl;
}

async function stopTestServer() {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
    server = null;
  }
  await db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(process.env.DB_FILE + suffix);
    } catch {
      /* already gone */
    }
  }
}

/** Minimal fetch wrapper: returns { status, body, headers }. */
async function request(method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(baseUrl + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed, headers: response.headers };
}

/** Logs in one of the seeded demo accounts and returns its JWT. */
async function login(email, password) {
  const response = await request('POST', '/api/auth/login', { body: { email, password } });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.token;
}

/** Creates a brand new student account through the public endpoint and returns { token, user }. */
async function newStudent(name = 'Test Student') {
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}.${Date.now()}@college.edu`;
  const response = await request('POST', '/api/auth/register', {
    body: { name, email, password: 'Student@123' },
  });
  if (response.status !== 201) {
    throw new Error(`Could not create student: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return { token: response.body.token, user: response.body.user, email };
}

const DEMO = {
  admin: { email: 'admin@college.edu', password: 'Admin@123' },
  organizer: { email: 'organizer@college.edu', password: 'Organizer@123' },
  student: { email: 'student@college.edu', password: 'Student@123' },
  aisha: { email: 'aisha@college.edu', password: 'Student@123' },
  karan: { email: 'karan@college.edu', password: 'Student@123' },
};

const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => new Date(Date.now() + days * DAY).toISOString();

/** A valid event body; override any field. */
function eventPayload(overrides = {}) {
  return {
    title: 'Cloud Computing Bootcamp',
    description: 'Hands-on session on deploying to the cloud.',
    category: 'workshop',
    venue: 'Seminar Hall 2',
    starts_at: daysFromNow(10),
    registration_deadline: daysFromNow(7),
    capacity: 40,
    ...overrides,
  };
}

module.exports = {
  startTestServer,
  stopTestServer,
  request,
  login,
  newStudent,
  eventPayload,
  daysFromNow,
  DEMO,
  db,
};
