const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const env = require('./env');
const logger = require('../utils/logger');
const schema = require('../db/schema');

let pool = null;
let db = null;

const getPool = () => {
  if (!pool) {
    const useSsl = env.databaseSsl && env.databaseUrl && !/localhost|127\.0\.0\.1/.test(env.databaseUrl);
    const poolMax = Math.max(5, Number(process.env.DB_POOL_MAX) || 20);
    const poolMin = Math.max(0, Number(process.env.DB_POOL_MIN) || (env.isProduction ? 2 : 0));
    const statementTimeout = Math.max(1000, Number(process.env.DB_STATEMENT_TIMEOUT_MS) || 15000);
    pool = new Pool({
      connectionString: env.databaseUrl,
      max: poolMax,
      min: Math.min(poolMin, poolMax),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      statement_timeout: statementTimeout,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });

    pool.on('error', (err) => {
      logger.error('PostgreSQL pool error', { error: err.message });
    });
  }
  return pool;
};

const getDb = () => {
  if (!db) {
    db = drizzle(getPool(), { schema });
  }
  return db;
};

const connectDB = async () => {
  const activePool = getPool();
  const client = await activePool.connect();
  try {
    const result = await client.query('SELECT current_database() AS db_name');
    logger.info('PostgreSQL connected', {
      database: result.rows[0]?.db_name || 'postgres',
    });
  } finally {
    client.release();
  }
  return getDb();
};

const checkDBHealth = async () => {
  if (!env.databaseUrl) return 'disconnected';
  try {
    await getPool().query('SELECT 1');
    return 'connected';
  } catch {
    return 'disconnected';
  }
};

const closeDB = async () => {
  if (pool) {
    await pool.end();
    pool = null;
    db = null;
  }
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.getPool = getPool;
module.exports.getDb = getDb;
module.exports.checkDBHealth = checkDBHealth;
module.exports.closeDB = closeDB;
