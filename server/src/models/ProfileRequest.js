const { createPgModel } = require('../db/pgModel');
const { profileRequests } = require('../db/schema');

module.exports = createPgModel('ProfileRequest', profileRequests, {
  populateMap: {
    user: 'User',
    reviewedBy: 'User',
  },
  defaults: {
    status: 'pending',
  },
});
