const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/authMiddleware');

const {
    followUser,
    unfollowUser
} = require('../controllers/followController');

router.post('/:userId/follow', requireAuth, followUser);
router.delete('/:userId/follow', requireAuth, unfollowUser);

module.exports = router;