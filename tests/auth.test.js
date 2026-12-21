const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, request, login, DEMO } = require('./helpers');

test.before(startTestServer);
test.after(stopTestServer);

test('POST /api/auth/register creates a student account and returns a token', async () => {
  const res = await request('POST', '/api/auth/register', {
    body: { name: 'Neha Gupta', email: 'neha@college.edu', password: 'Secret@123' },
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, 'neha@college.edu');
  assert.equal(res.body.user.role, 'student');
  assert.ok(res.body.token, 'a JWT should come back so the client can log in straight away');
  assert.equal(res.body.user.password_hash, undefined, 'the password hash must never be returned');
});

test('public sign-up cannot grant itself a privileged role', async () => {
  const res = await request('POST', '/api/auth/register', {
    body: { name: 'Sneaky Admin', email: 'sneaky@college.edu', password: 'Secret@123', role: 'admin' },
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'student', 'role from the request body must be ignored');
});

test('registering an existing email returns 409', async () => {
  const res = await request('POST', '/api/auth/register', {
    body: { name: 'Rahul Again', email: DEMO.student.email, password: 'Secret@123' },
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'EMAIL_TAKEN');
});

test('register rejects a bad email and a short password with field-level 400s', async () => {
  const badEmail = await request('POST', '/api/auth/register', {
    body: { name: 'No Mail', email: 'not-an-email', password: 'Secret@123' },
  });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.error.field, 'email');

  const shortPassword = await request('POST', '/api/auth/register', {
    body: { name: 'Short Pass', email: 'short@college.edu', password: '123' },
  });
  assert.equal(shortPassword.status, 400);
  assert.equal(shortPassword.body.error.field, 'password');
});

test('POST /api/auth/login returns a usable token for the seeded accounts', async () => {
  const res = await request('POST', '/api/auth/login', {
    body: { email: DEMO.student.email, password: DEMO.student.password },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'student');
  assert.ok(res.body.token);

  const me = await request('GET', '/api/auth/me', { token: res.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, DEMO.student.email);
  assert.equal(me.body.user.password_hash, undefined);
});

test('login with a wrong password returns 401 without saying which part was wrong', async () => {
  const res = await request('POST', '/api/auth/login', {
    body: { email: DEMO.student.email, password: 'WrongPassword1' },
  });

  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
  assert.match(res.body.error.message, /invalid email or password/i);
});

test('protected routes reject a missing or invalid token', async () => {
  const noToken = await request('GET', '/api/auth/me');
  assert.equal(noToken.status, 401);

  const badToken = await request('GET', '/api/auth/me', { token: 'this.is.not.a.jwt' });
  assert.equal(badToken.status, 401);

  const events = await request('GET', '/api/events');
  assert.equal(events.status, 401, 'event listing also needs a token');
});

test('each demo account gets its own role in the token', async () => {
  const organizerToken = await login(DEMO.organizer.email, DEMO.organizer.password);
  const organizerMe = await request('GET', '/api/auth/me', { token: organizerToken });
  assert.equal(organizerMe.body.user.role, 'organizer');

  const adminToken = await login(DEMO.admin.email, DEMO.admin.password);
  const adminMe = await request('GET', '/api/auth/me', { token: adminToken });
  assert.equal(adminMe.body.user.role, 'admin');
});

test('unknown routes return a JSON 404', async () => {
  const token = await login(DEMO.student.email, DEMO.student.password);
  const res = await request('GET', '/api/does-not-exist', { token });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'ROUTE_NOT_FOUND');
});
