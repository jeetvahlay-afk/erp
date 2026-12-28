const { createPgModel } = require('../db/pgModel');
const { auditLogs } = require('../db/schema');

module.exports = createPgModel('AuditLog', auditLogs, {
  populateMap: { actor: 'User' },
});
