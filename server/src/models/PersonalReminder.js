const mongoose = require('mongoose');

const personalReminderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    remindAt: { type: Date, required: true, index: true },
    reason: { type: String, trim: true, maxlength: 200, default: '' },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    status: {
      type: String,
      enum: ['pending', 'dismissed'],
      default: 'pending',
      index: true,
    },
    dismissedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

personalReminderSchema.index({ user: 1, status: 1, remindAt: 1 });

module.exports = mongoose.model('PersonalReminder', personalReminderSchema);
