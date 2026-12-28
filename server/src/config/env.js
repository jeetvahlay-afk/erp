const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const asNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const asList = (value, fallback = []) => {
  if (!value) return fallback;
  return value.split(',').map((item) => item.trim()).filter(Boolean);
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isTestMode = nodeEnv === 'test' || process.argv.some((arg) => arg.includes('test')) || process.execArgv.some((arg) => arg.includes('test'));

const buildDatabaseUrlFromPgEnv = () => {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE } = process.env;
  if (PGHOST && PGUSER && PGDATABASE) {
    const auth = PGPASSWORD ? `${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD)}` : encodeURIComponent(PGUSER);
    return `postgresql://${auth}@${PGHOST}:${PGPORT || 5432}/${PGDATABASE}`;
  }
  return '';
};

const databaseUrl = buildDatabaseUrlFromPgEnv();
const required = [];
if (!isTestMode) required.push('JWT_SECRET');
if (!databaseUrl && !isTestMode) required.push('DATABASE_URL');
if (nodeEnv === 'production') required.push('SETTINGS_ENCRYPTION_KEY', 'ASSESSMENT_API_KEY');
const missing = required.filter((key) => (key === 'DATABASE_URL' ? !databaseUrl : !process.env[key]));

if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

if (nodeEnv === 'production' && process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters in production');
}

const corsOrigins = asList(process.env.CORS_ORIGINS, [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:3000',
]);

const cookieSecure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : nodeEnv === 'production';
const cookieSameSite = ['lax', 'strict', 'none'].includes(process.env.COOKIE_SAME_SITE)
  ? process.env.COOKIE_SAME_SITE
  : 'lax';
if (cookieSameSite === 'none' && !cookieSecure) {
  throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE is none');
}

const trustProxy =
  process.env.TRUST_PROXY !== undefined
    ? process.env.TRUST_PROXY === 'true'
    : nodeEnv === 'production';

const jwtSecret = process.env.JWT_SECRET || (isTestMode ? 'test-jwt-secret-with-at-least-32-chars' : '');

const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: asNumber(process.env.PORT, 5000),
  databaseUrl,
  databaseSsl: process.env.DATABASE_SSL ? process.env.DATABASE_SSL === 'true' : nodeEnv === 'production',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  jwtRememberExpiresIn: process.env.JWT_REMEMBER_EXPIRES_IN || '30d',
  rememberCookieDays: Math.min(Math.max(asNumber(process.env.REMEMBER_COOKIE_DAYS, 30), 1), 90),
  bcryptRounds: Math.min(Math.max(asNumber(process.env.BCRYPT_ROUNDS, 12), 10), 14),
  corsOrigins,
  appBaseUrl: process.env.APP_BASE_URL || corsOrigins[0],
  assessmentPortalUrl: process.env.ASSESSMENT_PORTAL_URL || '',
  trustProxy,
  requestBodyLimit: process.env.REQUEST_BODY_LIMIT || '1mb',
  uploadMaxBytes: asNumber(process.env.UPLOAD_MAX_BYTES, 5 * 1024 * 1024),
  shiftDayCutoffHour: Math.min(Math.max(asNumber(process.env.SHIFT_DAY_CUTOFF_HOUR, 10), 0), 23),
  settingsEncryptionKey: process.env.SETTINGS_ENCRYPTION_KEY || jwtSecret,
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'teamhub.sid',
  csrfCookieName: process.env.CSRF_COOKIE_NAME || 'teamhub.csrf',
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  cookieSecure,
  cookieSameSite,
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: asNumber(process.env.SMTP_PORT, 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFromName: process.env.SMTP_FROM_NAME || 'Vahlay Consulting',
  smtpFromEmail: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || '',
  assessmentApiKey: process.env.ASSESSMENT_API_KEY || '',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  redisHost: process.env.REDIS_HOST || '127.0.0.1',
  redisPort: asNumber(process.env.REDIS_PORT, 6379),
  redisPassword: process.env.REDIS_PASSWORD || undefined,
  enableRedis: process.env.ENABLE_REDIS === 'true',
  isTestMode,
});

module.exports = env;
