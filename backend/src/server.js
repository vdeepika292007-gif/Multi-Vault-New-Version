require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { connectDB } = require('./config/db');
const errorHandler = require('./middleware/errorHandler');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const noteRoutes = require('./routes/notes');
const tagRoutes = require('./routes/tags');
const journalRoutes = require('./routes/journal');
const dashboardRoutes = require('./routes/dashboard');
const settingsRoutes = require('./routes/settings');
const aiRoutes = require('./routes/ai');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
const configuredOrigins = (process.env.ALLOWED_ORIGIN || '').split(',').map(value => value.trim());
app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  const sameOrigin = origin === `https://${req.headers.host}` || origin === `http://${req.headers.host}`;
  callback(null, {
    origin: !origin || sameOrigin || configuredOrigins.includes(origin) || process.env.NODE_ENV !== 'production',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  });
}));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Request body parser with payload size limit
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Mount API routes
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/notes', noteRoutes);
app.use('/api/tags', tagRoutes);
app.use('/api/journal', journalRoutes);
app.use('/api', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/ai', aiRoutes);

// 404 handler for unknown routes
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'ROUTE_NOT_FOUND'
  });
});

// Central error handler
app.use(errorHandler);

// Connect database and start server
async function startServer() {
  await connectDB();
  const server = app.listen(PORT, () => {
    console.log(`===============================================`);
    console.log(`  Multi Vault REST API Server running on port ${PORT}`);
    console.log(`  Health Check: http://localhost:${PORT}/api/health`);
    console.log(`===============================================`);
  });
  return server;
}

if (require.main === module) {
  startServer().catch(err => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer };
