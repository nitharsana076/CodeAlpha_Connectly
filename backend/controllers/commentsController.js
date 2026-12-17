const { pool } = require('../db');
const { createNotification } = require('./notificationController');
const { parsePositiveInt } = require('../middleware/authMiddleware');

// Add a comment to a post
exports.addComment = async (req, res) => {
    try {
        const postId = parsePositiveInt(req.params.postId);
        if (!postId) {
            return res.status(400).json({ message: 'Invalid post ID' });
        }

        const authUserId = req.authUser && req.authUser.user_id;
        if (!authUserId) {
            return res.status(401).json({ message: 'Authentication required. Please log in.' });
        }

        const { user_id, comment_text } = req.body || {};
        if (user_id !== undefined && user_id !== null) {
            const requestedUserId = parsePositiveInt(user_id);
            if (!requestedUserId) {
                return res.status(400).json({ message: 'A valid positive integer user_id is required' });
            }
            if (requestedUserId !== authUserId) {
                return res.status(403).json({ message: 'You are not authorized to comment as another user' });
            }
        }

        if (typeof comment_text !== 'string' || !comment_text.trim()) {
            return res.status(400).json({
                message: 'Comment text is required'
            });
        }

        const cleanComment = comment_text.trim();
        if (cleanComment.length > 1000) {
            return res.status(400).json({
                message: 'Comment must be 1000 characters or fewer'
            });
        }

        const [users] = await pool.query(
            'SELECT user_id FROM users WHERE user_id = ?',
            [authUserId]
        );

        if (users.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const [posts] = await pool.query(
            'SELECT post_id, user_id FROM posts WHERE post_id = ?',
            [postId]
        );

        if (posts.length === 0) {
            return res.status(404).json({ message: 'Post not found' });
        }

        const [result] = await pool.query(
            'INSERT INTO comments (post_id, user_id, comment_text) VALUES (?, ?, ?)',
            [postId, authUserId, cleanComment]
        );

        try {
            await createNotification({
                recipientId: posts[0].user_id,
                actorId: authUserId,
                type: 'comment',
                postId,
                commentId: result.insertId,
                message: 'commented on your post'
            });
        } catch (notifErr) {
            console.error('Comment notification error:', notifErr);
        }

        res.status(201).json({
            message: 'Comment added successfully',
            comment_id: result.insertId
        });
    } catch (error) {
        console.error('Add comment error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// Get comments for a post
exports.getComments = async (req, res) => {
    try {
        const postId = parsePositiveInt(req.params.postId);
        if (!postId) {
            return res.status(400).json({ message: 'Invalid post ID' });
        }

        const [comments] = await pool.query(
            `SELECT c.comment_id, c.comment_text, c.user_id,
              u.username, u.profile_image, c.created_at
       FROM comments c
       JOIN users u ON c.user_id = u.user_id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`,
            [postId]
        );

        res.status(200).json(comments);
    } catch (error) {
        console.error('Get comments error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
