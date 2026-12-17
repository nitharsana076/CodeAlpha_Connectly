const crypto = require('crypto');

const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const ephemeralProductionSecret = crypto.randomBytes(32).toString('hex');
let warnedMissingSecret = false;

function getDevFallbackSecret() {
  const seed = [
    __dirname,
    process.env.DB_HOST || '',
    process.env.DB_USER || '',
    process.env.DB_NAME || '',
    process.env.DB_PASSWORD || '',
  ].join('|');

  return crypto.createHash('sha256').update(seed).digest('hex');
}

function getAuthSecret() {
  const configured = typeof process.env.AUTH_SECRET === 'string'
    ? process.env.AUTH_SECRET.trim()
    : '';

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    if (!warnedMissingSecret) {
      warnedMissingSecret = true;
      console.warn(
        'SECURITY WARNING: AUTH_SECRET is not set in production. Using an ephemeral per-process secret; sessions will reset on server restart.'
      );
    }
    return ephemeralProductionSecret;
  }

  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.info(
      'AUTH_SECRET is not set. Using a local development key derived from environment configuration.'
    );
  }

  return getDevFallbackSecret();
}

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

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64').toString('utf8');
}

/**
 * Signs an HS256 JWT-compatible token for an authenticated user.
 */
function signAuthToken(user) {
  const userId = parsePositiveInt(user && user.user_id);
  if (!userId) {
    throw new Error('Cannot sign auth token without a valid user_id.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      username: user.username || '',
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${signingInput}.${signature}`;
}

/**
 * Verifies a signed HS256 token and returns the authenticated user claims or null.
 */
function verifyAuthToken(token) {
  if (typeof token !== 'string') return null;

  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return null;

  const signingInput = `${headerPart}.${payloadPart}`;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const actualBuf = Buffer.from(signaturePart);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecode(headerPart));
    if (!header || header.alg !== 'HS256') return null;

    const payload = JSON.parse(base64UrlDecode(payloadPart));
    const userId = parsePositiveInt(payload && payload.sub);
    const now = Math.floor(Date.now() / 1000);

    if (!userId || typeof payload.exp !== 'number' || payload.exp <= now) {
      return null;
    }

    return {
      user_id: userId,
      username: typeof payload.username === 'string' ? payload.username : '',
    };
  } catch (_) {
    return null;
  }
}

function extractBearerToken(req) {
  const authHeader = req.headers && req.headers.authorization;
  if (typeof authHeader !== 'string') return null;

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Middleware requiring a valid Bearer token.
 */
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  const claims = verifyAuthToken(token);

  if (!claims) {
    return res.status(401).json({
      error: 'Authentication required. Please log in.',
    });
  }

  req.authUser = claims;
  return next();
}

/**
 * Middleware that attaches req.authUser if a valid Bearer token is provided.
 */
function optionalAuth(req, res, next) {
  const token = extractBearerToken(req);
  req.authUser = token ? verifyAuthToken(token) : null;
  return next();
}

module.exports = {
  parsePositiveInt,
  signAuthToken,
  verifyAuthToken,
  requireAuth,
  optionalAuth,
};
