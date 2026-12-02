process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-with-at-least-32-chars';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Settings = require('../src/models/Settings');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const Role = require('../src/models/Role');
const env = require('../src/config/env');
const { closeWorkers } = require('../src/workers');
const { transformSensitive, MASK } = require('../src/utils/crypto');
const {
  DEFAULT_PERFORMANCE,
  normalizeRuntimeConfig,
  loadRuntimeConfig,
  getRuntimeConfig,
  setCachedRuntimeConfig,
} = require('../src/services/runtimeConfigService');
const settingsController = require('../src/controllers/settingsController');
const authController = require('../src/controllers/authController');

const invokeHandler = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      cookies: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      cookie(name, value, opts) {
        this.cookies[name] = { value, opts };
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body, cookies: this.cookies });
        return this;
      },
    };
    Promise.resolve(handler(req, res, (err) => (err ? reject(err) : resolve({ statusCode: res.statusCode })))).catch(reject);
  });

const withConnectedMongoose = async (t, fn) => {
  const originalDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1,
  });
  try {
    return await fn(t);
  } finally {
    if (originalDesc) {
      Object.defineProperty(mongoose.connection, 'readyState', originalDesc);
    } else {
      delete mongoose.connection.readyState;
    }
  }
};

test('normalizeRuntimeConfig clamps out-of-range Redis port and performance values', () => {
  const normalized = normalizeRuntimeConfig({
    redis: {
      enabled: true,
      redisUrl: '  redis://user:pass@localhost:6380  ',
      host: '  redis.internal  ',
      port: 99999,
      password: 'secret',
    },
    performance: {
      searchDebounceMs: -50,
      actionThrottleMs: 25000,
      liveRefreshIntervalMs: 500,
      cacheTtlSeconds: 99999,
    },
  });

  assert.deepEqual(normalized, {
    redis: {
      enabled: true,
      redisUrl: 'redis://user:pass@localhost:6380',
      host: 'redis.internal',
      port: 65535,
      password: 'secret',
    },
    performance: {
      searchDebounceMs: 0,
      actionThrottleMs: 10000,
      liveRefreshIntervalMs: 2000,
      cacheTtlSeconds: 3600,
    },
  });

  setCachedRuntimeConfig({});
});

test('loadRuntimeConfig decrypts stored runtime settings and seeds defaults when absent', async (t) => {
  await withConnectedMongoose(t, async () => {
    const encryptedDoc = transformSensitive(
      {
        redis: {
          enabled: true,
          redisUrl: 'redis://default:topsecret@cache.internal:6379',
          host: 'cache.internal',
          port: 6379,
          password: 'redis-password',
        },
        performance: {
          searchDebounceMs: 400,
          actionThrottleMs: 1500,
          liveRefreshIntervalMs: 15000,
          cacheTtlSeconds: 120,
        },
      },
      'encrypt',
    );

    t.mock.method(Settings, 'findOne', () => ({
      lean: async () => ({ type: 'runtime', config: encryptedDoc }),
    }));

    const loaded = await loadRuntimeConfig();
    assert.equal(loaded.redis.enabled, true);
    assert.equal(loaded.redis.redisUrl, 'redis://default:topsecret@cache.internal:6379');
    assert.equal(loaded.redis.password, 'redis-password');
    assert.deepEqual(loaded.performance, {
      searchDebounceMs: 400,
      actionThrottleMs: 1500,
      liveRefreshIntervalMs: 15000,
      cacheTtlSeconds: 120,
    });

    let seededUpsert = null;
    t.mock.method(Settings, 'findOne', () => ({
      lean: async () => null,
    }));
    t.mock.method(Settings, 'findOneAndUpdate', async (filter, update) => {
      seededUpsert = { filter, update };
      return { type: 'runtime', config: update.$setOnInsert.config };
    });

    const seeded = await loadRuntimeConfig();
    assert.deepEqual(seededUpsert.filter, { type: 'runtime' });
    assert.deepEqual(seeded.performance, DEFAULT_PERFORMANCE);

    setCachedRuntimeConfig({});
  });
});

test('settingsController.getClientRuntimeSettings returns cached/DB performance settings', async () => {
  setCachedRuntimeConfig({
    performance: {
      searchDebounceMs: 320,
      actionThrottleMs: 1200,
      liveRefreshIntervalMs: 10000,
      cacheTtlSeconds: 90,
    },
  });

  const { statusCode, body } = await invokeHandler(settingsController.getClientRuntimeSettings, {});
  assert.equal(statusCode, 200);
  assert.deepEqual(body, {
    searchDebounceMs: 320,
    actionThrottleMs: 1200,
    liveRefreshIntervalMs: 10000,
    cacheTtlSeconds: 90,
  });

  setCachedRuntimeConfig({});
});

test('settingsController.updateSettings preserves masked Redis secrets and updates runtime cache', async (t) => {
  const existingEncrypted = transformSensitive(
    {
      redis: {
        enabled: false,
        redisUrl: 'redis://default:origpass@redis.example.com:6379',
        host: 'redis.example.com',
        port: 6379,
        password: 'orig-secret-password',
      },
      performance: {
        searchDebounceMs: 250,
        actionThrottleMs: 1000,
        liveRefreshIntervalMs: 12000,
        cacheTtlSeconds: 60,
      },
    },
    'encrypt',
  );

  t.mock.method(Settings, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    type: 'runtime',
    config: existingEncrypted,
  }));

  let savedEncrypted = null;
  t.mock.method(Settings, 'findOneAndUpdate', async (_filter, update) => {
    savedEncrypted = update.$set.config;
    return {
      _id: new mongoose.Types.ObjectId(),
      type: 'runtime',
      config: savedEncrypted,
    };
  });
  t.mock.method(AuditLog, 'create', async () => ({}));

  const { statusCode, body } = await invokeHandler(settingsController.updateSettings, {
    params: { type: 'runtime' },
    user: { _id: new mongoose.Types.ObjectId() },
    ip: '127.0.0.1',
    get: () => 'test-agent',
    body: {
      redis: {
        enabled: true,
        redisUrl: MASK,
        host: 'redis.updated.internal',
        port: 6380,
        password: MASK,
      },
      performance: {
        searchDebounceMs: 450,
        actionThrottleMs: 1800,
        liveRefreshIntervalMs: 20000,
        cacheTtlSeconds: 180,
      },
    },
  });

  assert.equal(statusCode, 200);
  assert.equal(body.config.redis.redisUrl, MASK);
  assert.equal(body.config.redis.password, MASK);
  assert.equal(body.config.redis.host, 'redis.updated.internal');
  assert.equal(body.config.redis.port, 6380);
  assert.equal(body.config.redis.enabled, true);

  const decryptedSaved = transformSensitive(savedEncrypted, 'decrypt');
  assert.equal(decryptedSaved.redis.redisUrl, 'redis://default:origpass@redis.example.com:6379');
  assert.equal(decryptedSaved.redis.password, 'orig-secret-password');
  assert.equal(getRuntimeConfig().redis.password, 'orig-secret-password');
  assert.equal(getRuntimeConfig().performance.searchDebounceMs, 450);

  setCachedRuntimeConfig({});
  await closeWorkers();
});

test('authController.loginUser returns token and csrfToken alongside cookies for cross-origin sessions', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const fakeUser = {
    _id: userId,
    name: 'Test Employee',
    username: 'test.emp',
    email: 'test.emp@erp.local',
    role: 'Employee',
    department: 'Engineering',
    isActive: true,
    tokenVersion: 1,
    allowedRoutes: ['/dashboard/employee'],
    isLocked: () => false,
    matchPassword: async () => true,
    recordSuccessfulLogin: async () => {},
    toObject() {
      return { ...this };
    },
    toJSON() {
      return {
        _id: this._id,
        name: this.name,
        username: this.username,
        email: this.email,
        role: this.role,
        department: this.department,
        allowedRoutes: this.allowedRoutes,
      };
    },
  };

  t.mock.method(User, 'findOne', () => ({
    select: async () => fakeUser,
  }));
  t.mock.method(Role, 'findOne', () => ({
    select: () => ({
      lean: async () => ({
        allowedRoutes: ['/dashboard/employee'],
        permissions: [],
        dataScope: 'self',
      }),
    }),
  }));

  const { statusCode, body, cookies } = await invokeHandler(authController.loginUser, {
    body: { username: 'test.emp', password: 'Password@123' },
  });

  assert.equal(statusCode, 200);
  assert.equal(typeof body.token, 'string');
  assert.ok(body.token.length > 20);
  assert.equal(typeof body.csrfToken, 'string');
  assert.ok(body.csrfToken.length > 20);
  assert.ok(cookies[env.sessionCookieName]?.value);
  assert.equal(cookies[env.csrfCookieName]?.value, body.csrfToken);
});
