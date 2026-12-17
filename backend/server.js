const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { pool, testConnection } = require('./db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const postRoutes = require('./routes/postRoutes');
const commentsRoutes = require('./routes/commentsRoutes');
const likeRoutes = require('./routes/likeRoutes');
const followRoutes = require('./routes/followRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { ensureNotificationsTable } = require('./controllers/notificationController');

const app = express();
const PORT = process.env.PORT || 5000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers in cloud environments (Render, Railway, etc.)
app.set('trust proxy', 1);

function buildCorsOptions() {
  const rawOrigins = process.env.CORS_ORIGIN || '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const allowAll = allowedOrigins.includes('*');

  if (IS_PRODUCTION && allowedOrigins.length === 0) {
    console.warn(
      'CORS_ORIGIN is not set in production. Cross-origin browser requests will be blocked until CORS_ORIGIN is configured.'
    );
  }

  return {
    origin(origin, callback) {
      // Allow non-browser requests (curl, server health checks, Postman)
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/+$/, '');

      // Allow local file:// testing and localhost servers in non-production
      if (!IS_PRODUCTION) {
        if (
          origin === 'null' ||
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)
        ) {
          return callback(null, true);
        }
        if (allowedOrigins.length === 0) {
          return callback(null, true);
        }
      }

      if (allowAll || allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      const corsError = new Error(`Origin ${origin} is not allowed by CORS policy.`);
      corsError.statusCode = 403;
      return callback(corsError);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };
}

// Middleware
app.use(cors(buildCorsOptions()));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Root & health check routes
app.get('/', (req, res) => {
  res.status(200).json({
    service: 'Connectly API',
    status: 'ok',
    health: '/api/health',
  });
});

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.status(200).json({
      message: 'Connectly API is running',
      status: 'ok',
      database: 'connected',
    });
  } catch (err) {
    return res.status(503).json({
      message: 'Connectly API is running, database unavailable',
      status: 'degraded',
      database: 'disconnected',
    });
  }
});

// Auth routes
app.use('/api/auth', authRoutes);

// User profile routes
app.use('/api/users', userRoutes);
app.use('/api/users', followRoutes);

// Post routes
app.use('/api/posts', postRoutes);
app.use('/api/posts', commentsRoutes);
app.use('/api/posts', likeRoutes);

// Notification routes
app.use('/api/notifications', notificationRoutes);

// 404 handler for unmatched routes
app.use((req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
});

// Global error-handling middleware
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || err.status || 500;
  const message =
    err.type === 'entity.parse.failed'
      ? 'Invalid JSON payload'
      : err.message || 'Internal Server Error';

  if (statusCode >= 500) {
    console.error('Unhandled server error:', err);
  }

  res.status(statusCode).json({
    error: message,
  });
});

// Start server
const server = app.listen(PORT, async () => {
  console.log(`Connectly server is running on port ${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);

  try {
    const connected = await testConnection();
    if (connected) {
      await ensureNotificationsTable();
    }
  } catch (err) {
    console.error('MySQL connection failed:', err.message);
  }
});

server.on('error', (err) => {
  console.error(`Failed to start server on port ${PORT}:`, err.message);
  process.exit(1);
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}. Closing server and MySQL pool...`);
  server.close(async () => {
    try {
      await pool.end();
    } catch (err) {
      console.error('Error closing MySQL pool:', err.message);
    }
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = app;
