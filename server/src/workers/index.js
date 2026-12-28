const { checkDBHealth } = require('../config/db');
const { createEmailWorker, getEmailWorker } = require('./emailWorker');
const { createSchedulerWorker, getSchedulerWorker } = require('./schedulerWorker');
const { setupRepeatableJobs } = require('../queues/schedulerQueue');
const { isRedisEnabled, closeRedis } = require('../config/redis');
const {
  checkTrainingDay8Milestones,
  checkProbation3MonthMilestones,
  checkSixMonthReportMilestones,
} = require('../services/trainingMilestoneService');
const logger = require('../utils/logger');

let initialized = false;
let fallbackInterval = null;

const runMilestonesSafely = async () => {
  if ((await checkDBHealth()) !== 'connected') return;
  await checkTrainingDay8Milestones();
  await checkProbation3MonthMilestones();
  await checkSixMonthReportMilestones();
};

const initWorkers = async () => {
  if (initialized) return;
  initialized = true;

  if (!isRedisEnabled()) {
    // Run training & probation milestone checks even without Redis
    runMilestonesSafely().catch((err) => {
      logger.warn(`Milestone check warning: ${err.message}`);
    });
    fallbackInterval = setInterval(() => {
      runMilestonesSafely().catch((err) => {
        logger.warn(`Scheduled milestone check warning: ${err.message}`);
      });
    }, 5 * 60 * 1000);
    fallbackInterval.unref();
    logger.info('In-process milestone scheduler started (5m interval)');
    return;
  }

  try {
    createEmailWorker();
    createSchedulerWorker();
    await setupRepeatableJobs();
    logger.info('Background BullMQ workers & repeatable scheduler initialized');
  } catch (err) {
    logger.warn(`Background worker initialization warning: ${err.message}`);
  }
};

const closeWorkers = async () => {
  if (fallbackInterval) {
    clearInterval(fallbackInterval);
    fallbackInterval = null;
  }
  const emailWorker = getEmailWorker();
  const schedulerWorker = getSchedulerWorker();

  await Promise.allSettled([
    emailWorker ? emailWorker.close() : Promise.resolve(),
    schedulerWorker ? schedulerWorker.close() : Promise.resolve(),
  ]);

  logger.info('BullMQ workers shutdown cleanly');
};

const reloadWorkers = async () => {
  initialized = false;
  await closeWorkers();
  await closeRedis();
  await initWorkers();
};

module.exports = {
  initWorkers,
  closeWorkers,
  reloadWorkers,
};
