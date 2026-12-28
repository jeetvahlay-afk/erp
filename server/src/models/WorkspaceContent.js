const { createPgModel } = require('../db/pgModel');
const { workspaceContents } = require('../db/schema');

module.exports = createPgModel('WorkspaceContent', workspaceContents, {
  populateMap: {
    recipients: 'User',
    createdBy: 'User',
  },
  defaults: {
    recipients: [],
    startsAt: null,
    endsAt: null,
    isActive: true,
  },
});
