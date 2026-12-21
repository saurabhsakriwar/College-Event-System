const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, request, login, DEMO } = require('./helpers');

let adminToken;
let organizerToken;
let studentToken;

test.before(async () => {
  await startTestServer();
  adminToken = await login(DEMO.admin.email, DEMO.admin.password);
  organizerToken = await login(DEMO.organizer.email, DEMO.organizer.password);
  studentToken = await login(DEMO.student.email, DEMO.student.password);
});
test.after(stopTestServer);

test('the admin can list users, optionally filtered by role', async () => {
  const all = await request('GET', '/api/users', { token: adminToken });
  assert.equal(all.status, 200);
  assert.ok(all.body.count >= 5);
  for (const user of all.body.users) {
    assert.equal(user.password_hash, undefined, 'hashes never leave the server');
  }

  const students = await request('GET', '/api/users?role=student', { token: adminToken });
  for (const user of students.body.users) {
    assert.equal(user.role, 'student');
  }
});

test('only an admin can list or create users', async () => {
  const asOrganizer = await request('GET', '/api/users', { token: organizerToken });
  assert.equal(asOrganizer.status, 403);

  const createAsStudent = await request('POST', '/api/users', {
    token: studentToken,
    body: { name: 'Hacker', email: 'hacker@college.edu', password: 'Secret@123', role: 'admin' },
  });
  assert.equal(createAsStudent.status, 403);
});

test('the admin creates organizer accounts (public sign-up cannot)', async () => {
  const email = `new.organizer.${Date.now()}@college.edu`;
  const res = await request('POST', '/api/users', {
    token: adminToken,
    body: { name: 'New Organizer', email, password: 'Organizer@123', role: 'organizer' },
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'organizer');

  const token = await login(email, 'Organizer@123');
  const created = await request('POST', '/api/events', {
    token,
    body: {
      title: 'Event By New Organizer',
      venue: 'Room 101',
      starts_at: new Date(Date.now() + 9 * 86400000).toISOString(),
      registration_deadline: new Date(Date.now() + 6 * 86400000).toISOString(),
      capacity: 10,
    },
  });
  assert.equal(created.status, 201);
});

test('the admin can change a role but not their own', async () => {
  const users = await request('GET', '/api/users?role=student', { token: adminToken });
  const target = users.body.users.find((u) => u.email === DEMO.karan.email);

  const promoted = await request('PATCH', `/api/users/${target.id}/role`, {
    token: adminToken,
    body: { role: 'organizer' },
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.role, 'organizer');

  const me = await request('GET', '/api/auth/me', { token: adminToken });
  const own = await request('PATCH', `/api/users/${me.body.user.id}/role`, {
    token: adminToken,
    body: { role: 'student' },
  });
  assert.equal(own.status, 400);
  assert.equal(own.body.error.field, 'role');

  const badRole = await request('PATCH', `/api/users/${target.id}/role`, {
    token: adminToken,
    body: { role: 'superuser' },
  });
  assert.equal(badRole.status, 400);
});
