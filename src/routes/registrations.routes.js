const router = require('express').Router();
const registrations = require('../controllers/registrations.controller');
const { authenticate, requireRole } = require('../middleware/auth');

router.use(authenticate);

router.get('/my', requireRole('student'), registrations.listMyRegistrations);
router.delete('/:registrationId', registrations.cancelRegistration);

module.exports = router;
