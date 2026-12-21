const Event = require('../models/event.model');

/**
 * GET /api/organizer/dashboard
 * One call for the organizer dashboard: every event with total registrations,
 * seats left and status, plus the totals for the whole set.
 * Admin sees every event, an organizer only their own.
 */
async function dashboard(req, res) {
  const organizerId = req.user.role === 'admin' ? null : req.user.id;
  const data = await Event.dashboard({ organizerId });
  res.json({ scope: organizerId ? 'my_events' : 'all_events', ...data });
}

module.exports = { dashboard };
