const { createPgModel } = require('../db/pgModel');
const { workReports } = require('../db/schema');

module.exports = createPgModel('WorkReport', workReports, {
  populateMap: { user: 'User' },
  defaults: {
    blockers: '',
    nextPlan: '',
  },
});
