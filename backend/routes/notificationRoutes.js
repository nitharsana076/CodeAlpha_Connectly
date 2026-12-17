const express = require('express');
const {
  getNotifications,
  markNotificationsAsRead,
} = require('../controllers/notificationController');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

// PUT /api/notifications/read
router.put('/read', requireAuth, markNotificationsAsRead);

// PATCH /api/notifications/read
router.patch('/read', requireAuth, markNotificationsAsRead);

// GET /api/notifications?user_id=...
router.get('/', requireAuth, getNotifications);

// GET /api/notifications/:userId
router.get('/:userId', requireAuth, getNotifications);

module.exports = router;
