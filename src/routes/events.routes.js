const router = require('express').Router();
const events = require('../controllers/events.controller');
const registrations = require('../controllers/registrations.controller');
const { authenticate, requireRole } = require('../middleware/auth');

// Every event endpoint needs a valid JWT.
router.use(authenticate);

router.get('/', events.list);
router.post('/', requireRole('organizer', 'admin'), events.create);
router.get('/:eventId', events.getOne);
router.put('/:eventId', requireRole('organizer', 'admin'), events.update);
router.delete('/:eventId', requireRole('organizer', 'admin'), events.cancel);

// Registration of students on one event.
router.post('/:eventId/register', requireRole('student'), registrations.registerForEvent);
router.get('/:eventId/registrations', requireRole('organizer', 'admin'), registrations.listEventRegistrations);

module.exports = router;
