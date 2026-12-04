const mongoose = require('mongoose');
const { storedFileSchema } = require('./shared/storedFileSchema');

const pgPaymentSchema = new mongoose.Schema({
  resident: { type: mongoose.Schema.Types.ObjectId, ref: 'PgResident', required: true, index: true },
  paymentType: {
    type: String,
    enum: ['Monthly Rent', 'Security Deposit', 'Other'],
    default: 'Monthly Rent',
  },
  paymentDate: { type: Date, required: true, index: true },
  amount: { type: Number, required: true, min: 0 },
  paymentStatus: { type: String, enum: ['Done', 'Pending'], default: 'Done', index: true },
  periodDescription: { type: String, trim: true, maxlength: 200, default: '' },
  paymentMethod: { type: String, required: true, trim: true, maxlength: 100 },
  receiptUrl: { type: String, default: '' },
  receiptName: { type: String, default: '' },
  receiptFile: { type: storedFileSchema, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('PgPayment', pgPaymentSchema);
