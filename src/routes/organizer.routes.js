const router = require('express').Router();
const organizer = require('../controllers/organizer.controller');
const { authenticate, requireRole } = require('../middleware/auth');

router.use(authenticate, requireRole('organizer', 'admin'));

router.get('/dashboard', organizer.dashboard);

module.exports = router;
