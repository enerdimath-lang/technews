require('dotenv').config();
const express = require('express');
const path = require('path');
const db = require('./db');
const logger = require('./utils/logger');
const jobsRouter = require('./routes/jobs');
const profileRouter = require('./routes/profile');
const applicationsRouter = require('./routes/applications');
const referralJobsRouter = require('./routes/referralJobs');
const companiesRouter = require('./routes/companies');
const rolesRouter = require('./routes/roles');
const huntRouter = require('./routes/hunt');
const resumeRouter = require('./routes/resume');
const insightsRouter = require('./routes/insights');
const scheduler = require('./scheduler');
const autoApplyEngine = require('./auto-apply/engine');
const { closeBrowser } = require('./auto-apply/browser');
const { securityHeaders, sameSiteOnly, requirePassword, isLoopback } = require('./middleware/security');
const outbound = require('./outbound/index.ts'); // TypeScript, run natively by Node >= 22.18

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PASSWORD = process.env.APP_PASSWORD || '';

app.disable('x-powered-by');

// Middleware
app.use(securityHeaders, sameSiteOnly(PASSWORD), requirePassword(PASSWORD));
app.use(express.json({ limit: '5mb' }));

// The everyday screens (Today, Jobs, Companies & Outreach, Daily Learning) are the
// app in /os/. The older job-board pages stay at their own addresses under "More".
app.get(['/', '/index.html', '/today.html'], (_req, res) => res.redirect('/os/'));

// Serve static dashboard files
app.use(express.static(path.join(__dirname, 'public')));

// Request logging
app.use((req, _res, next) => {
  logger.debug({ method: req.method, url: req.url }, 'request');
  next();
});

// Routes
app.use(outbound.router); // before /api/companies, which it shares a prefix with
app.use('/api/jobs', jobsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/applications', applicationsRouter);
app.use('/api/referral-jobs', referralJobsRouter);
app.use('/api/companies', companiesRouter);
app.use('/api/roles', rolesRouter);
app.use('/api/hunt', huntRouter);
app.use('/api/resume', resumeRouter);
app.use('/api/insights', insightsRouter);

// Health check
app.get('/health', async (_req, res) => {
  const timestamp = new Date().toISOString();
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'ok', timestamp });
  } catch (err) {
    logger.error({ err: err.message }, 'health check: database unreachable');
    res.status(503).json({ status: 'error', database: 'unreachable', timestamp });
  }
});

// API info (only for /api path, dashboard served for /)
app.get('/api', (req, res) => {
  res.json({
    name: 'Job Aggregator & Auto-Apply API',
    version: '2.0.0',
    endpoints: {
      'GET /api/jobs': 'Fetch filtered, scored jobs (default: role-gated, match ≥ 70)',
      'GET /api/jobs/daily-queue': 'Top 5–15 unapplied jobs by score — the day\'s short-list',
      'POST /api/jobs/fetch': 'Trigger fresh fetch from all sources',
      'GET /api/jobs/excel': 'Download jobs as Excel (same filters as GET /api/jobs)',
      'GET /api/jobs/sources': 'List all job sources',
      'GET /api/companies/stats': 'Company directory rollup (totals by category / priority)',
      'GET /api/profile': 'Get user profile',
      'PUT /api/profile': 'Update user profile',
      'POST /api/profile/resume': 'Upload resume',
      'GET /api/applications': 'List applications',
      'POST /api/applications/auto-apply/run': 'Run auto-apply batch',
      'GET /api/applications/auto-apply/status': 'Check auto-apply status',
      'GET /health': 'Health check'
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  // Bad JSON, oversized bodies and rejected uploads are the client's mistake.
  const status = err.name === 'MulterError' ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : err.status || 500;
  if (status < 500) return res.status(status).json({ success: false, error: err.message });
  logger.error({ err: err.message, stack: err.stack, url: req.url }, 'unhandled request error');
  res.status(500).json({ success: false, error: 'Internal server error' });
});

// Wire up auto-apply engine to applications router
applicationsRouter.setEngine(autoApplyEngine);

// Referral route reuses the existing fetcher when DB is empty / on Refresh
referralJobsRouter.setFetchAllJobs(jobsRouter.fetchAllJobs);

let server = null;

async function start() {
  if (!isLoopback(HOST) && !PASSWORD) {
    throw new Error(`HOST=${HOST} would open the app to the network without a login. Set APP_PASSWORD in .env, or remove HOST.`);
  }
  await db.init();
  await outbound.init();
  // Listen first: if the port is taken, exit before any scheduled job is set up.
  await new Promise((resolve, reject) => {
    server = app.listen(PORT, HOST, resolve).on('error', reject);
  });
  scheduler.init({ fetchAllJobs: jobsRouter.fetchAllJobs, autoApplyEngine });
  logger.info({ url: `http://${HOST}:${PORT}`, login: !!PASSWORD }, 'Job Aggregator ready');
}

start().catch(err => {
  logger.error({ err: err.message, stack: err.stack }, 'failed to start');
  process.exit(1);
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang on a stuck request
  if (server) await new Promise(r => { server.close(r); server.closeIdleConnections(); });
  await closeBrowser().catch(() => {});
  await db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
