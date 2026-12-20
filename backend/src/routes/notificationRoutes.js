const express = require('express');
const c = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect); // every role has its own notifications

router.get('/', c.listNotifications);
router.post('/read-all', c.markAllRead);
router.patch('/:id/read', c.markRead);

module.exports = router;
