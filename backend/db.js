const mysql = require('mysql2/promise');
require('dotenv').config();

function buildSslConfig() {
  if (String(process.env.DB_SSL).toLowerCase() !== 'true') {
    return undefined;
  }

  return {
    rejectUnauthorized:
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED).toLowerCase() !== 'false',
  };
}

function buildPoolConfig() {
  const ssl = buildSslConfig();

  if (process.env.DATABASE_URL) {
    return {
      uri: process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
      queueLimit: 0,
      ...(ssl ? { ssl } : {}),
    };
  }

  return {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
    queueLimit: 0,
    ...(ssl ? { ssl } : {}),
  };
}

const pool = mysql.createPool(buildPoolConfig());

/**
 * Verifies that the MySQL connection pool can reach the configured database.
 */
async function testConnection() {
  if (!process.env.DATABASE_URL) {
    const requiredVars = ['DB_HOST', 'DB_USER', 'DB_NAME'];
    const missingVars = requiredVars.filter((name) => !process.env[name]);

    if (missingVars.length > 0) {
      console.warn(
        `MySQL connection skipped: missing environment variable(s) ${missingVars.join(', ')}. Create backend/.env from backend/.env.example.`
      );
      return false;
    }
  }

  const connection = await pool.getConnection();
  try {
    await connection.ping();
    console.log(
      `Connected to MySQL database "${process.env.DB_NAME || 'via DATABASE_URL'}" successfully.`
    );
    return true;
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  testConnection,
};
