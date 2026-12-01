const mongoose = require('mongoose');
const { storedFileSchema } = require('./shared/storedFileSchema');

const pgResidentSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 40, default: '' },
  monthlyRent: { type: Number, default: 0, min: 0 },
  isFreeStay: { type: Boolean, default: false },
  securityDeposit: { type: Number, default: 0, min: 0 },
  noDepositRequired: { type: Boolean, default: false },
  emergencyContact: { type: String, trim: true, maxlength: 240, default: '' },
  aadhaarUrl: { type: String, default: '' },
  aadhaarName: { type: String, default: '' },
  aadhaarFile: { type: storedFileSchema, default: null },
  status: { type: String, enum: ['active', 'vacated'], default: 'active', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('PgResident', pgResidentSchema);
