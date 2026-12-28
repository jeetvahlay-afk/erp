const Redis = require('ioredis');
const env = require('./env');
const { getRuntimeConfig } = require('../services/runtimeConfigService');
const logger = require('../utils/logger');

let sharedClient = null;
let isConnected = false;

const getActiveRedisConfig = () => {
  const runtimeRedis = getRuntimeConfig()?.redis || {};
  return {
    enabled: runtimeRedis.enabled !== undefined ? Boolean(runtimeRedis.enabled) : Boolean(env.enableRedis),
    redisUrl: runtimeRedis.redisUrl || env.redisUrl || '',
    host: runtimeRedis.host || env.redisHost || '127.0.0.1',
    port: Number(runtimeRedis.port || env.redisPort || 6379),
    password: runtimeRedis.password || env.redisPassword || undefined,
  };
};

const isRedisEnabled = () => Boolean(getActiveRedisConfig().enabled && env.nodeEnv !== 'test');

const getRedisOptions = (customOverrides = {}) => {
  const active = getActiveRedisConfig();
  const options = {
    lazyConnect: true,
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: false,
    retryStrategy(times) {
      if (!active.enabled || env.nodeEnv === 'test') return null;
      if (!env.isProduction && times > 1) return null; // Stop background retry loop if local Redis is offline
      return Math.min(times * 500, 10000);
    },
    reconnectOnError(err) {
      const targetErrors = ['READONLY', 'ECONNRESET', 'ETIMEDOUT'];
      return targetErrors.some((code) => err.message.includes(code));
    },
    ...customOverrides,
  };

  if (active.password) options.password = active.password;
  return options;
};

const createRedisClient = (role = 'general', customOverrides = {}) => {
  const active = getActiveRedisConfig();
  if (!active.enabled) {
    return null;
  }

  const options = getRedisOptions(customOverrides);
  const client = active.redisUrl
    ? new Redis(active.redisUrl, options)
    : new Redis({ host: active.host, port: active.port, ...options });

  client.on('connect', () => {
    logger.info(`Redis [${role}] connected successfully`);
    if (role === 'general' || role === 'shared') isConnected = true;
  });

  client.on('ready', () => {
    if (role === 'general' || role === 'shared') isConnected = true;
  });

  client.on('error', (err) => {
    if (role === 'general' || role === 'shared') isConnected = false;
    // Log as warning rather than crashing if Redis is offline locally
    logger.warn(`Redis [${role}] connection warning: ${err.message}`);
  });

  client.on('close', () => {
    if (role === 'general' || role === 'shared') isConnected = false;
  });

  return client;
};

const getRedisClient = () => {
  if (!sharedClient && isRedisEnabled()) {
    sharedClient = createRedisClient('shared');
    sharedClient?.connect().catch((err) => {
      logger.warn(`Redis initial connect failed (running in fallback mode): ${err.message}`);
    });
  }
  return sharedClient;
};

const isRedisAvailable = () => isConnected;

const closeRedis = async () => {
  if (sharedClient) {
    try {
      await sharedClient.quit();
    } catch {
      sharedClient.disconnect();
    }
    sharedClient = null;
    isConnected = false;
  }
};

module.exports = {
  createRedisClient,
  getRedisClient,
  isRedisAvailable,
  isRedisEnabled,
  getActiveRedisConfig,
  closeRedis,
  getRedisOptions,
};
