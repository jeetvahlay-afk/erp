const mongoose = require('mongoose');
const { storedFileSchema } = require('./shared/storedFileSchema');

const expenseSchema = new mongoose.Schema({
  stream: {
    type: String,
    enum: ['vahlay_consulting', 'pg_expense', 'other_expense'],
    required: true,
    index: true,
  },
  date: { type: Date, required: true, index: true },
  category: { type: String, required: true, trim: true, maxlength: 120 },
  transactionType: { type: String, required: true, trim: true, maxlength: 120 },
  currency: { type: String, enum: ['INR', 'USD'], default: 'INR' },
  amount: { type: Number, required: true, min: 0 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  receiptUrl: { type: String, default: '' },
  receiptName: { type: String, default: '' },
  receiptFile: { type: storedFileSchema, default: null },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  resident: { type: mongoose.Schema.Types.ObjectId, ref: 'PgResident', default: null, index: true },
  userName: { type: String, trim: true, maxlength: 160, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

expenseSchema.index({ stream: 1, date: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
