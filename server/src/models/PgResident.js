const { createPgModel } = require('../db/pgModel');
const { pgResidents } = require('../db/schema');

module.exports = createPgModel('PgResident', pgResidents, {
  populateMap: { createdBy: 'User' },
  defaults: {
    phone: '',
    monthlyRent: 0,
    isFreeStay: false,
    securityDeposit: 0,
    noDepositRequired: false,
    emergencyContact: '',
    aadhaarUrl: '',
    aadhaarName: '',
    aadhaarFile: null,
    status: 'active',
  },
});
