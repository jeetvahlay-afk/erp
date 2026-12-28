const { createPgModel } = require('../db/pgModel');
const { dailySchedules } = require('../db/schema');

module.exports = createPgModel('DailySchedule', dailySchedules, {
  populateMap: { updatedBy: 'User' },
  defaults: { breaks: [] },
});
