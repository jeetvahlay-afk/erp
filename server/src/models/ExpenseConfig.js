const { createPgModel } = require('../db/pgModel');
const { expenseConfigs } = require('../db/schema');

module.exports = createPgModel('ExpenseConfig', expenseConfigs, {
  populateMap: { createdBy: 'User' },
});
