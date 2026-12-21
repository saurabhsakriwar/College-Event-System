const db = require('../db');
const Event = require('../models/event.model');
const Registration = require('../models/registration.model');
const V = require('../utils/validate');
const { ApiError } = require('../utils/errors');

/**
 * POST /api/events/:id/register (student only)
 *
 * Business rules, in the order a student would hit them:
 *  - the event must exist                       -> 404
 *  - it must not be cancelled                   -> 409 EVENT_CANCELLED
 *  - the registration deadline must not be over -> 409 REGISTRATION_CLOSED
 *  - the student must not already be registered -> 409 ALREADY_REGISTERED
 *  - there must be a free seat                  -> 409 EVENT_FULL
 * The seat check and the insert run inside one transaction. On PostgreSQL the
 * event row is locked for that transaction, so two students cannot both take
 * the last seat; SQLite serialises the writes instead.
 */
async function registerForEvent(req, res) {
  const eventId = V.parseId(req.params.eventId, 'eventId');
  const event = await Event.getById(eventId);
  if (!event) throw ApiError.notFound(`Event ${eventId} was not found.`, 'EVENT_NOT_FOUND');

  if (event.status === 'cancelled') {
    throw ApiError.conflict('This event has been cancelled.', 'EVENT_CANCELLED');
  }

  const now = Date.now();
  if (now > new Date(event.registration_deadline).getTime()) {
    throw ApiError.conflict(
      `Registration closed on ${event.registration_deadline}.`,
      'REGISTRATION_CLOSED'
    );
  }
  if (now >= new Date(event.starts_at).getTime()) {
    throw ApiError.conflict('This event has already started.', 'EVENT_STARTED');
  }

  const registration = await db.tx(async (exec) => {
    await db.lockEventRow(eventId, exec);
    const existing = await Registration.findByEventAndStudent(eventId, req.user.id, exec);
    if (existing && existing.status === 'confirmed') {
      throw ApiError.conflict('You are already registered for this event.', 'ALREADY_REGISTERED');
    }
    const confirmed = await Registration.countConfirmed(eventId, exec);
    if (confirmed >= event.capacity) {
      throw ApiError.conflict('This event is full.', 'EVENT_FULL');
    }
    return existing
      ? Registration.reactivate(existing.id, exec)
      : Registration.create(eventId, req.user.id, exec);
  });

  const updated = await Event.getById(eventId);
  res.status(201).json({
    message: 'Registered successfully.',
    registration: Registration.toApi(registration),
    event: {
      id: updated.id,
      title: updated.title,
      capacity: updated.capacity,
      registered_count: updated.registered_count,
      available_seats: updated.available_seats,
      starts_at: updated.starts_at,
    },
  });
}

/** GET /api/registrations/my?status=confirmed|cancelled (student: own rows only) */
async function listMyRegistrations(req, res) {
  const status = V.optionalEnum(req.query.status, 'status', ['confirmed', 'cancelled']);
  const registrations = await Registration.listByStudent(req.user.id, { status });
  res.json({ count: registrations.length, registrations });
}

/** GET /api/events/:id/registrations?search=&status= (owner organizer, admin) */
async function listEventRegistrations(req, res) {
  const eventId = V.parseId(req.params.eventId, 'eventId');
  const event = await Event.getById(eventId);
  if (!event) throw ApiError.notFound(`Event ${eventId} was not found.`, 'EVENT_NOT_FOUND');

  if (req.user.role !== 'admin' && event.organizer.id !== req.user.id) {
    throw ApiError.forbidden('You can only see the registrations of your own events.');
  }

  const search = V.optionalString(req.query.search, 'search', { max: 100 });
  const status = V.optionalEnum(req.query.status, 'status', ['confirmed', 'cancelled']);
  const registrations = await Registration.listByEvent(eventId, { search, status });

  res.json({
    event: {
      id: event.id,
      title: event.title,
      capacity: event.capacity,
      registered_count: event.registered_count,
      available_seats: event.available_seats,
      status: event.status,
      starts_at: event.starts_at,
      registration_deadline: event.registration_deadline,
    },
    count: registrations.length,
    registrations,
  });
}

/**
 * DELETE /api/registrations/:id
 * A student can cancel their own registration before the event starts.
 * The event's organizer and an admin can cancel anyone's registration.
 */
async function cancelRegistration(req, res) {
  const registrationId = V.parseId(req.params.registrationId, 'registrationId');
  const registration = await Registration.findById(registrationId);
  if (!registration) {
    throw ApiError.notFound(`Registration ${registrationId} was not found.`, 'REGISTRATION_NOT_FOUND');
  }

  const isOwnRegistration = registration.student_id === req.user.id;
  const isEventOrganizer = registration.event_organizer_id === req.user.id;
  const isAdmin = req.user.role === 'admin';
  if (!isOwnRegistration && !isEventOrganizer && !isAdmin) {
    throw ApiError.forbidden('You can only cancel your own registrations.');
  }

  if (registration.status === 'cancelled') {
    throw ApiError.conflict('This registration is already cancelled.', 'ALREADY_CANCELLED');
  }

  const eventStarted = Date.now() >= new Date(registration.event_starts_at).getTime();
  if (eventStarted && !isAdmin && !isEventOrganizer) {
    throw ApiError.conflict(
      'The event has already started, so this registration can no longer be cancelled.',
      'CANCELLATION_CLOSED'
    );
  }

  const cancelled = await Registration.cancel(registrationId);
  res.json({
    message: 'Registration cancelled.',
    registration: Registration.toApi(cancelled),
  });
}

module.exports = { registerForEvent, listMyRegistrations, listEventRegistrations, cancelRegistration };
