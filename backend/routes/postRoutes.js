const express = require('express');
const { createPost, getAllPosts } = require('../controllers/postController');
const { requireAuth, optionalAuth } = require('../middleware/authMiddleware');

const router = express.Router();

// POST /api/posts
router.post('/', requireAuth, createPost);

// GET /api/posts
router.get('/', optionalAuth, getAllPosts);

module.exports = router;
