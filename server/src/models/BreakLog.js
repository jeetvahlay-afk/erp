const { createPgModel } = require('../db/pgModel');
const { breakLogs } = require('../db/schema');

module.exports = createPgModel('BreakLog', breakLogs, {
  populateMap: {
    user: 'User',
    sourceRequest: 'BreakRequest',
  },
  defaults: {
    actualDuration: 0,
    isExceeded: false,
    exceededDuration: 0,
    status: 'Ongoing',
  },
});
