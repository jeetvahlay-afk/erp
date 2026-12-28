const { createPgModel } = require('../db/pgModel');
const { expenses } = require('../db/schema');

module.exports = createPgModel('Expense', expenses, {
  populateMap: {
    user: 'User',
    resident: 'PgResident',
    createdBy: 'User',
  },
  defaults: {
    currency: 'INR',
    description: '',
    notes: '',
    receiptUrl: '',
    receiptName: '',
    receiptFile: null,
    user: null,
    resident: null,
    userName: '',
  },
});
