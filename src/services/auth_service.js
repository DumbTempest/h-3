const crypto = require('crypto');
const db = require('../../config/database');

async function generateAccessToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const validUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await db.query(
    'INSERT INTO access_tokens (user_id, token, valid_until) VALUES (?, ?, ?)',
    [userId, token, validUntil]
  );

  // 🔴 REQUIRED
  return token;
}

async function validateToken(token) {
  if (!token) return null;

  const result = await db.query(
    'SELECT user_id, valid_until FROM access_tokens WHERE token = ?',
    [token]
  );

  if (!result.rows || result.rows.length === 0) {
    return null;
  }

  const row = result.rows[0];
  const expiry = new Date(row.valid_until);

  if (expiry < new Date()) {
    await db.query('DELETE FROM access_tokens WHERE token = ?', [token]);
    return null;
  }

  return { user_id: row.user_id };
}

async function invalidateToken(token) {
  if (!token) return;
  await db.query('DELETE FROM access_tokens WHERE token = ?', [token]);
}

module.exports = {
  generateAccessToken,
  validateToken,
  invalidateToken,
};
