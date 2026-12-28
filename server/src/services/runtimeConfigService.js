const { checkDBHealth } = require('../config/db');
const Settings = require('../models/Settings');
const env = require('../config/env');
const { transformSensitive } = require('../utils/crypto');
const logger = require('../utils/logger');

const DEFAULT_PERFORMANCE = Object.freeze({
  searchDebounceMs: 250,
  actionThrottleMs: 1000,
  liveRefreshIntervalMs: 12000,
  cacheTtlSeconds: 60,
});

const getEnvDefaults = () => ({
  redis: {
    enabled: Boolean(env.enableRedis),
    redisUrl: env.redisUrl || '',
    host: env.redisHost || '127.0.0.1',
    port: Number(env.redisPort || 6379),
    password: env.redisPassword || '',
  },
  performance: { ...DEFAULT_PERFORMANCE },
});

let cachedConfig = getEnvDefaults();
let hasLoadedFromDb = false;

const clampInt = (val, min, max, fallback) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const normalizeRuntimeConfig = (raw = {}) => {
  const base = getEnvDefaults();
  const rawRedis = raw?.redis || {};
  const rawPerf = raw?.performance || {};

  return {
    redis: {
      enabled: rawRedis.enabled !== undefined ? Boolean(rawRedis.enabled) : base.redis.enabled,
      redisUrl: typeof rawRedis.redisUrl === 'string' ? rawRedis.redisUrl.trim() : base.redis.redisUrl,
      host: typeof rawRedis.host === 'string' && rawRedis.host.trim() ? rawRedis.host.trim() : base.redis.host,
      port: clampInt(rawRedis.port, 1, 65535, base.redis.port),
      password: typeof rawRedis.password === 'string' ? rawRedis.password : base.redis.password,
    },
    performance: {
      searchDebounceMs: clampInt(rawPerf.searchDebounceMs, 0, 5000, DEFAULT_PERFORMANCE.searchDebounceMs),
      actionThrottleMs: clampInt(rawPerf.actionThrottleMs, 0, 10000, DEFAULT_PERFORMANCE.actionThrottleMs),
      liveRefreshIntervalMs: clampInt(rawPerf.liveRefreshIntervalMs, 2000, 120000, DEFAULT_PERFORMANCE.liveRefreshIntervalMs),
      cacheTtlSeconds: clampInt(rawPerf.cacheTtlSeconds, 5, 3600, DEFAULT_PERFORMANCE.cacheTtlSeconds),
    },
  };
};

const loadRuntimeConfig = async () => {
  if ((await checkDBHealth()) !== 'connected') {
    return cachedConfig;
  }
  try {
    const doc = await Settings.findOne({ type: 'runtime' }).lean();
    if (doc?.config && typeof doc.config === 'object') {
      const decrypted = transformSensitive(doc.config, 'decrypt');
      cachedConfig = normalizeRuntimeConfig(decrypted);
    } else {
      const defaults = getEnvDefaults();
      const encrypted = transformSensitive(defaults, 'encrypt');
      await Settings.findOneAndUpdate(
        { type: 'runtime' },
        { $setOnInsert: { config: encrypted } },
        { upsert: true, setDefaultsOnInsert: true }
      ).catch(() => {});
      cachedConfig = defaults;
    }
    hasLoadedFromDb = true;
  } catch (err) {
    logger.warn('Failed to load runtime config from database, using defaults', { error: err.message });
  }
  return cachedConfig;
};

const getRuntimeConfig = () => cachedConfig;

const getClientPerformanceConfig = async () => {
  if (!hasLoadedFromDb && (await checkDBHealth()) === 'connected') {
    await loadRuntimeConfig();
  }
  return cachedConfig.performance;
};

const setCachedRuntimeConfig = (nextConfig) => {
  cachedConfig = normalizeRuntimeConfig(nextConfig);
  hasLoadedFromDb = true;
  return cachedConfig;
};

module.exports = {
  DEFAULT_PERFORMANCE,
  normalizeRuntimeConfig,
  loadRuntimeConfig,
  getRuntimeConfig,
  getClientPerformanceConfig,
  setCachedRuntimeConfig,
};
