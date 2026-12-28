const { createPgModel } = require('../db/pgModel');
const { notifications } = require('../db/schema');

module.exports = createPgModel('Notification', notifications, {
  populateMap: {
    recipient: 'User',
    createdBy: 'User',
  },
  defaults: {
    type: 'info',
    link: '',
    readAt: null,
    createdBy: null,
    expiresAt: null,
  },
});
