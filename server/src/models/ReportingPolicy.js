const { createPgModel } = require('../db/pgModel');
const { reportingPolicies } = require('../db/schema');

module.exports = createPgModel('ReportingPolicy', reportingPolicies, {
  populateMap: {
    manager: 'User',
    updatedBy: 'User',
  },
  defaults: {
    agreementLimit: 3,
    isActive: true,
    notes: '',
    updatedBy: null,
  },
});
