const mongoose = require('mongoose');

const expenseConfigSchema = new mongoose.Schema({
  kind: { type: String, enum: ['category', 'transaction_type'], required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  stream: {
    type: String,
    enum: ['vahlay_consulting', 'pg_expense', 'other_expense'],
    required: true,
    index: true,
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

expenseConfigSchema.index({ kind: 1, stream: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('ExpenseConfig', expenseConfigSchema);
