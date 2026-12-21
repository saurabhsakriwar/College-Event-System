const router = require('express').Router();

router.use('/auth', require('./auth.routes'));
router.use('/events', require('./events.routes'));
router.use('/registrations', require('./registrations.routes'));
router.use('/organizer', require('./organizer.routes'));
router.use('/users', require('./users.routes'));

module.exports = router;
