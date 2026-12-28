const http = require('http');
const cluster = require('cluster');
const os = require('os');
const env = require('./config/env');
const { connectDB, closeDB } = require('./config/db');
const { loadRuntimeConfig } = require('./services/runtimeConfigService');
const { closeRedis } = require('./config/redis');
const { initWorkers, closeWorkers } = require('./workers');
const app = require('./app');
const logger = require('./utils/logger');

let server;
let isShuttingDown = false;

const shutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Shutdown initiated', { signal });

  const forceExit = setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 5000);
  forceExit.unref();

  try {
    if (server && server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  } catch (err) {
    logger.error('Error closing HTTP server during shutdown', { error: err.message });
  }

  try {
    await closeWorkers();
    await closeRedis();
  } catch (err) {
    logger.warn('Error closing workers/Redis during shutdown', { error: err.message });
  }

  try {
    await closeDB();
  } catch (err) {
    logger.warn('Error closing PostgreSQL connection during shutdown', { error: err.message });
  }

  clearTimeout(forceExit);
  process.exit(exitCode);
};

const isClusterEnabled = process.env.ENABLE_CLUSTER === 'true' && env.nodeEnv !== 'test';

const start = async () => {
  if (isClusterEnabled && cluster.isPrimary) {
    const requestedWorkers = Number(process.env.CLUSTER_WORKERS);
    const workerCount = Number.isInteger(requestedWorkers) && requestedWorkers > 0
      ? requestedWorkers
      : Math.max(2, Math.min(os.cpus().length, 4));

    await connectDB();
    await loadRuntimeConfig();
    await initWorkers();

    logger.info('ERP API primary starting cluster workers', { workers: workerCount, port: env.port });
    for (let i = 0; i < workerCount; i += 1) {
      cluster.fork();
    }

    cluster.on('exit', (worker, code, signal) => {
      if (isShuttingDown) return;
      logger.warn('Cluster worker exited; respawning', { pid: worker.process.pid, code, signal });
      cluster.fork();
    });
    return;
  }

  await connectDB();
  await loadRuntimeConfig();
  if (!isClusterEnabled) {
    await initWorkers();
  }
  server = http.createServer(app);
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = 30000;

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${env.port} is already in use by another process!`, {
        code: error.code,
        port: env.port,
        hint: `Another instance of the ERP API or another application is using port ${env.port}. Please stop that process or change PORT in server/.env.`,
      });
    } else {
      logger.error('HTTP server encountered an error', { error: error.stack || error.message });
    }
    process.exit(1);
  });

  server.listen(env.port, () => logger.info('ERP API started', { port: env.port, environment: env.nodeEnv }));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Clean reload handling for nodemon
process.once('SIGUSR2', async () => {
  if (server && server.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  process.kill(process.pid, 'SIGUSR2');
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection caught', { reason: reason?.stack || String(reason) });
  // Do not kill the entire server process on non-critical unhandled rejections during runtime
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.stack });
  shutdown('uncaughtException', 1);
});

start().catch((error) => {
  logger.error('Failed to start ERP API', { error: error.stack });
  process.exit(1);
});
