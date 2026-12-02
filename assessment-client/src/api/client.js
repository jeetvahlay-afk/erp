import axios from 'axios';

const apiBaseUrl = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const apiKey = import.meta.env.VITE_ASSESSMENT_API_KEY || '';

export const resolveApiUrl = (value) => {
  const str = String(value || '').trim();
  if (!str) return '';
  if (/^(https?:|data:|blob:)/i.test(str)) return str;
  if (!apiBaseUrl) return str;
  return str.startsWith('/') ? `${apiBaseUrl}${str}` : `${apiBaseUrl}/${str}`;
};

const apiClient = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    'x-assessment-api-key': apiKey,
  },
});

// Request interceptor to attach API key and candidate session token when signed in
apiClient.interceptors.request.use((config) => {
  if (apiKey) {
    config.headers['x-assessment-api-key'] = apiKey;
  }
  const candidateToken =
    typeof window !== 'undefined' ? window.sessionStorage?.getItem('assessment_candidate_token') : null;
  if (candidateToken && !config.headers.Authorization && !config.headers.authorization) {
    config.headers.Authorization = `Bearer ${candidateToken}`;
  }
  return config;
});

// Response interceptor to ensure double-nested envelopes are unwrapped once,
// while preserving top-level { success, message, data } intact for callers.
apiClient.interceptors.response.use(
  (response) => {
    if (response?.data && typeof response.data === 'object') {
      const payload = response.data;
      // If double nested: { success: true, data: { success: true, data: ... } }
      if (
        payload.success !== undefined &&
        payload.data &&
        typeof payload.data === 'object' &&
        payload.data.success !== undefined &&
        Object.prototype.hasOwnProperty.call(payload.data, 'data')
      ) {
        response.data = payload.data;
      }
    }
    return response;
  },
  (error) => Promise.reject(error)
);

export default apiClient;
