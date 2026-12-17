const express = require('express');
const {
  searchUsers,
  getUserProfile,
  updateUserProfile,
} = require('../controllers/userController');
const { requireAuth, optionalAuth } = require('../middleware/authMiddleware');

const router = express.Router();

// GET /api/users?q=...
router.get('/', optionalAuth, searchUsers);

// GET /api/users/:id
router.get('/:id', optionalAuth, getUserProfile);

// PUT /api/users/:id
router.put('/:id', requireAuth, updateUserProfile);

module.exports = router;
