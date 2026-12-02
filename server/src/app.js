const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { createRateLimitStore } = require('./redis/rateLimitStore');
const morgan = require('morgan');
const mongoose = require('mongoose');
const env = require('./config/env');
const requestContext = require('./middleware/requestContext');
const csrfProtection = require('./middleware/csrfMiddleware');
const apiResponseMiddleware = require('./middleware/apiResponseMiddleware');
const AppError = require('./utils/AppError');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { protect } = require('./middleware/authMiddleware');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const roleRoutes = require('./routes/roleRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const dailyBreakRoutes = require('./routes/dailyBreakRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const profileRequestRoutes = require('./routes/profileRequestRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const salaryRoutes = require('./routes/salaryRoutes');
const breakLogRoutes = require('./routes/breakLogRoutes');
const breakRequestRoutes = require('./routes/breakRequestRoutes');
const interviewRoutes = require('./routes/interviewRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const auditRoutes = require('./routes/auditRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const workspaceRoutes = require('./routes/workspaceRoutes');
const chatRoutes = require('./routes/chatRoutes');
const taskRoutes = require('./routes/taskRoutes');
const workReportRoutes = require('./routes/workReportRoutes');
const assessmentRoutes = require('./routes/assessmentRoutes');
const agreementRoutes = require('./routes/agreementRoutes');
const expenseRoutes = require('./routes/expenseRoutes');

const app = express();
if (env.trustProxy) app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(requestContext);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: env.isProduction ? undefined : false,
}));
const isAllowedCorsOrigin = (origin, req) => {
  if (!origin) return true;
  if (env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.get('x-forwarded-host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const requestHost = String(req.get('host') || '').trim().toLowerCase();
    if (forwardedHost && originHost === forwardedHost) return true;
    if (requestHost && originHost === requestHost) return true;
  } catch {
    return false;
  }
  return false;
};

app.use(cors((req, callback) => {
  const origin = req.get('origin');
  if (isAllowedCorsOrigin(origin, req)) {
    return callback(null, {
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'Accept',
        'X-Request-Id',
        'X-CSRF-Token',
        'x-assessment-api-key',
        'X-Assessment-Api-Key',
        'x-api-key',
        'X-Api-Key',
      ],
      exposedHeaders: ['X-Request-Id', 'X-Total-Count'],
      maxAge: 86400,
    });
  }
  return callback(new AppError('Origin is not allowed by CORS policy', 403, 'CORS_BLOCKED'));
}));
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: env.requestBodyLimit }));
app.use(express.urlencoded({ extended: false, limit: env.requestBodyLimit }));
app.use(csrfProtection);
app.use(apiResponseMiddleware);

if (env.nodeEnv !== 'test') {
  if (env.isProduction) {
    app.use(morgan('combined', { skip: (req) => req.path === '/api/health' }));
  } else {
    app.use(morgan((tokens, req, res) => {
      const status = Number(tokens.status(req, res) || 0);
      const statusColor = status >= 500 ? '\x1b[31m' : status >= 400 ? '\x1b[33m' : status >= 300 ? '\x1b[36m' : '\x1b[32m';
      const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
      const userInfo = req.user?.email ? `${req.user.email} (${req.user.role || 'user'})` : 'guest';
      const reqId = req.id ? String(req.id).slice(0, 8) : '-';
      return `[${time}] \x1b[35m[API]\x1b[0m ${tokens.method(req, res)} ${tokens.url(req, res)} ${statusColor}${status}\x1b[0m ${tokens['response-time'](req, res)} ms | user:${userInfo} | req:${reqId}`;
    }, { skip: (req) => req.path === '/api/health' }));
  }
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isProduction ? 1000 : 5000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: createRateLimitStore('rl:api:'),
  message: { message: 'Too many requests. Please try again later', code: 'RATE_LIMITED' },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: createRateLimitStore('rl:auth:'),
  message: { message: 'Too many authentication attempts. Please try again later', code: 'AUTH_RATE_LIMITED' },
});
app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/verify', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);

app.use('/uploads/avatars', express.static(path.resolve(__dirname, '../uploads/avatars'), {
  dotfiles: 'ignore',
  setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff'),
}));
app.use('/uploads/chat', protect, express.static(path.resolve(__dirname, '../uploads/chat'), {
  dotfiles: 'ignore',
  setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff'),
}));
app.get('/', (_req, res) => res.json({ name: 'TeamHub ERP API', version: '3.0.0' }));
app.get('/api/health', (_req, res) => {
  const databaseStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const database = databaseStates[mongoose.connection.readyState] || 'unknown';
  const healthy = database === 'connected';
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/daily-breaks', dailyBreakRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/profile-requests', profileRequestRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/salary', salaryRoutes);
app.use('/api/breaks', breakLogRoutes);
app.use('/api/break-requests', breakRequestRoutes);
app.use('/api/interviews', interviewRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/work-reports', workReportRoutes);
app.use('/api/assessment', assessmentRoutes);
app.use('/api/agreements', agreementRoutes);
app.use('/api/expenses', expenseRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
