
const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/authMiddleware');

const {
    addComment,
    getComments
} = require('../controllers/commentsController');

router.post('/:postId/comments', requireAuth, addComment);
router.get('/:postId/comments', getComments);

module.exports = router;
