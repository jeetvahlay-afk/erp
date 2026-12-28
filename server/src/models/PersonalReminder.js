const { createPgModel } = require('../db/pgModel');
const { personalReminders } = require('../db/schema');

module.exports = createPgModel('PersonalReminder', personalReminders, {
  populateMap: { user: 'User' },
  defaults: {
    reason: '',
    description: '',
    status: 'pending',
    dismissedAt: null,
  },
});
