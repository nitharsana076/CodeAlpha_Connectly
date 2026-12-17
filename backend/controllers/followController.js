const { pool } = require('../db');
const { createNotification } = require('./notificationController');
const { parsePositiveInt } = require('../middleware/authMiddleware');

function resolveAuthorizedFollowerId(req, res) {
    const authUserId = req.authUser && req.authUser.user_id;
    if (!authUserId) {
        res.status(401).json({ message: 'Authentication required. Please log in.' });
        return null;
    }

    const { follower_id } = req.body || {};
    if (follower_id !== undefined && follower_id !== null) {
        const requestedFollowerId = parsePositiveInt(follower_id);
        if (!requestedFollowerId) {
            res.status(400).json({ message: 'A valid positive integer follower_id is required' });
            return null;
        }
        if (requestedFollowerId !== authUserId) {
            res.status(403).json({ message: 'You are not authorized to follow/unfollow as another user' });
            return null;
        }
    }

    return authUserId;
}

// Follow a user
exports.followUser = async (req, res) => {
    try {
        const targetUserId = parsePositiveInt(req.params.userId);
        if (!targetUserId) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }

        const followerId = resolveAuthorizedFollowerId(req, res);
        if (!followerId) return;

        if (targetUserId === followerId) {
            return res.status(400).json({
                message: 'You cannot follow yourself'
            });
        }

        const [users] = await pool.query(
            'SELECT user_id FROM users WHERE user_id IN (?, ?)',
            [targetUserId, followerId]
        );

        if (users.length !== 2) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        await pool.query(
            'INSERT INTO followers (follower_id, following_id) VALUES (?, ?)',
            [followerId, targetUserId]
        );

        try {
            await createNotification({
                recipientId: targetUserId,
                actorId: followerId,
                type: 'follow',
                message: 'started following you'
            });
        } catch (notifErr) {
            console.error('Follow notification error:', notifErr);
        }

        res.status(201).json({
            message: 'User followed successfully'
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'Already following this user'
            });
        }

        console.error('Follow error:', error);
        res.status(500).json({
            message: 'Server error'
        });
    }
};

// Unfollow a user
exports.unfollowUser = async (req, res) => {
    try {
        const targetUserId = parsePositiveInt(req.params.userId);
        if (!targetUserId) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }

        const followerId = resolveAuthorizedFollowerId(req, res);
        if (!followerId) return;

        const [result] = await pool.query(
            'DELETE FROM followers WHERE follower_id = ? AND following_id = ?',
            [followerId, targetUserId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Follow relationship not found'
            });
        }

        res.status(200).json({
            message: 'User unfollowed successfully'
        });

    } catch (error) {
        console.error('Unfollow error:', error);
        res.status(500).json({
            message: 'Server error'
        });
    }
};
