const { pool } = require('../db');

const VALID_NOTIFICATION_TYPES = new Set(['like', 'comment', 'follow']);

function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

/**
 * Ensures the notifications table exists if the database was initialized before it was added.
 */
async function ensureNotificationsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      notification_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      recipient_id INT UNSIGNED NOT NULL,
      actor_id INT UNSIGNED NOT NULL,
      type ENUM('like', 'comment', 'follow') NOT NULL,
      post_id INT UNSIGNED NULL,
      comment_id INT UNSIGNED NULL,
      message VARCHAR(255) NOT NULL,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (notification_id),
      KEY idx_notifications_recipient_read (recipient_id, is_read, created_at),
      KEY idx_notifications_actor_id (actor_id),
      KEY idx_notifications_post_id (post_id),
      CONSTRAINT fk_notifications_recipient
        FOREIGN KEY (recipient_id) REFERENCES users(user_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
      CONSTRAINT fk_notifications_actor
        FOREIGN KEY (actor_id) REFERENCES users(user_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
      CONSTRAINT fk_notifications_post
        FOREIGN KEY (post_id) REFERENCES posts(post_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

/**
 * Inserts a new notification unless the actor and recipient are the same user.
 */
async function createNotification({
  recipientId,
  actorId,
  type,
  postId = null,
  commentId = null,
  message,
}) {
  const cleanRecipientId = parsePositiveInt(recipientId);
  const cleanActorId = parsePositiveInt(actorId);

  if (
    !cleanRecipientId ||
    !cleanActorId ||
    cleanRecipientId === cleanActorId ||
    !VALID_NOTIFICATION_TYPES.has(type)
  ) {
    return null;
  }

  const cleanPostId = postId !== null && postId !== undefined ? parsePositiveInt(postId) : null;
  const cleanCommentId =
    commentId !== null && commentId !== undefined ? parsePositiveInt(commentId) : null;
  const cleanMessage =
    typeof message === 'string' && message.trim()
      ? message.trim().slice(0, 255)
      : 'interacted with your account';

  const [result] = await pool.query(
    `INSERT INTO notifications
      (recipient_id, actor_id, type, post_id, comment_id, message)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [cleanRecipientId, cleanActorId, type, cleanPostId, cleanCommentId, cleanMessage]
  );

  return result.insertId;
}

/**
 * Fetches notifications and unread count for a user.
 * GET /api/notifications?user_id=... or GET /api/notifications/:userId
 */
async function getNotifications(req, res, next) {
  try {
    const authUserId = req.authUser && req.authUser.user_id;
    if (!authUserId) {
      return res.status(401).json({
        error: 'Authentication required. Please log in.',
      });
    }

    const rawUserId = req.params.userId !== undefined ? req.params.userId : req.query.user_id;
    if (rawUserId !== undefined && rawUserId !== null && rawUserId !== '') {
      const requestedUserId = parsePositiveInt(rawUserId);
      if (!requestedUserId) {
        return res.status(400).json({
          error: 'A valid positive integer user_id is required.',
        });
      }
      if (requestedUserId !== authUserId) {
        return res.status(403).json({
          error: 'You are not authorized to view another user\'s notifications.',
        });
      }
    }

    const userId = authUserId;

    const [rows] = await pool.query(
      `SELECT
        n.notification_id,
        n.recipient_id,
        n.actor_id,
        n.type,
        n.post_id,
        n.comment_id,
        n.message,
        n.is_read,
        n.created_at,
        u.username AS actor_username,
        u.profile_image AS actor_profile_image,
        p.content AS post_content
      FROM notifications n
      INNER JOIN users u ON n.actor_id = u.user_id
      LEFT JOIN posts p ON n.post_id = p.post_id
      WHERE n.recipient_id = ?
      ORDER BY n.created_at DESC, n.notification_id DESC
      LIMIT 50`,
      [userId]
    );

    const [unreadRows] = await pool.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE recipient_id = ? AND is_read = 0',
      [userId]
    );

    const notifications = rows.map((row) => ({
      ...row,
      is_read: Boolean(row.is_read),
    }));

    return res.status(200).json({
      notifications,
      unread_count: Number(unreadRows[0].unread_count) || 0,
    });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    const serverError = new Error('Server error while fetching notifications.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

/**
 * Marks one or all notifications as read for a user.
 * PUT /api/notifications/read
 */
async function markNotificationsAsRead(req, res, next) {
  try {
    const authUserId = req.authUser && req.authUser.user_id;
    if (!authUserId) {
      return res.status(401).json({
        error: 'Authentication required. Please log in.',
      });
    }

    const { user_id, notification_id } = req.body || {};
    if (user_id !== undefined && user_id !== null) {
      const requestedUserId = parsePositiveInt(user_id);
      if (!requestedUserId) {
        return res.status(400).json({
          error: 'A valid positive integer user_id is required.',
        });
      }
      if (requestedUserId !== authUserId) {
        return res.status(403).json({
          error: 'You are not authorized to update another user\'s notifications.',
        });
      }
    }

    const userId = authUserId;

    let result;
    if (notification_id !== undefined && notification_id !== null) {
      const notificationId = parsePositiveInt(notification_id);
      if (!notificationId) {
        return res.status(400).json({
          error: 'notification_id must be a positive integer.',
        });
      }

      [result] = await pool.query(
        'UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND notification_id = ? AND is_read = 0',
        [userId, notificationId]
      );
    } else {
      [result] = await pool.query(
        'UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0',
        [userId]
      );
    }

    const [unreadRows] = await pool.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE recipient_id = ? AND is_read = 0',
      [userId]
    );

    return res.status(200).json({
      message: 'Notifications marked as read.',
      updated_count: result.affectedRows || 0,
      unread_count: Number(unreadRows[0].unread_count) || 0,
    });
  } catch (err) {
    console.error('Error marking notifications as read:', err);
    const serverError = new Error('Server error while updating notifications.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

module.exports = {
  ensureNotificationsTable,
  createNotification,
  getNotifications,
  markNotificationsAsRead,
};
