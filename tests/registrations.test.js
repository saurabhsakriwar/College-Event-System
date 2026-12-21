const test = require('node:test');
const assert = require('node:assert/strict');
const {
  startTestServer, stopTestServer, request, login, newStudent, eventPayload, daysFromNow, DEMO,
} = require('./helpers');

let organizerToken;
let studentToken;
let studentUser;
let karanToken;

/** Finds a seeded event by a word in its title. */
async function findEvent(search, token) {
  const res = await request('GET', `/api/events?search=${encodeURIComponent(search)}&limit=50`, { token });
  return res.body.events[0];
}

test.before(async () => {
  await startTestServer();
  organizerToken = await login(DEMO.organizer.email, DEMO.organizer.password);
  studentToken = await login(DEMO.student.email, DEMO.student.password);
  karanToken = await login(DEMO.karan.email, DEMO.karan.password);
  const me = await request('GET', '/api/auth/me', { token: studentToken });
  studentUser = me.body.user;
});
test.after(stopTestServer);

test('a student can register for an upcoming event and a seat is taken', async () => {
  const event = await findEvent('Cultural Fest', studentToken);
  const before = event.available_seats;

  const res = await request('POST', `/api/events/${event.id}/register`, { token: studentToken });

  assert.equal(res.status, 201);
  assert.equal(res.body.registration.status, 'confirmed');
  assert.equal(res.body.registration.event_id, event.id);
  assert.equal(res.body.registration.student_id, studentUser.id);
  assert.equal(res.body.event.available_seats, before - 1, 'one seat should be gone');

  const after = await request('GET', `/api/events/${event.id}`, { token: studentToken });
  assert.equal(after.body.my_registration.status, 'confirmed');
  assert.equal(after.body.event.available_seats, before - 1);
});

test('a second registration for the same event is rejected', async () => {
  const event = await findEvent('Cultural Fest', studentToken);
  const res = await request('POST', `/api/events/${event.id}/register`, { token: studentToken });

  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'ALREADY_REGISTERED');
});

test('registering for a full event returns 409 EVENT_FULL', async () => {
  const robotics = await findEvent('Robotics', studentToken);
  assert.equal(robotics.is_full, true);
  assert.equal(robotics.available_seats, 0);

  const freshStudent = await newStudent('Late Comer');
  const res = await request('POST', `/api/events/${robotics.id}/register`, { token: freshStudent.token });

  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'EVENT_FULL');
});

test('registering after the deadline returns 409 REGISTRATION_CLOSED', async () => {
  const created = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({
      title: 'Deadline Already Passed',
      starts_at: daysFromNow(6),
      registration_deadline: daysFromNow(-1),
    }),
  });
  assert.equal(created.status, 201);

  const res = await request('POST', `/api/events/${created.body.event.id}/register`, { token: studentToken });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'REGISTRATION_CLOSED');
});

test('registering for a cancelled event returns 409 EVENT_CANCELLED', async () => {
  const walk = await findEvent('Photography Walk', studentToken);
  assert.equal(walk.status, 'cancelled');

  const res = await request('POST', `/api/events/${walk.id}/register`, { token: studentToken });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'EVENT_CANCELLED');
});

test('registering for an event that does not exist returns 404', async () => {
  const res = await request('POST', '/api/events/999999/register', { token: studentToken });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'EVENT_NOT_FOUND');
});

test('an organizer cannot register as a student', async () => {
  const event = await findEvent('TechSprint', studentToken);
  const res = await request('POST', `/api/events/${event.id}/register`, { token: organizerToken });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('GET /api/registrations/my returns only the caller registrations', async () => {
  const res = await request('GET', '/api/registrations/my', { token: studentToken });

  assert.equal(res.status, 200);
  assert.ok(res.body.count >= 2);
  for (const registration of res.body.registrations) {
    assert.equal(registration.student_id, studentUser.id, 'a student must never see another student row');
    assert.ok(registration.event.title, 'each row carries its event details');
  }

  const confirmed = await request('GET', '/api/registrations/my?status=confirmed', { token: studentToken });
  assert.equal(confirmed.status, 200);
  for (const registration of confirmed.body.registrations) {
    assert.equal(registration.status, 'confirmed');
  }
});

test('an organizer can list and search the students registered for their event', async () => {
  const seminar = await findEvent('AI & ML', organizerToken);

  const all = await request('GET', `/api/events/${seminar.id}/registrations`, { token: organizerToken });
  assert.equal(all.status, 200);
  assert.equal(all.body.count, 2);
  assert.equal(all.body.event.registered_count, 2);
  assert.equal(all.body.event.available_seats, seminar.capacity - 2);
  const names = all.body.registrations.map((r) => r.student.name);
  assert.ok(names.includes('Rahul Verma'));
  assert.ok(names.includes('Aisha Khan'));

  const byName = await request('GET', `/api/events/${seminar.id}/registrations?search=Aisha`, { token: organizerToken });
  assert.equal(byName.status, 200);
  assert.equal(byName.body.count, 1);
  assert.equal(byName.body.registrations[0].student.email, DEMO.aisha.email);

  const byEmail = await request('GET', `/api/events/${seminar.id}/registrations?search=${encodeURIComponent(DEMO.aisha.email)}`, { token: organizerToken });
  assert.equal(byEmail.body.count, 1);
});

test('students and other organizers cannot read an event registration list', async () => {
  const seminar = await findEvent('AI & ML', studentToken);

  const asStudent = await request('GET', `/api/events/${seminar.id}/registrations`, { token: studentToken });
  assert.equal(asStudent.status, 403);

  const asOtherStudent = await request('GET', `/api/events/${seminar.id}/registrations`, { token: karanToken });
  assert.equal(asOtherStudent.status, 403, 'even another student cannot see the list');
});

test('a student can cancel their own registration, and only once', async () => {
  const seminar = await findEvent('AI & ML', studentToken);
  const mine = await request('GET', '/api/registrations/my', { token: studentToken });
  const registration = mine.body.registrations.find((r) => r.event.id === seminar.id);
  assert.ok(registration, 'the seeded registration should be there');

  const cancelled = await request('DELETE', `/api/registrations/${registration.id}`, { token: studentToken });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.registration.status, 'cancelled');
  assert.ok(cancelled.body.registration.cancelled_at);

  const again = await request('DELETE', `/api/registrations/${registration.id}`, { token: studentToken });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_CANCELLED');

  const myCancelled = await request('GET', '/api/registrations/my?status=cancelled', { token: studentToken });
  assert.ok(myCancelled.body.registrations.some((r) => r.id === registration.id));
});

test('a cancelled student can register for the same event again', async () => {
  const seminar = await findEvent('AI & ML', studentToken);
  const res = await request('POST', `/api/events/${seminar.id}/register`, { token: studentToken });

  assert.equal(res.status, 201);
  assert.equal(res.body.registration.status, 'confirmed');
  assert.equal(res.body.registration.cancelled_at, null);
});

test('a student cannot cancel somebody else registration', async () => {
  const fest = await findEvent('Cultural Fest', organizerToken);
  const list = await request('GET', `/api/events/${fest.id}/registrations`, { token: organizerToken });
  const karanRegistration = list.body.registrations.find((r) => r.student.email === DEMO.karan.email);
  assert.ok(karanRegistration);

  const res = await request('DELETE', `/api/registrations/${karanRegistration.id}`, { token: studentToken });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('an organizer can remove a student from their own event', async () => {
  const fest = await findEvent('Cultural Fest', organizerToken);
  const list = await request('GET', `/api/events/${fest.id}/registrations`, { token: organizerToken });
  const karanRegistration = list.body.registrations.find((r) => r.student.email === DEMO.karan.email);

  const res = await request('DELETE', `/api/registrations/${karanRegistration.id}`, { token: organizerToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.registration.status, 'cancelled');
});

test('cancelling a registration that does not exist returns 404, a bad id returns 400', async () => {
  const missing = await request('DELETE', '/api/registrations/999999', { token: studentToken });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'REGISTRATION_NOT_FOUND');

  const bad = await request('DELETE', '/api/registrations/abc', { token: studentToken });
  assert.equal(bad.status, 400);
});

test('the organizer dashboard reports totals, seats left and status per event', async () => {
  const res = await request('GET', '/api/organizer/dashboard', { token: organizerToken });

  assert.equal(res.status, 200);
  assert.equal(res.body.scope, 'my_events');
  assert.ok(res.body.summary.events >= 7);
  assert.ok(res.body.summary.total_registrations >= 8);
  assert.ok(res.body.summary.available_seats >= 0);

  const robotics = res.body.events.find((e) => e.title === 'Robotics Workshop');
  assert.equal(robotics.registered_count, 3);
  assert.equal(robotics.available_seats, 0);
  assert.equal(robotics.fill_rate, 100);

  const past = res.body.events.find((e) => e.title === 'Sports Meet - Track & Field');
  assert.equal(past.timing, 'past');

  const asStudent = await request('GET', '/api/organizer/dashboard', { token: studentToken });
  assert.equal(asStudent.status, 403);
});
