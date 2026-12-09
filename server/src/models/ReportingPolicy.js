const mongoose = require('mongoose');

const reportingPolicySchema = new mongoose.Schema(
  {
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    agreementLimit: {
      type: Number,
      required: true,
      min: 0,
      max: 10,
      default: 3,
    },
    allowedTemplateIds: {
      type: [String],
      default: undefined,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'reporting_policies',
    timestamps: true,
  }
);

module.exports = mongoose.model('ReportingPolicy', reportingPolicySchema);
