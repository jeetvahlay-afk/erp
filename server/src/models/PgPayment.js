const { createPgModel } = require('../db/pgModel');
const { pgPayments } = require('../db/schema');

module.exports = createPgModel('PgPayment', pgPayments, {
  populateMap: {
    resident: 'PgResident',
    createdBy: 'User',
  },
  defaults: {
    paymentType: 'Monthly Rent',
    paymentStatus: 'Done',
    periodDescription: '',
    receiptUrl: '',
    receiptName: '',
    receiptFile: null,
  },
});
