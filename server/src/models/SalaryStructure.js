const { createPgModel } = require('../db/pgModel');
const { salaryStructures } = require('../db/schema');

module.exports = createPgModel('SalaryStructure', salaryStructures, {
  populateMap: {
    user: 'User',
    updatedBy: 'User',
  },
  defaults: {
    monthlyCtc: 0,
    ctcType: 'monthly',
    baseSalary: 0,
    da: 0,
    hra: 0,
    conveyance: 0,
    medical: 0,
    special: 0,
    pfDeduction: 0,
    ptDeduction: 0,
    taxDeduction: 0,
    advance: 0,
    salaryDays: 30,
    totalAllowance: 0,
    totalDeduction: 0,
    netSalary: 0,
  },
  preValidate: function calculateTotals() {
    this.totalAllowance =
      (this.da || 0)
      + (this.hra || 0)
      + (this.conveyance || 0)
      + (this.medical || 0)
      + (this.special || 0);
    this.totalDeduction =
      (this.pfDeduction || 0)
      + (this.ptDeduction || 0)
      + (this.taxDeduction || 0);
    const salaryAfterDed = Math.max(0, (this.baseSalary || 0) + this.totalAllowance - this.totalDeduction);
    this.netSalary = Math.max(0, salaryAfterDed - (this.advance || 0));
  },
});
