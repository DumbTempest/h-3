require('dotenv').config();
const express = require('express');
const logger = require('./utils/logger');

// Routes
const teamsRouter = require('./api/routes/teams');
const subscriptionsRouter = require('./api/routes/subscriptions');
const authRouter = require('./api/routes/auth');

const app = express();

// Middleware
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

// API Routes
app.use('/api/teams', teamsRouter);
app.use('/api/subscriptions', subscriptionsRouter);
app.use('/api/auth', authRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  logger.info(`Season Tickets server running on port ${PORT}`);
});

module.exports = app;
