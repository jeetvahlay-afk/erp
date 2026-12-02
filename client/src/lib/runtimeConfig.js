import { useEffect, useState } from 'react';
import api from './api';

export const DEFAULT_RUNTIME_PERFORMANCE = Object.freeze({
  searchDebounceMs: 250,
  actionThrottleMs: 1000,
  liveRefreshIntervalMs: 12000,
  cacheTtlSeconds: 60,
});

const clampNumber = (value, min, max, fallback) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
};

const normalizePerformanceConfig = (input = {}) => ({
  searchDebounceMs: clampNumber(input.searchDebounceMs, 0, 5000, DEFAULT_RUNTIME_PERFORMANCE.searchDebounceMs),
  actionThrottleMs: clampNumber(input.actionThrottleMs, 0, 10000, DEFAULT_RUNTIME_PERFORMANCE.actionThrottleMs),
  liveRefreshIntervalMs: clampNumber(input.liveRefreshIntervalMs, 2000, 120000, DEFAULT_RUNTIME_PERFORMANCE.liveRefreshIntervalMs),
  cacheTtlSeconds: clampNumber(input.cacheTtlSeconds, 5, 3600, DEFAULT_RUNTIME_PERFORMANCE.cacheTtlSeconds),
});

let currentPerformanceConfig = { ...DEFAULT_RUNTIME_PERFORMANCE };
let loadPromise = null;
const listeners = new Set();

export const getRuntimePerformanceConfig = () => currentPerformanceConfig;

export const setRuntimePerformanceConfig = (next) => {
  const normalized = normalizePerformanceConfig({
    ...currentPerformanceConfig,
    ...(next && typeof next === 'object' ? next : {}),
  });
  currentPerformanceConfig = normalized;
  listeners.forEach((listener) => {
    try {
      listener(normalized);
    } catch {
      // Ignore subscriber callback errors
    }
  });
  return normalized;
};

export const subscribeRuntimePerformanceConfig = (listener) => {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const loadRuntimePerformanceConfig = async ({ force = false } = {}) => {
  if (!force && loadPromise) return loadPromise;

  loadPromise = api
    .get('/api/settings/runtime/client')
    .then((res) => setRuntimePerformanceConfig(res?.data || {}))
    .catch(() => currentPerformanceConfig)
    .finally(() => {
      loadPromise = null;
    });

  return loadPromise;
};

export const useRuntimePerformanceConfig = () => {
  const [config, setConfig] = useState(getRuntimePerformanceConfig);

  useEffect(() => {
    setConfig(getRuntimePerformanceConfig());
    const unsubscribe = subscribeRuntimePerformanceConfig(setConfig);
    loadRuntimePerformanceConfig();
    return unsubscribe;
  }, []);

  return config;
};
