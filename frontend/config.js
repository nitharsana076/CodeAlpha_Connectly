/**
 * Connectly Frontend Runtime Configuration
 *
 * For local development, leave API_URL empty ('') to automatically use
 * http://localhost:5000/api.
 *
 * For production static hosting (Netlify, Vercel, GitHub Pages, Cloudflare Pages),
 * set API_URL to your deployed backend URL including /api, for example:
 *   API_URL: 'https://connectly-api.onrender.com/api'
 */
window.CONNECTLY_CONFIG = window.CONNECTLY_CONFIG || {
    API_URL: ''
};
