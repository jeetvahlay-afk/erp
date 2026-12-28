const { createPgModel } = require('../db/pgModel');
const { payrolls } = require('../db/schema');

module.exports = createPgModel('Payroll', payrolls, {
  populateMap: {
    user: 'User',
    generatedBy: 'User',
  },
  defaults: {
    monthlyCtc: 0,
    ctcType: 'monthly',
    baseSalary: 0,
    allowances: { da: 0, housing: 0, conveyance: 0, medical: 0, special: 0 },
    deductions: { pf: 0, pt: 0, tax: 0, advance: 0 },
    unprorated: { basic: 0, da: 0, hra: 0, conveyance: 0, medical: 0, special: 0, gross: 0 },
    grossSalary: 0,
    salaryAfterDeductions: 0,
    prorateFactor: 1,
    attendance: { salaryDays: 30, presentDays: 30, leavesTaken: 0, allowedLeaves: 0, lopDays: 0 },
    emailed: false,
    netSalary: 0,
    paymentStatus: 'unpaid',
    paymentMethod: 'bank_transfer',
  },
});
