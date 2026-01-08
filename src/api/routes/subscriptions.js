const express = require('express');
const db = require('../../../config/database');

const router = express.Router();

/* GET subscription */
router.get('/:id', async (req, res) => {
  const subscriptionId = req.params.id;

  const result = await db.query(
    'SELECT * FROM subscriptions WHERE id = ?',
    [subscriptionId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ error: 'Subscription not found' });
  }

  res.json(result.rows[0]);
});

/* CREATE subscription */router.post('/', async (req, res) => {
  const { userId, packageId, startDate, endDate } = req.body;

  if (!userId || !packageId || !startDate || !endDate) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // ✅ DATE-ONLY STRING COMPARISON (timezone-safe)
  const today = new Date().toLocaleDateString('en-CA');

if (startDate < today) {
  return res.status(400).json({ error: 'Start date cannot be in the past' });
}

if (startDate >= endDate) {
  return res.status(400).json({ error: 'Invalid date range' });
}


  // duplicate check AFTER validation
  const existing = await db.query(
    `SELECT id FROM subscriptions
     WHERE user_id = ? AND package_id = ? AND status = 'active'`,
    [userId, packageId]
  );

  if (existing.rows.length > 0) {
    return res.status(400).json({ error: 'Duplicate subscription' });
  }

  const result = await db.query(
    'INSERT INTO subscriptions (user_id, package_id, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)',
    [userId, packageId, startDate, endDate, 'active']
  );

  res.status(201).json({ id: result.rows[0].id });
});



/* RENEW */
router.put('/:id/renew', async (req, res) => {
  const subscriptionId = req.params.id;

  const sub = await db.query(
    'SELECT * FROM subscriptions WHERE id = ?',
    [subscriptionId]
  );

  if (sub.rows.length === 0) {
    return res.status(404).json({ error: 'Subscription not found' });
  }

  if (sub.rows[0].status === 'cancelled') {
    return res.status(400).json({ error: 'Cannot renew cancelled subscription' });
  }

  const newEndDate = new Date(sub.rows[0].end_date);
  newEndDate.setFullYear(newEndDate.getFullYear() + 1);

  await db.query(
    'UPDATE subscriptions SET end_date = ? WHERE id = ?',
    [newEndDate.toISOString(), subscriptionId]
  );

  res.json({ renewed: true, newEndDate });
});

/* CANCEL */
router.post('/:id/cancel', async (req, res) => {
  const subscriptionId = req.params.id;

  await db.query(
    'UPDATE subscriptions SET status = ? WHERE id = ?',
    ['cancelled', subscriptionId]
  );

  res.json({ cancelled: true });
});

/* USE TICKET */
router.post('/:id/use-ticket', async (req, res) => {
  const { gameId } = req.body;
  const subscriptionId = req.params.id;

  const ticket = await db.query(
    'SELECT * FROM game_assignments WHERE subscription_id = ? AND game_id = ?',
    [subscriptionId, gameId]
  );

  if (ticket.rows.length === 0) {
    return res.status(404).json({ error: 'Ticket not found' });
  }

  if (ticket.rows[0].used) {
    return res.status(400).json({ error: 'Ticket already used' });
  }

  await db.query(
    'UPDATE game_assignments SET used = 1, used_at = CURRENT_TIMESTAMP WHERE subscription_id = ? AND game_id = ?',
    [subscriptionId, gameId]
  );

  res.json({ redeemed: true });
});

/* ASSIGN TICKET */
router.post('/:id/assign-ticket', async (req, res) => {
  const { gameId, seatNumber } = req.body;
  const subscriptionId = req.params.id;

  const sub = await db.query(
    'SELECT * FROM subscriptions WHERE id = ?',
    [subscriptionId]
  );

  if (sub.rows.length === 0 || sub.rows[0].status === 'cancelled') {
    return res.status(400).json({ error: 'Invalid subscription' });
  }

  const existing = await db.query(
    'SELECT 1 FROM game_assignments WHERE subscription_id = ? AND game_id = ?',
    [subscriptionId, gameId]
  );

  if (existing.rows.length > 0) {
    return res.status(400).json({ error: 'Ticket already assigned' });
  }

  const seat = typeof seatNumber === 'number'
    ? seatNumber
    : Math.floor(Math.random() * 20000) + 1;

  await db.query(
    'INSERT INTO game_assignments (subscription_id, game_id, seat_number) VALUES (?, ?, ?)',
    [subscriptionId, gameId, seat]
  );

  res.status(201).json({ assigned: true });
});

/* SETTINGS */
router.put('/:id/settings', async (req, res) => {
  const { autoRenew } = req.body;

  if (typeof autoRenew !== 'boolean') {
    return res.status(400).json({ error: 'autoRenew must be boolean' });
  }

  const result = await db.query(
    'UPDATE subscriptions SET auto_renew = ? WHERE id = ?',
    [autoRenew, req.params.id]
  );

  if (result.rows[0].changes === 0) {
    return res.status(404).json({ error: 'Subscription not found' });
  }

  res.json({ updated: true });
});

router.post('/:id/calculate-price', async (req, res) => {
  const { newEndDate } = req.body;
  const subscriptionId = req.params.id;

  if (!newEndDate) {
    return res.status(400).json({ error: 'newEndDate required' });
  }

  const sub = await db.query(
    'SELECT * FROM subscriptions WHERE id = ?',
    [subscriptionId]
  );

  if (sub.rows.length === 0) {
    return res.status(404).json({ error: 'Subscription not found' });
  }

  const pkg = await db.query(
    'SELECT price FROM packages WHERE id = ?',
    [sub.rows[0].package_id]
  );

  if (pkg.rows.length === 0) {
    return res.status(404).json({ error: 'Package not found' });
  }

  const start = new Date(sub.rows[0].end_date);
  const end = new Date(newEndDate);

  if (end <= start) {
    return res.status(400).json({ error: 'Invalid date' });
  }

  const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
  const price = (days / 365) * pkg.rows[0].price;

  res.json({ price });
});

router.post('/process-renewals', async (req, res) => {
  const subs = await db.query(
    "SELECT * FROM subscriptions WHERE auto_renew = 1 AND status = 'active'"
  );

  for (const sub of subs.rows) {
    const newEndDate = new Date(sub.end_date);
    newEndDate.setFullYear(newEndDate.getFullYear() + 1);

    await db.query(
      'UPDATE subscriptions SET end_date = ? WHERE id = ?',
      [newEndDate.toISOString(), sub.id]
    );
  }

  res.json({ processed: true });
});


module.exports = router;
