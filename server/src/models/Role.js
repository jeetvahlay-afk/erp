const { createPgModel } = require('../db/pgModel');
const { roles } = require('../db/schema');

module.exports = createPgModel('Role', roles, {
  defaults: {
    permissions: [],
    allowedRoutes: [],
    dataScope: 'all',
    isSystem: false,
    isActive: true,
  },
});
