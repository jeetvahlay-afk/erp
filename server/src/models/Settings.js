const { createPgModel } = require('../db/pgModel');
const { settings } = require('../db/schema');

module.exports = createPgModel('Settings', settings, {
  populateMap: { updatedBy: 'User' },
});
