const { createPgModel } = require('../db/pgModel');
const { chatConversations } = require('../db/schema');

module.exports = createPgModel('ChatConversation', chatConversations, {
  populateMap: {
    members: 'User',
    admins: 'User',
    createdBy: 'User',
  },
  defaults: {
    name: '',
    members: [],
    admins: [],
  },
});
