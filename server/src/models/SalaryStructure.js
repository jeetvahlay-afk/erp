const mongoose = require('mongoose');

const moneyField = { type: Number, default: 0, min: 0 };

const salaryStructureSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  monthlyCtc: moneyField,
  ctcType: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
  baseSalary: moneyField,
  da: moneyField,
  hra: moneyField,
  conveyance: moneyField,
  medical: moneyField,
  special: moneyField,
  pfDeduction: moneyField,
  ptDeduction: moneyField,
  taxDeduction: moneyField,
  advance: moneyField,
  salaryDays: { type: Number, default: 30, min: 0, max: 31 },
  officeLocation: { type: String, trim: true, maxlength: 120 },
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
    + (this.medical || 0)
    + (this.special || 0);
  this.totalDeduction =
    (this.pfDeduction || 0)
    + (this.ptDeduction || 0)
    + (this.taxDeduction || 0);
  const salaryAfterDed = Math.max(0, (this.baseSalary || 0) + this.totalAllowance - this.totalDeduction);
  this.netSalary = Math.max(0, salaryAfterDed - (this.advance || 0));
});

module.exports = mongoose.model('SalaryStructure', salaryStructureSchema);
