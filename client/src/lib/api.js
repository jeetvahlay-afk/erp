import axios from 'axios';

export const SESSION_KEY = 'teamhub.session';

export const getStoredSession = () => {
  const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
};

const inFlightGets = new Map();
const getResponseCache = new Map();

const LONG_TTL_PATHS = [
  '/api/users',
  '/api/settings/runtime/client',
  '/api/expenses/configs',
  '/api/roles',
  '/api/departments',
];

const getCacheTtlMs = (url = '') => {
  if (LONG_TTL_PATHS.some((prefix) => url.startsWith(prefix))) return 30000;
  return 15000;
};

export const clearApiCache = () => {
  inFlightGets.clear();
  getResponseCache.clear();
};

export const storeSession = (session, remember = false) => {
  clearApiCache();
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
};

export const clearSession = () => {
  clearApiCache();
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  // Clean up the legacy key from previous releases.
  localStorage.removeItem('userInfo');
};

const API_BASE_URL = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const resolveApiUrl = (value) => {
  const str = String(value || '').trim();
  if (!str) return '';
  if (/^(https?:|data:|blob:)/i.test(str)) return str;
  if (!API_BASE_URL) return str;
  return str.startsWith('/') ? `${API_BASE_URL}${str}` : `${API_BASE_URL}/${str}`;
};

export const resolveAvatarUrl = (profileImage, userId, fallbackDir = '/uploads/avatars') => {
  if (!profileImage) return '';
  if (/^(https?:|data:|blob:|\/)/.test(profileImage)) {
    return resolveApiUrl(profileImage);
  }
  if (userId && fallbackDir === 'api') {
    return resolveApiUrl(`/api/users/${userId}/avatar`);
  }
  return resolveApiUrl(`${fallbackDir}/${profileImage}`);
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

const readCookie = (name) => {
  const encodedName = `${encodeURIComponent(name)}=`;
  const match = document.cookie
    .split('; ')
    .find((part) => part.startsWith(encodedName));
  return match ? decodeURIComponent(match.slice(encodedName.length)) : null;
};

const isJwt = (value) => typeof value === 'string' && value.split('.').length === 3;
const isUnsafeMethod = (method = 'get') => !['get', 'head', 'options'].includes(method.toLowerCase());
const unwrapNestedEnvelopeData = (value) => {
  let current = value;
  const visited = new Set();
  while (
    current
    && typeof current === 'object'
    && !visited.has(current)
    && typeof current.success === 'boolean'
    && Object.prototype.hasOwnProperty.call(current, 'data')
  ) {
    visited.add(current);
    current = current.data;
  }
  return current;
};

const rawGet = api.get.bind(api);

const buildGetCacheKey = (url, config = {}) => {
  const paramsStr = config.params ? JSON.stringify(config.params) : '';
  return `${url}::${paramsStr}`;
};

api.get = (url, config = {}) => {
  const isCacheable = !config.responseType && !config.skipCache;
  if (!isCacheable) {
    return rawGet(url, config);
  }

  const key = buildGetCacheKey(url, config);
  const cached = getResponseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.response);
  }
  if (cached) {
    getResponseCache.delete(key);
  }

  const existing = inFlightGets.get(key);
  if (existing) {
    return existing;
  }

  const promise = rawGet(url, config)
    .then((response) => {
      getResponseCache.set(key, {
        response,
        expiresAt: Date.now() + getCacheTtlMs(String(url)),
      });
      return response;
    })
    .finally(() => {
      inFlightGets.delete(key);
    });

  inFlightGets.set(key, promise);
  return promise;
};

api.interceptors.request.use((config) => {
  if (isUnsafeMethod(config.method)) {
    getResponseCache.clear();
  }
  config.headers = config.headers || {};

  // Remove obsolete Authorization values emitted by pages from pre-cookie releases.
  const authorization = config.headers.Authorization || config.headers.authorization;
  if (authorization && /Bearer\s+(?:undefined|null|cookie-session)$/i.test(String(authorization))) {
    delete config.headers.Authorization;
    delete config.headers.authorization;
  }

  // Keep standards-based bearer support for API clients and seamless upgrades,
  // while browser sessions use the HTTP-only cookie by default.
  const session = getStoredSession();
  if (isJwt(session?.token) && !config.headers.Authorization && !config.headers.authorization) {
    config.headers.Authorization = `Bearer ${session.token}`;
  }

  if (isUnsafeMethod(config.method)) {
    const csrfToken = readCookie(import.meta.env.VITE_CSRF_COOKIE_NAME || 'teamhub.csrf') || session?.csrfToken;
    if (csrfToken) config.headers['X-CSRF-Token'] = csrfToken;
  }

  return config;
});

export const unwrapApiEnvelope = (response) => {
  const envelope = response.data;
  if (!envelope || typeof envelope !== 'object' || typeof envelope.success !== 'boolean') return response;

  response.envelope = envelope;
  const extraMeta = Object.fromEntries(
    Object.entries(envelope.meta || {}).filter(([key]) => key !== 'requestId'),
  );
  let legacy = unwrapNestedEnvelopeData(envelope.data);

  if (Array.isArray(legacy)) {
    if (envelope.pagination || Object.keys(extraMeta).length) {
      legacy = { items: legacy, ...extraMeta };
      if (envelope.pagination) legacy.pagination = envelope.pagination;
    }
  } else if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
    legacy = { ...legacy, ...extraMeta };
    if (envelope.pagination) legacy.pagination = envelope.pagination;
    if (envelope.message && !legacy.message) legacy.message = envelope.message;
  } else if (envelope.message) {
    legacy = { message: envelope.message };
  }

  response.data = legacy;
  return response;
};

api.interceptors.response.use(
  unwrapApiEnvelope,
  (error) => {
    const requestUrl = error.config?.url || '';
    const isNonSession401 =
      requestUrl.includes('/api/auth/login')
      || requestUrl.includes('/api/auth/verify')
      || requestUrl.includes('/api/auth/break-passkey')
      || requestUrl.includes('/api/breaks/');
    if (error.response?.status === 401 && !isNonSession401) {
      clearSession();
      window.dispatchEvent(new CustomEvent('teamhub:session-expired'));
    }
    return Promise.reject(error);
  },
);

export const getApiError = (error, fallback = 'Something went wrong. Please try again.') => (
  error?.response?.data?.message
  || error?.response?.data?.errors?.[0]?.message
  || error?.message
  || fallback
);

export const asArray = (data) => {
  let current = data;
  const visited = new Set();
  while (current && typeof current === 'object' && !visited.has(current)) {
    if (Array.isArray(current)) return current;
    visited.add(current);
    if (current.items !== undefined) {
      current = current.items;
      continue;
    }
    if (current.data !== undefined) {
      current = current.data;
      continue;
    }
    if (current.envelope !== undefined) {
      current = current.envelope;
      continue;
    }
    break;
  }
  return [];
};

const extractFilenameFromDisposition = (headerValue, fallback = 'download') => {
  const raw = String(headerValue || '');
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(raw);
  if (utf8Match?.[1]) {
    try { return decodeURIComponent(utf8Match[1].trim()); } catch { /* ignore */ }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(raw);
  if (plainMatch?.[1]) {
    try { return decodeURIComponent(plainMatch[1].trim()); } catch { return plainMatch[1].trim(); }
  }
  return fallback;
};

export const downloadProtectedFile = async (url, filename = 'download') => {
  const target = String(url || '').trim();
  if (!target) return;
  if (/^(https?:|data:|blob:)/i.test(target) && !target.startsWith(API_BASE_URL || '\0')) {
    const anchor = document.createElement('a');
    anchor.href = target;
    anchor.download = filename;
    anchor.target = '_blank';
    anchor.rel = 'noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  const response = await api.get(target, { responseType: 'blob' });
  const resolvedName = extractFilenameFromDisposition(response.headers?.['content-disposition'], filename);
  const objectUrl = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = resolvedName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
};

export const openProtectedFile = async (url, filename = 'document') => {
  const target = String(url || '').trim();
  if (!target) return;
  if (/^(https?:|data:|blob:)/i.test(target) && !target.startsWith(API_BASE_URL || '\0')) {
    window.open(target, '_blank', 'noopener,noreferrer');
    return;
  }
  const response = await api.get(target, { responseType: 'blob' });
  const contentType = response.headers?.['content-type'] || response.data?.type || 'application/octet-stream';
  const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: contentType });
  const objectUrl = URL.createObjectURL(blob);
  const win = window.open(objectUrl, '_blank', 'noopener,noreferrer');
  if (!win) {
    const resolvedName = extractFilenameFromDisposition(response.headers?.['content-disposition'], filename);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = resolvedName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
};

export default api;
