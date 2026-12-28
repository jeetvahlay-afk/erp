const { createPgModel } = require('../db/pgModel');
const { chatMessages } = require('../db/schema');

module.exports = createPgModel('ChatMessage', chatMessages, {
  populateMap: {
    conversation: 'ChatConversation',
    sender: 'User',
    replyTo: 'ChatMessage',
    forwardedFrom: 'ChatMessage',
  },
  defaults: {
    body: '',
    type: 'text',
    fileUrl: '',
    fileName: '',
    fileMime: '',
    replyTo: null,
    forwardedFrom: null,
    reactions: [],
    deletedAt: null,
  },
});
