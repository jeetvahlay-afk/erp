const env = require('../config/env');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '']);
const DEV_VITE_PORTS = new Set(['5173', '5174', '4173', '4174']);

const firstHeaderValue = (value) =>
  String(value || '')
    .split(',')[0]
    .trim();

const isLocalHostname = (hostname = '') => {
  const clean = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return LOCAL_HOSTS.has(clean) || clean.endsWith('.localhost') || clean.endsWith('.local');
};

const parseUrl = (raw) => {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

const normalizePublicUrl = (raw) => {
  const parsed = parseUrl(raw);
  if (!parsed) return '';
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const pathPart = cleanPath && cleanPath !== '/' ? cleanPath : '';
  return `${parsed.origin}${pathPart}`;
};

const isLocalUrlOrDevPort = (raw) => {
  const parsed = parseUrl(raw);
  if (!parsed) return false;
  return isLocalHostname(parsed.hostname) || DEV_VITE_PORTS.has(parsed.port);
};

const resolveRequestOrigin = (req) => {
  if (!req || typeof req.get !== 'function') return '';

  const forwardedHost = firstHeaderValue(req.get('x-forwarded-host'));
  const forwardedProto = firstHeaderValue(req.get('x-forwarded-proto'));
  const originHeader = firstHeaderValue(req.get('origin'));
  const requestHost = firstHeaderValue(req.get('host'));

  // 1. Reverse proxy forwarded host (e.g. Antideploy / Nginx / Cloudflare)
  if (forwardedHost) {
    const parsedHost = parseUrl(`http://${forwardedHost}`);
    const proto = forwardedProto || req.protocol || 'https';
    if (parsedHost && !isLocalHostname(parsedHost.hostname)) {
      return normalizePublicUrl(`${proto}://${forwardedHost}`);
    }
  }

  // 2. Direct browser Origin header (preserves Vite frontend origin even when proxied to API port :5000)
  if (originHeader) {
    const parsedOrigin = parseUrl(originHeader);
    if (parsedOrigin && /^https?:$/i.test(parsedOrigin.protocol)) {
      return normalizePublicUrl(parsedOrigin.origin);
    }
  }

  // 3. Forwarded localhost host (if Vite proxy used xfwd)
  if (forwardedHost) {
    const proto = forwardedProto || req.protocol || 'http';
    return normalizePublicUrl(`${proto}://${forwardedHost}`);
  }

  // 4. Direct HTTP Host header fallback
  if (requestHost) {
    const proto = forwardedProto || req.protocol || 'http';
    return normalizePublicUrl(`${proto}://${requestHost}`);
  }

  return '';
};

/**
 * Resolves the canonical public URL for outbound candidate/employee emails & links.
 * Never returns localhost/dev ports when handling a request from a public production host.
 */
const resolvePublicAppBaseUrl = (req, { envKey = '' } = {}) => {
  const requestOrigin = resolveRequestOrigin(req);
  const requestParsed = parseUrl(requestOrigin);
  const requestIsPublic = Boolean(requestParsed && !isLocalHostname(requestParsed.hostname));

  const specificConfigured = envKey ? normalizePublicUrl(process.env[envKey]) : '';
  if (specificConfigured && (!requestIsPublic || !isLocalUrlOrDevPort(specificConfigured))) {
    return specificConfigured;
  }

  const appConfigured = normalizePublicUrl(process.env.APP_BASE_URL || '');
  if (appConfigured && (!requestIsPublic || !isLocalUrlOrDevPort(appConfigured))) {
    return appConfigured;
  }

  if (requestOrigin) {
    // Behind a proxy without x-forwarded-host, a non-local host still shouldn't leak Vite ports.
    if (requestIsPublic && DEV_VITE_PORTS.has(requestParsed.port)) {
      return `${requestParsed.protocol}//${requestParsed.hostname}`;
    }
    return requestOrigin;
  }

  return normalizePublicUrl(env.appBaseUrl) || 'http://localhost:5173';
};

const resolvePreJoiningUrl = (req, candidateId) => {
  const base = resolvePublicAppBaseUrl(req, { envKey: 'ASSESSMENT_PORTAL_URL' });
  const cleanId = String(candidateId || '').trim();
  const cleanBase = base.replace(/\/assessment$/i, '').replace(/\/+$/, '');
  return cleanId ? `${cleanBase}/pre-joining/${cleanId}` : `${cleanBase}/pre-joining`;
};

const resolveAgreementSigningUrl = (req, agreementId) => {
  const base = resolvePublicAppBaseUrl(req).replace(/\/+$/, '');
  const cleanId = String(agreementId || '').trim();
  return `${base}/candidate-agreement/${cleanId}`;
};

module.exports = {
  isLocalHostname,
  isLocalUrlOrDevPort,
  normalizePublicUrl,
  resolveRequestOrigin,
  resolvePublicAppBaseUrl,
  resolvePreJoiningUrl,
  resolveAgreementSigningUrl,
};
