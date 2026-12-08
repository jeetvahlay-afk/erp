const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '']);
const DEV_VITE_PORTS = new Set(['5173', '5174', '4173', '4174']);

export const isLocalHostname = (hostname = '') => {
  const clean = String(hostname || '').trim().toLowerCase();
  return LOCAL_HOSTS.has(clean) || clean.endsWith('.localhost');
};

const normalizePathname = (pathname = '') => {
  const clean = String(pathname || '').trim().replace(/\/+$/, '');
  if (!clean || clean === '/') return '';
  return clean.startsWith('/') ? clean : `/${clean}`;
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

const getWindowLocation = () => {
  if (typeof window === 'undefined' || !window.location) {
    return { origin: '', protocol: 'https:', hostname: '' };
  }
  return window.location;
};

/**
 * Resolves the Assessment & Pre-Joining Portal target cleanly across:
 * 1. Dedicated split portal URL (VITE_ASSESSMENT_PORTAL_URL, ignoring localhost/dev ports in production)
 * 2. Local Vite dev server (localhost:5173 -> localhost:5174)
 * 3. Same-origin production deployment (window.location.origin with /assessment mounted)
 */
export const resolveAssessmentPortalTarget = (options = {}) => {
  const location = options.location || getWindowLocation();
  const currentOrigin = String(location.origin || '').replace(/\/+$/, '');
  const currentProtocol = location.protocol || 'https:';
  const currentHostname = location.hostname || '';
  const isLocalHost = isLocalHostname(currentHostname);
  const isDev =
    typeof options.isDev === 'boolean'
      ? options.isDev
      : Boolean(import.meta.env?.DEV);
  const devAssessmentPort = String(
    options.devAssessmentPort || import.meta.env?.VITE_ASSESSMENT_PORT || '5174'
  ).trim();
  const configuredRaw =
    options.configuredPortalUrl !== undefined
      ? options.configuredPortalUrl
      : import.meta.env?.VITE_ASSESSMENT_PORTAL_URL || '';

  const parsedConfigured = parseUrl(configuredRaw);
  const configuredIsLocalOrDevPort = parsedConfigured
    ? isLocalHostname(parsedConfigured.hostname) || DEV_VITE_PORTS.has(parsedConfigured.port)
    : false;

  const canUseConfigured = Boolean(
    parsedConfigured && ((isDev && isLocalHost) || !configuredIsLocalOrDevPort)
  );

  if (canUseConfigured) {
    const basePath = normalizePathname(parsedConfigured.pathname);
    return {
      origin: parsedConfigured.origin,
      assessmentBasePath: basePath,
      preJoiningBasePath: basePath === '/assessment' ? '' : basePath,
      isSameOrigin: parsedConfigured.origin === currentOrigin,
    };
  }

  if (isDev && isLocalHost) {
    const devOrigin = `${currentProtocol}//${currentHostname}:${devAssessmentPort}`;
    return {
      origin: devOrigin,
      assessmentBasePath: '',
      preJoiningBasePath: '',
      isSameOrigin: devOrigin === currentOrigin,
    };
  }

  return {
    origin: currentOrigin,
    assessmentBasePath: '/assessment',
    preJoiningBasePath: '',
    isSameOrigin: true,
  };
};

const joinOriginAndPath = (origin, basePath, subPath) => {
  const cleanSub = normalizePathname(subPath);
  const combinedPath =
    basePath && cleanSub && (cleanSub === basePath || cleanSub.startsWith(`${basePath}/`))
      ? cleanSub
      : `${basePath}${cleanSub}`;
  return `${origin}${combinedPath || '/'}`;
};

export const getAssessmentPortalUrl = (subPath = '/register', options = {}) => {
  const target = resolveAssessmentPortalTarget(options);
  return joinOriginAndPath(target.origin, target.assessmentBasePath, subPath);
};

export const getPreJoiningPortalUrl = (candidateId = '', options = {}) => {
  const target = resolveAssessmentPortalTarget(options);
  const cleanId = String(candidateId || '').trim();
  const subPath = cleanId ? `/pre-joining/${cleanId}` : '/pre-joining';
  return joinOriginAndPath(target.origin, target.preJoiningBasePath, subPath);
};

export const getCandidatePortalRedirectUrl = (
  pathname = '/',
  search = '',
  options = {}
) => {
  const location = options.location || getWindowLocation();
  const target = resolveAssessmentPortalTarget({ ...options, location });
  const rawPath = String(pathname || '/');
  const query = String(search || '');

  let destinationPath;
  if (rawPath === '/assessment' || rawPath.startsWith('/assessment/')) {
    const inner = normalizePathname(rawPath.replace(/^\/assessment(?=\/|$)/, '')) || '/register';
    destinationPath = `${target.assessmentBasePath}${inner}`;
  } else {
    destinationPath = `${target.preJoiningBasePath}${normalizePathname(rawPath) || '/'}`;
  }

  const targetUrl = `${target.origin}${destinationPath}${query}`;
  const currentOrigin = String(location.origin || '').replace(/\/+$/, '');
  const currentUrl = `${currentOrigin}${rawPath}${query}`;

  return {
    targetUrl,
    shouldRedirect: Boolean(targetUrl && targetUrl !== currentUrl),
  };
};
