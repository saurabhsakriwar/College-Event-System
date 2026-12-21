const router = require('express').Router();
const users = require('../controllers/users.controller');
const { authenticate, requireRole } = require('../middleware/auth');

router.use(authenticate, requireRole('admin'));

router.get('/', users.list);
router.post('/', users.create);
router.patch('/:userId/role', users.updateRole);

module.exports = router;
