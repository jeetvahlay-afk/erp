const mongoose = require('mongoose');

const moneyField = { type: Number, default: 0, min: 0 };

const salaryStructureSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  monthlyCtc: moneyField,
  baseSalary: moneyField,
  da: moneyField,
  hra: moneyField,
  conveyance: moneyField,
  transportAllowance: moneyField,
  medical: moneyField,
  securityAllowance: moneyField,
  special: moneyField,
  otherAllowances: moneyField,
  pfDeduction: moneyField,
  ptDeduction: moneyField,
  taxDeduction: moneyField,
  securityDeposit: moneyField,
  otherDeductions: moneyField,
  enabledFields: { type: [String], default: undefined },
  customFields: {
    type: [
      {
        key: { type: String, required: true, trim: true, maxlength: 60 },
        label: { type: String, required: true, trim: true, maxlength: 80 },
        category: { type: String, enum: ['earning', 'deduction'], required: true },
        amount: moneyField,
        enabled: { type: Boolean, default: true },
      },
    ],
    default: [],
  },
  totalAllowance: moneyField,
  totalDeduction: moneyField,
  netSalary: moneyField,
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, optimisticConcurrency: true });

salaryStructureSchema.pre('validate', function calculateTotals() {
  this.totalAllowance =
    (this.da || 0)
    + (this.hra || 0)
    + (this.conveyance || 0)
    + (this.transportAllowance || 0)
    + (this.medical || 0)
    + (this.securityAllowance || 0)
    + (this.special || 0)
    + (this.otherAllowances || 0);
  this.totalDeduction =
    (this.pfDeduction || 0)
    + (this.ptDeduction || 0)
    + (this.taxDeduction || 0)
    + (this.securityDeposit || 0)
    + (this.otherDeductions || 0);
  this.netSalary = Math.max(0, (this.baseSalary || 0) + this.totalAllowance - this.totalDeduction);
});

module.exports = mongoose.model('SalaryStructure', salaryStructureSchema);
