const bcrypt = require('bcrypt');
const { pool } = require('../db');
const { signAuthToken } = require('../middleware/authMiddleware');

const SALT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email) {
  return EMAIL_REGEX.test(email) && email.length <= 255;
}

/**
 * Registers a new user account.
 * POST /api/auth/register
 */
async function register(req, res, next) {
  try {
    const { username, email, password } = req.body || {};

    // 1. Validate required fields and types
    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: 'Username, email, and password are required.',
      });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanUsername.length < 3 || cleanUsername.length > 50) {
      return res.status(400).json({
        error: 'Username must be between 3 and 50 characters.',
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        error: 'Please provide a valid email address.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters long.',
      });
    }

    // 2. Check if username or email already exists
    const [existingUsers] = await pool.query(
      'SELECT user_id, username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
      [cleanUsername, cleanEmail]
    );

    if (existingUsers.length > 0) {
      const existingUser = existingUsers[0];
      const conflictField =
        existingUser.username.toLowerCase() === cleanUsername.toLowerCase()
          ? 'Username'
          : 'Email';

      return res.status(409).json({
        error: `${conflictField} is already registered.`,
      });
    }

    // 3. Hash password before storing
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // 4. Insert new user into the database
    const [result] = await pool.query(
      'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
      [cleanUsername, cleanEmail, passwordHash]
    );

    // 5. Fetch created user without password_hash
    const [rows] = await pool.query(
      'SELECT user_id, username, email, bio, profile_image, created_at FROM users WHERE user_id = ?',
      [result.insertId]
    );

    const token = signAuthToken(rows[0]);

    return res.status(201).json({
      message: 'User registered successfully.',
      token,
      user: rows[0],
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Username or email is already registered.',
      });
    }

    console.error('Registration error:', err);
    const serverError = new Error('Server error while registering user.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

/**
 * Authenticates an existing user account.
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    // 1. Validate required fields and types
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: 'Email and password are required.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        error: 'Please provide a valid email address.',
      });
    }

    // 2. Find user by email
    const [rows] = await pool.query(
      'SELECT user_id, username, email, bio, password_hash FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const user = rows[0];

    // 3. Compare entered password with stored password_hash
    const isPasswordMatch = await bcrypt.compare(password, user.password_hash);

    if (!isPasswordMatch) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const safeUser = {
      user_id: user.user_id,
      username: user.username,
      email: user.email,
      bio: user.bio,
    };

    const token = signAuthToken(safeUser);

    // 4. Return safe user details and auth token (never password_hash)
    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: safeUser,
    });
  } catch (err) {
    console.error('Login error:', err);
    const serverError = new Error('Server error while logging in.');
    serverError.statusCode = 500;
    return next(serverError);
  }
}

module.exports = {
  register,
  login,
};
