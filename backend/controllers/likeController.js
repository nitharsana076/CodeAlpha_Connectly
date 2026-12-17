const { pool } = require('../db');
const { createNotification } = require('./notificationController');
const { parsePositiveInt } = require('../middleware/authMiddleware');

function resolveAuthorizedUserId(req, res) {
    const authUserId = req.authUser && req.authUser.user_id;
    if (!authUserId) {
        res.status(401).json({ message: 'Authentication required. Please log in.' });
        return null;
    }

    const { user_id } = req.body || {};
    if (user_id !== undefined && user_id !== null) {
        const requestedUserId = parsePositiveInt(user_id);
        if (!requestedUserId) {
            res.status(400).json({ message: 'A valid positive integer user_id is required' });
            return null;
        }
        if (requestedUserId !== authUserId) {
            res.status(403).json({ message: 'You are not authorized to act on behalf of another user' });
            return null;
        }
    }

    return authUserId;
}

// Like a post
exports.likePost = async (req, res) => {
    try {
        const postId = parsePositiveInt(req.params.postId);
        if (!postId) {
            return res.status(400).json({ message: 'Invalid post ID' });
        }

        const userId = resolveAuthorizedUserId(req, res);
        if (!userId) return;

        const [posts] = await pool.query(
            'SELECT post_id, user_id FROM posts WHERE post_id = ?',
            [postId]
        );

        if (posts.length === 0) {
            return res.status(404).json({
                message: 'Post not found'
            });
        }

        const [users] = await pool.query(
            'SELECT user_id FROM users WHERE user_id = ?',
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        await pool.query(
            'INSERT INTO likes (post_id, user_id) VALUES (?, ?)',
            [postId, userId]
        );

        try {
            await createNotification({
                recipientId: posts[0].user_id,
                actorId: userId,
                type: 'like',
                postId,
                message: 'liked your post'
            });
        } catch (notifErr) {
            console.error('Like notification error:', notifErr);
        }

        res.status(201).json({
            message: 'Post liked successfully'
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'You already liked this post'
            });
        }

        console.error('Like post error:', error);
        res.status(500).json({
            message: 'Server error'
        });
    }
};

// Unlike a post
exports.unlikePost = async (req, res) => {
    try {
        const postId = parsePositiveInt(req.params.postId);
        if (!postId) {
            return res.status(400).json({ message: 'Invalid post ID' });
        }

        const userId = resolveAuthorizedUserId(req, res);
        if (!userId) return;

        const [result] = await pool.query(
            'DELETE FROM likes WHERE post_id = ? AND user_id = ?',
            [postId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Like not found'
            });
        }

        res.status(200).json({
            message: 'Post unliked successfully'
        });

    } catch (error) {
        console.error('Unlike post error:', error);
        res.status(500).json({
            message: 'Server error'
        });
    }
};
