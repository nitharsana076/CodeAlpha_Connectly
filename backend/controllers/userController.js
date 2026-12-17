const { pool } = require('../db');

const SAFE_USER_COLUMNS =
  'user_id, username, email, bio, profile_image, created_at';

/**
 * Parses and validates a positive integer user ID from route params.
 */
function parseUserId(idParam) {
  if (typeof idParam !== 'string' || !/^\d+$/.test(idParam.trim())) {
    return null;
  }

  const userId = Number(idParam.trim());
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return null;
  }

  return userId;
}

/**
 * Searches users by username or email, or lists recent users when no query is given.
 * GET /api/users?q=...&viewer_id=...
 */
async function searchUsers(req, res, next) {
  try {
    const rawQuery =
      typeof req.query.q === 'string'
        ? req.query.q
        : typeof req.query.search === 'string'
          ? req.query.search
          : '';
    const searchTerm = rawQuery.trim();
    const authUserId = req.authUser ? req.authUser.user_id : null;
    const viewerId =
      authUserId ||
      (typeof req.query.viewer_id === 'string'
        ? parseUserId(req.query.viewer_id)
        : null);

    const params = [];
    let isFollowingSelect = '0 AS is_following';
    if (viewerId) {
      isFollowingSelect =
        'EXISTS(SELECT 1 FROM followers f WHERE f.follower_id = ? AND f.following_id = u.user_id) AS is_following';
      params.push(viewerId);
    }

    let whereClause = '';
    if (searchTerm) {
      const likeTerm = `%${searchTerm}%`;
      whereClause = 'WHERE u.username LIKE ? OR u.email LIKE ?';
      params.push(likeTerm, likeTerm);
    }

    const [rows] = await pool.query(
      `SELECT
        u.user_id,
        u.username,
        u.bio,
        u.profile_image,
        u.created_at,
        (SELECT COUNT(*) FROM followers f1 WHERE f1.following_id = u.user_id) AS follower_count,
        (SELECT COUNT(*) FROM followers f2 WHERE f2.follower_id = u.user_id) AS following_count,
        ${isFollowingSelect}
      FROM users u
      ${whereClause}
      ORDER BY u.username ASC
      LIMIT 25`,
      params
    );

    const users = rows.map((row) => ({
      ...row,
      follower_count: Number(row.follower_count) || 0,
      following_count: Number(row.following_count) || 0,
      is_following: Boolean(row.is_following),
    }));

    return res.status(200).json({ users });
  } catch (err) {
    console.error('Error searching users:', err);
    const serverError = new Error('Server error while searching users.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

/**
 * Fetches a user's profile by ID, including follower/following counts and posts.
 * GET /api/users/:id
 */
async function getUserProfile(req, res, next) {
  try {
    const userId = parseUserId(req.params.id);

    if (!userId) {
      return res.status(400).json({
        error: 'Invalid user ID. It must be a positive integer.',
      });
    }

    const [rows] = await pool.query(
      `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE user_id = ? LIMIT 1`,
      [userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        error: 'User not found.',
      });
    }

    const [countRows] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM followers WHERE following_id = ?) AS follower_count,
        (SELECT COUNT(*) FROM followers WHERE follower_id = ?) AS following_count`,
      [userId, userId]
    );

    const authUserId = req.authUser ? req.authUser.user_id : null;
    const viewerId =
      authUserId ||
      (typeof req.query.viewer_id === 'string'
        ? parseUserId(req.query.viewer_id)
        : null);

    let isFollowing = false;
    if (viewerId && viewerId !== userId) {
      const [followRows] = await pool.query(
        'SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ? LIMIT 1',
        [viewerId, userId]
      );
      isFollowing = followRows.length > 0;
    }

    const postParams = [];
    let isLikedSelect = '0 AS is_liked';
    if (viewerId) {
      isLikedSelect =
        'EXISTS(SELECT 1 FROM likes l2 WHERE l2.post_id = p.post_id AND l2.user_id = ?) AS is_liked';
      postParams.push(viewerId);
    }
    postParams.push(userId);

    const [postRows] = await pool.query(
      `SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.image_url,
        p.created_at,
        u.username,
        u.profile_image,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.post_id) AS like_count,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.post_id) AS comment_count,
        ${isLikedSelect}
      FROM posts p
      INNER JOIN users u ON p.user_id = u.user_id
      WHERE p.user_id = ?
      ORDER BY p.created_at DESC, p.post_id DESC`,
      postParams
    );

    const posts = postRows.map((row) => ({
      ...row,
      like_count: Number(row.like_count) || 0,
      comment_count: Number(row.comment_count) || 0,
      is_liked: Boolean(row.is_liked),
    }));

    const isOwnProfile = Boolean(authUserId && authUserId === userId);
    const { email: ownEmail, ...publicUserFields } = rows[0];

    return res.status(200).json({
      user: {
        ...publicUserFields,
        ...(isOwnProfile ? { email: ownEmail } : {}),
        follower_count: Number(countRows[0].follower_count) || 0,
        following_count: Number(countRows[0].following_count) || 0,
        is_following: isFollowing,
      },
      posts,
    });
  } catch (err) {
    console.error('Error fetching user profile:', err);
    const serverError = new Error('Server error while fetching user profile.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

/**
 * Updates a user's username and/or bio by ID.
 * PUT /api/users/:id
 */
async function updateUserProfile(req, res, next) {
  try {
    const userId = parseUserId(req.params.id);

    if (!userId) {
      return res.status(400).json({
        error: 'Invalid user ID. It must be a positive integer.',
      });
    }

    if (!req.authUser || req.authUser.user_id !== userId) {
      return res.status(403).json({
        error: 'You are not authorized to edit another user\'s profile.',
      });
    }

    const { username, bio } = req.body || {};

    if (username === undefined && bio === undefined) {
      return res.status(400).json({
        error: 'Please provide username or bio to update.',
      });
    }

    let cleanUsername;
    if (username !== undefined) {
      if (typeof username !== 'string' || !username.trim()) {
        return res.status(400).json({
          error: 'Username must be a non-empty string.',
        });
      }

      cleanUsername = username.trim();
      if (cleanUsername.length < 3 || cleanUsername.length > 50) {
        return res.status(400).json({
          error: 'Username must be between 3 and 50 characters.',
        });
      }
    }

    let cleanBio;
    if (bio !== undefined) {
      if (bio === null) {
        cleanBio = null;
      } else if (typeof bio !== 'string') {
        return res.status(400).json({
          error: 'Bio must be a string or null.',
        });
      } else {
        cleanBio = bio.trim();
        if (cleanBio.length > 500) {
          return res.status(400).json({
            error: 'Bio must be 500 characters or fewer.',
          });
        }
      }
    }

    // Check that the user exists first
    const [existingUserRows] = await pool.query(
      'SELECT user_id, username, bio FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );

    if (existingUserRows.length === 0) {
      return res.status(404).json({
        error: 'User not found.',
      });
    }

    const currentUser = existingUserRows[0];

    // Check whether the new username is already used by another user
    if (cleanUsername !== undefined) {
      const [duplicateUsers] = await pool.query(
        'SELECT user_id FROM users WHERE username = ? AND user_id <> ? LIMIT 1',
        [cleanUsername, userId]
      );

      if (duplicateUsers.length > 0) {
        return res.status(409).json({
          error: 'Username is already taken by another user.',
        });
      }
    }

    const nextUsername =
      cleanUsername !== undefined ? cleanUsername : currentUser.username;
    const nextBio = cleanBio !== undefined ? cleanBio : currentUser.bio;

    await pool.query(
      'UPDATE users SET username = ?, bio = ? WHERE user_id = ?',
      [nextUsername, nextBio, userId]
    );

    const [updatedRows] = await pool.query(
      `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE user_id = ? LIMIT 1`,
      [userId]
    );

    return res.status(200).json({
      message: 'User profile updated successfully.',
      user: updatedRows[0],
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Username is already taken by another user.',
      });
    }

    console.error('Error updating user profile:', err);
    const serverError = new Error('Server error while updating user profile.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

module.exports = {
  searchUsers,
  getUserProfile,
  updateUserProfile,
};
