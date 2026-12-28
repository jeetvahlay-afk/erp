const { createPgModel } = require('../db/pgModel');
const { breakRequests } = require('../db/schema');

module.exports = createPgModel('BreakRequest', breakRequests, {
  populateMap: {
    user: 'User',
    reviewedBy: 'User',
  },
  defaults: {
    status: 'Pending',
    isUsed: false,
  },
});
