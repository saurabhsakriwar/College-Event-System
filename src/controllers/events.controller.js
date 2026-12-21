const Event = require('../models/event.model');
const Registration = require('../models/registration.model');
const V = require('../utils/validate');
const { ApiError } = require('../utils/errors');

const CATEGORIES = ['technical', 'cultural', 'sports', 'workshop', 'seminar', 'general'];

/**
 * Loads the event and checks that the caller may manage it.
 * Admin: any event. Organizer: only events they created.
 */
async function loadManageableEvent(req, rawEventId) {
  const eventId = V.parseId(rawEventId, 'eventId');
  const event = await Event.findRaw(eventId);
  if (!event) {
    throw ApiError.notFound(`Event ${eventId} was not found.`, 'EVENT_NOT_FOUND');
  }
  if (req.user.role !== 'admin' && event.organizer_id !== req.user.id) {
    throw ApiError.forbidden('You can only manage events that you created.');
  }
  return event;
}

/** Validates the fields of a create request and returns them ready for SQL. */
function readEventPayload(body) {
  const title = V.requireString(body.title, 'title', { min: 3, max: 120 });
  const description = V.optionalString(body.description, 'description', { max: 2000 }) || '';
  const venue = V.requireString(body.venue, 'venue', { min: 2, max: 120 });
  const category = V.requireEnum(body.category, 'category', CATEGORIES, { fallback: 'general' });
  const startsAt = V.requireDate(body.starts_at, 'starts_at');
  const deadline = V.requireDate(body.registration_deadline, 'registration_deadline');
  const capacity = V.requireInt(body.capacity, 'capacity', { min: 1, max: 100000 });

  if (new Date(deadline) > new Date(startsAt)) {
    throw ApiError.badRequest('registration_deadline must be on or before starts_at.', 'registration_deadline');
  }
  if (new Date(startsAt) <= new Date()) {
    throw ApiError.badRequest('starts_at must be in the future.', 'starts_at');
  }

  return {
    title,
    description,
    venue,
    category,
    starts_at: startsAt,
    registration_deadline: deadline,
    capacity,
  };
}

/** POST /api/events (organizer, admin) */
async function create(req, res) {
  const payload = readEventPayload(req.body || {});
  const event = await Event.create({ ...payload, organizer_id: req.user.id });
  res.status(201).json({ message: 'Event created.', event });
}

/** GET /api/events?scope=upcoming|past|all&search=&category=&date=&status=&mine=&page=&limit= */
async function list(req, res) {
  const query = req.query || {};
  const scope = V.optionalEnum(query.scope, 'scope', ['upcoming', 'past', 'all'], { fallback: 'all' });
  const status = V.optionalEnum(query.status, 'status', ['published', 'cancelled', 'all'], { fallback: 'all' });
  const search = V.optionalString(query.search, 'search', { max: 100 });
  const category = V.optionalString(query.category, 'category', { max: 40 });
  const date = query.date ? V.requireDate(query.date, 'date').slice(0, 10) : null;
  const page = V.optionalInt(query.page, 'page', { min: 1, max: 100000 }) || 1;
  const limit = V.optionalInt(query.limit, 'limit', { min: 1, max: 100 }) || 10;
  const mine = String(query.mine || '').toLowerCase() === 'true';

  const result = await Event.list({
    scope,
    status,
    search,
    category,
    date,
    organizerId: mine ? req.user.id : null,
    page,
    limit,
  });

  res.json({
    filters: { scope, status, search, category, date, mine },
    count: result.events.length,
    total: result.total,
    page: result.page,
    limit: result.limit,
    total_pages: result.total_pages,
    events: result.events,
  });
}

/** GET /api/events/:id - also tells a student whether they are registered. */
async function getOne(req, res) {
  const eventId = V.parseId(req.params.eventId, 'eventId');
  const event = await Event.getById(eventId);
  if (!event) {
    throw ApiError.notFound(`Event ${eventId} was not found.`, 'EVENT_NOT_FOUND');
  }

  let myRegistration = null;
  if (req.user.role === 'student') {
    const registration = await Registration.findByEventAndStudent(eventId, req.user.id);
    if (registration) {
      myRegistration = {
        id: registration.id,
        status: registration.status,
        registered_at: registration.created_at,
      };
    }
  }

  res.json({ event, my_registration: myRegistration });
}

/** PUT /api/events/:id (owner organizer, admin) - partial update. */
async function update(req, res) {
  const existing = await loadManageableEvent(req, req.params.eventId);
  const body = req.body || {};
  const changes = {};

  if (body.title !== undefined) changes.title = V.requireString(body.title, 'title', { min: 3, max: 120 });
  if (body.description !== undefined) changes.description = V.optionalString(body.description, 'description', { max: 2000 }) || '';
  if (body.venue !== undefined) changes.venue = V.requireString(body.venue, 'venue', { min: 2, max: 120 });
  if (body.category !== undefined) changes.category = V.requireEnum(body.category, 'category', CATEGORIES);
  if (body.starts_at !== undefined) changes.starts_at = V.requireDate(body.starts_at, 'starts_at');
  if (body.registration_deadline !== undefined) {
    changes.registration_deadline = V.requireDate(body.registration_deadline, 'registration_deadline');
  }
  if (body.capacity !== undefined) changes.capacity = V.requireInt(body.capacity, 'capacity', { min: 1, max: 100000 });

  if (Object.keys(changes).length === 0) {
    throw ApiError.badRequest('Send at least one field to update (title, description, venue, category, starts_at, registration_deadline, capacity).');
  }

  const startsAt = changes.starts_at || existing.starts_at;
  const deadline = changes.registration_deadline || existing.registration_deadline;
  if (new Date(deadline) > new Date(startsAt)) {
    throw ApiError.badRequest('registration_deadline must be on or before starts_at.', 'registration_deadline');
  }
  if (changes.starts_at && new Date(changes.starts_at) <= new Date()) {
    throw ApiError.badRequest('starts_at must be in the future.', 'starts_at');
  }
  if (changes.capacity !== undefined) {
    const confirmed = await Registration.countConfirmed(existing.id);
    if (changes.capacity < confirmed) {
      throw ApiError.badRequest(
        `capacity cannot be lower than the ${confirmed} confirmed registration(s) already on this event.`,
        'capacity'
      );
    }
  }

  const event = await Event.update(existing.id, changes);
  res.json({ message: 'Event updated.', event });
}

/** DELETE /api/events/:id - cancels the event (soft delete, keeps the history). */
async function cancel(req, res) {
  const existing = await loadManageableEvent(req, req.params.eventId);
  if (existing.status === 'cancelled') {
    throw ApiError.conflict('This event is already cancelled.', 'ALREADY_CANCELLED');
  }
  const event = await Event.cancel(existing.id);
  res.json({
    message: 'Event cancelled. No new registrations are accepted.',
    event,
  });
}

module.exports = { create, list, getOne, update, cancel, CATEGORIES };
