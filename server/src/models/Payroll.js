const mongoose = require('mongoose');

const payrollSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/, index: true },
  monthlyCtc: { type: Number, default: 0, min: 0 },
  ctcType: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
  ctcSource: { type: String, trim: true, maxlength: 60 },
  baseSalary: { type: Number, required: true, default: 0, min: 0 },
  allowances: {
    da: { type: Number, default: 0, min: 0 },
    housing: { type: Number, default: 0, min: 0 },
    conveyance: { type: Number, default: 0, min: 0 },
    medical: { type: Number, default: 0, min: 0 },
    special: { type: Number, default: 0, min: 0 },
  },
  deductions: {
    pf: { type: Number, default: 0, min: 0 },
    pt: { type: Number, default: 0, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    advance: { type: Number, default: 0, min: 0 },
  },
  unprorated: {
    basic: { type: Number, default: 0, min: 0 },
    da: { type: Number, default: 0, min: 0 },
    hra: { type: Number, default: 0, min: 0 },
    conveyance: { type: Number, default: 0, min: 0 },
    medical: { type: Number, default: 0, min: 0 },
    special: { type: Number, default: 0, min: 0 },
    gross: { type: Number, default: 0, min: 0 },
  },
  grossSalary: { type: Number, default: 0, min: 0 },
  salaryAfterDeductions: { type: Number, default: 0, min: 0 },
  prorateFactor: { type: Number, default: 1, min: 0 },
  attendance: {
    salaryDays: { type: Number, default: 30, min: 0 },
    presentDays: { type: Number, default: 30, min: 0 },
    leavesTaken: { type: Number, default: 0, min: 0 },
    allowedLeaves: { type: Number, default: 0, min: 0 },
    lopDays: { type: Number, default: 0, min: 0 },
  },
  empPan: { type: String, trim: true, uppercase: true, maxlength: 20 },
  empNameOverride: { type: String, trim: true, maxlength: 120 },
  empDesignationOverride: { type: String, trim: true, maxlength: 120 },
  empOfficeLocation: { type: String, trim: true, maxlength: 120 },
  netPayInWords: { type: String, trim: true, maxlength: 300 },
  emailed: { type: Boolean, default: false },
  emailedAt: { type: Date },
  netSalary: { type: Number, required: true, min: 0 },
  paymentStatus: { type: String, enum: ['unpaid', 'paid', 'processing'], default: 'unpaid', index: true },
  paymentDate: { type: Date },
  paymentMethod: { type: String, enum: ['bank_transfer', 'cash', 'check', 'other'], default: 'bank_transfer' },
  referenceNumber: { type: String, trim: true, maxlength: 120 },
  generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, optimisticConcurrency: true });

payrollSchema.index({ user: 1, month: 1 }, { unique: true });
payrollSchema.index({ month: 1, paymentStatus: 1 });

module.exports = mongoose.model('Payroll', payrollSchema);
