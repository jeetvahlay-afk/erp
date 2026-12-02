const mongoose = require('mongoose');

const interactionSchema = new mongoose.Schema({
  type: { type: String, enum: ['call', 'email', 'meeting', 'note'], required: true },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  outcome: {
    type: String,
    enum: ['connected', 'no-answer', 'voicemail', 'follow-up', 'completed'],
    default: 'completed',
  },
  durationMinutes: { type: Number, min: 0, max: 1440, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now },
});

const crmLeadSchema = new mongoose.Schema({
  company: { type: String, required: true, trim: true, maxlength: 160, index: true },
  contactName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  industry: {
    type: String,
    required: true,
    enum: ['Construction & Architecture', 'Recruitment, Staffing & HR', 'Manufacturing & Industrial', 'Sales Calling'],
    index: true,
  },
  source: {
    type: String,
    enum: ['Direct', 'Referral', 'Website', 'Cold call', 'LinkedIn', 'Trade show', 'Other'],
    default: 'Direct',
  },
  stage: {
    type: String,
    enum: ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
    default: 'New',
    index: true,
  },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  expectedValue: { type: Number, min: 0, max: 100000000000, default: 0 },
  nextFollowUpAt: { type: Date, default: null, index: true },
  notes: { type: String, trim: true, maxlength: 3000, default: '' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  interactionHistory: { type: [interactionSchema], default: [] },
}, { timestamps: true, versionKey: false });

crmLeadSchema.index({ assignedTo: 1, stage: 1, nextFollowUpAt: 1 });
crmLeadSchema.index({ industry: 1, createdAt: -1 });

module.exports = mongoose.model('CRMLead', crmLeadSchema);
