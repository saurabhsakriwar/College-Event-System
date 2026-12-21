const test = require('node:test');
const assert = require('node:assert/strict');
const {
  startTestServer, stopTestServer, request, login, eventPayload, daysFromNow, DEMO,
} = require('./helpers');

let organizerToken;
let studentToken;
let adminToken;

test.before(async () => {
  await startTestServer();
  organizerToken = await login(DEMO.organizer.email, DEMO.organizer.password);
  studentToken = await login(DEMO.student.email, DEMO.student.password);
  adminToken = await login(DEMO.admin.email, DEMO.admin.password);
});
test.after(stopTestServer);

test('an organizer can create an event', async () => {
  const res = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ title: 'Cloud Computing Bootcamp' }),
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.event.title, 'Cloud Computing Bootcamp');
  assert.equal(res.body.event.organizer.email, DEMO.organizer.email);
  assert.equal(res.body.event.capacity, 40);
  assert.equal(res.body.event.available_seats, 40, 'a new event has every seat free');
  assert.equal(res.body.event.status, 'published');
  assert.ok(res.body.event.id);
});

test('a student cannot create or manage events', async () => {
  const create = await request('POST', '/api/events', { token: studentToken, body: eventPayload() });
  assert.equal(create.status, 403);
  assert.equal(create.body.error.code, 'FORBIDDEN');
});

test('create validates the payload', async () => {
  const noTitle = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ title: '' }),
  });
  assert.equal(noTitle.status, 400);
  assert.equal(noTitle.body.error.field, 'title');

  const zeroCapacity = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ capacity: 0 }),
  });
  assert.equal(zeroCapacity.status, 400);
  assert.equal(zeroCapacity.body.error.field, 'capacity');

  const deadlineAfterStart = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ starts_at: daysFromNow(5), registration_deadline: daysFromNow(8) }),
  });
  assert.equal(deadlineAfterStart.status, 400);
  assert.equal(deadlineAfterStart.body.error.field, 'registration_deadline');

  const pastStart = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ starts_at: daysFromNow(-2), registration_deadline: daysFromNow(-4) }),
  });
  assert.equal(pastStart.status, 400);
  assert.equal(pastStart.body.error.field, 'starts_at');
});

test('GET /api/events lists upcoming events separately from past ones', async () => {
  const upcoming = await request('GET', '/api/events?scope=upcoming&limit=50', { token: studentToken });
  assert.equal(upcoming.status, 200);
  assert.ok(upcoming.body.total >= 5);
  const now = Date.now();
  for (const event of upcoming.body.events) {
    assert.ok(new Date(event.starts_at).getTime() >= now, `${event.title} should be upcoming`);
  }
  assert.ok(upcoming.body.events.some((e) => e.title === 'AI & ML Seminar'));

  const past = await request('GET', '/api/events?scope=past', { token: studentToken });
  assert.equal(past.status, 200);
  assert.ok(past.body.events.some((e) => e.title === 'Sports Meet - Track & Field'));
  for (const event of past.body.events) {
    assert.ok(new Date(event.starts_at).getTime() < now, `${event.title} should be in the past`);
  }
});

test('search matches title, category and venue, and the category filter works', async () => {
  const byTitle = await request('GET', '/api/events?search=Robotics', { token: studentToken });
  assert.equal(byTitle.status, 200);
  assert.ok(byTitle.body.events.some((e) => e.title === 'Robotics Workshop'));

  const byVenue = await request('GET', '/api/events?search=Auditorium', { token: studentToken });
  assert.ok(byVenue.body.events.some((e) => e.title === 'Annual Cultural Fest - Rhythms'));

  const cultural = await request('GET', '/api/events?category=cultural', { token: studentToken });
  assert.ok(cultural.body.events.length >= 2);
  for (const event of cultural.body.events) {
    assert.equal(event.category, 'cultural');
  }
});

test('the date filter returns only events on that calendar day', async () => {
  const seminar = await request('GET', '/api/events?search=AI%20%26%20ML', { token: studentToken });
  const target = seminar.body.events[0];
  const day = target.starts_at.slice(0, 10);

  const res = await request('GET', `/api/events?date=${day}`, { token: studentToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.events.length >= 1);
  for (const event of res.body.events) {
    assert.equal(event.starts_at.slice(0, 10), day);
  }
});

test('listing supports pagination metadata', async () => {
  const res = await request('GET', '/api/events?limit=2&page=1', { token: studentToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.events.length, 2);
  assert.equal(res.body.limit, 2);
  assert.equal(res.body.page, 1);
  assert.ok(res.body.total >= 7);
  assert.ok(res.body.total_pages >= 4);
});

test('GET /api/events/:id returns the event and the caller registration state', async () => {
  const list = await request('GET', '/api/events?search=AI%20%26%20ML', { token: studentToken });
  const eventId = list.body.events[0].id;

  const asStudent = await request('GET', `/api/events/${eventId}`, { token: studentToken });
  assert.equal(asStudent.status, 200);
  assert.equal(asStudent.body.event.id, eventId);
  assert.equal(asStudent.body.my_registration.status, 'confirmed');

  const missing = await request('GET', '/api/events/999999', { token: studentToken });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'EVENT_NOT_FOUND');

  const badId = await request('GET', '/api/events/not-a-number', { token: studentToken });
  assert.equal(badId.status, 400);
  assert.equal(badId.body.error.field, 'eventId');
});

test('only the organizer who owns an event (or an admin) can update it', async () => {
  const created = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ title: 'Update Me', capacity: 30 }),
  });
  const eventId = created.body.event.id;

  const updated = await request('PUT', `/api/events/${eventId}`, {
    token: organizerToken,
    body: { venue: 'New Auditorium', capacity: 45 },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.event.venue, 'New Auditorium');
  assert.equal(updated.body.event.capacity, 45);

  // A second organizer, created by the admin, must not touch this event.
  const email = `organizer2.${Date.now()}@college.edu`;
  const secondOrganizer = await request('POST', '/api/users', {
    token: adminToken,
    body: { name: 'Second Organizer', email, password: 'Organizer@123', role: 'organizer' },
  });
  assert.equal(secondOrganizer.status, 201);
  const secondToken = await login(email, 'Organizer@123');

  const forbidden = await request('PUT', `/api/events/${eventId}`, {
    token: secondToken,
    body: { venue: 'Hijacked Hall' },
  });
  assert.equal(forbidden.status, 403);

  const adminUpdate = await request('PUT', `/api/events/${eventId}`, {
    token: adminToken,
    body: { venue: 'Admin Changed This' },
  });
  assert.equal(adminUpdate.status, 200, 'an admin may manage any event');
});

test('capacity cannot be reduced below the confirmed registrations', async () => {
  const list = await request('GET', '/api/events?search=AI%20%26%20ML', { token: organizerToken });
  const seminar = list.body.events[0];
  assert.equal(seminar.registered_count, 2);

  const res = await request('PUT', `/api/events/${seminar.id}`, {
    token: organizerToken,
    body: { capacity: 1 },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.field, 'capacity');
});

test('cancelling an event blocks new registrations', async () => {
  const created = await request('POST', '/api/events', {
    token: organizerToken,
    body: eventPayload({ title: 'Cancelled Soon' }),
  });
  const eventId = created.body.event.id;

  const cancelled = await request('DELETE', `/api/events/${eventId}`, { token: organizerToken });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.event.status, 'cancelled');

  const again = await request('DELETE', `/api/events/${eventId}`, { token: organizerToken });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_CANCELLED');

  const register = await request('POST', `/api/events/${eventId}/register`, { token: studentToken });
  assert.equal(register.status, 409);
  assert.equal(register.body.error.code, 'EVENT_CANCELLED');
});
