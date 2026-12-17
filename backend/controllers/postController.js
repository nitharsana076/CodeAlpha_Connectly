const { pool } = require('../db');
const { parsePositiveInt } = require('../middleware/authMiddleware');

const POST_WITH_AUTHOR_QUERY = `
  SELECT
    p.post_id,
    p.user_id,
    p.content,
    p.image_url,
    p.created_at,
    u.username,
    u.profile_image
  FROM posts p
  INNER JOIN users u ON p.user_id = u.user_id
`;

/**
 * Creates a new post.
 * POST /api/posts
 */
async function createPost(req, res, next) {
  try {
    const { user_id, content, image_url } = req.body || {};
    const authUserId = req.authUser && req.authUser.user_id;

    // 1. Validate required fields and ownership
    if (user_id !== undefined && user_id !== null) {
      const requestedUserId = parsePositiveInt(user_id);
      if (!requestedUserId) {
        return res.status(400).json({
          error: 'A valid positive integer user_id is required.',
        });
      }
      if (requestedUserId !== authUserId) {
        return res.status(403).json({
          error: 'You are not authorized to create posts for another user.',
        });
      }
    }

    const userId = authUserId;
    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required. Please log in.',
      });
    }

    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        error: 'Post content is required.',
      });
    }

    const cleanContent = content.trim();
    if (cleanContent.length > 5000) {
      return res.status(400).json({
        error: 'Post content must be 5000 characters or fewer.',
      });
    }

    // 2. Validate optional image_url
    let cleanImageUrl = null;
    if (image_url !== undefined && image_url !== null) {
      if (typeof image_url !== 'string') {
        return res.status(400).json({
          error: 'image_url must be a string.',
        });
      }

      const trimmedUrl = image_url.trim();
      if (trimmedUrl.length > 500) {
        return res.status(400).json({
          error: 'image_url must be 500 characters or fewer.',
        });
      }

      if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
        return res.status(400).json({
          error: 'image_url must start with http:// or https://.',
        });
      }

      cleanImageUrl = trimmedUrl || null;
    }

    // 3. Verify that the user exists
    const [userRows] = await pool.query(
      'SELECT user_id FROM users WHERE user_id = ? LIMIT 1',
      [userId]
    );

    if (userRows.length === 0) {
      return res.status(404).json({
        error: 'User not found.',
      });
    }

    // 4. Insert the post
    const [result] = await pool.query(
      'INSERT INTO posts (user_id, content, image_url) VALUES (?, ?, ?)',
      [userId, cleanContent, cleanImageUrl]
    );

    // 5. Fetch the saved post with author details
    const [postRows] = await pool.query(
      `${POST_WITH_AUTHOR_QUERY} WHERE p.post_id = ? LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({
      message: 'Post created successfully.',
      post: postRows[0],
    });
  } catch (err) {
    console.error('Error creating post:', err);
    const serverError = new Error('Server error while creating post.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

/**
 * Fetches all posts ordered newest first, with like/comment counts and viewer like status.
 * GET /api/posts?viewer_id=...
 */
async function getAllPosts(req, res, next) {
  try {
    const viewerId =
      (req.authUser && req.authUser.user_id) ||
      parsePositiveInt(req.query.viewer_id);
    const params = [];
    let isLikedSelect = '0 AS is_liked';

    if (viewerId) {
      isLikedSelect =
        'EXISTS(SELECT 1 FROM likes l2 WHERE l2.post_id = p.post_id AND l2.user_id = ?) AS is_liked';
      params.push(viewerId);
    }

    const [rows] = await pool.query(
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
      ORDER BY p.created_at DESC, p.post_id DESC`,
      params
    );

    const posts = rows.map((row) => ({
      ...row,
      like_count: Number(row.like_count) || 0,
      comment_count: Number(row.comment_count) || 0,
      is_liked: Boolean(row.is_liked),
    }));

    return res.status(200).json({
      posts,
    });
  } catch (err) {
    console.error('Error fetching posts:', err);
    const serverError = new Error('Server error while fetching posts.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

module.exports = {
  createPost,
  getAllPosts,
};
