const { createPgModel } = require('../db/pgModel');
const { leaves } = require('../db/schema');

module.exports = createPgModel('Leave', leaves, {
  populateMap: {
    user: 'User',
    reviewedBy: 'User',
  },
  defaults: {
    status: 'Pending',
  },
  preValidate: function validateDateRange() {
    if (this.startDate && this.endDate && new Date(this.endDate) < new Date(this.startDate)) {
      this.invalidate('endDate', 'End date must be on or after start date');
    }
  },
});
