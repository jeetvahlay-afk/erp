const PersonalReminder = require('../models/PersonalReminder');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');

const parseRemindAt = (body = {}) => {
  if (body.remindAt) {
    const parsed = new Date(body.remindAt);
    validators.ensure(!Number.isNaN(parsed.getTime()), 'A valid reminder date and time is required', 'remindAt');
    return parsed;
  }

  const datePart = validators.requiredString(body.date, 'date', { max: 20 });
  const timePart = validators.requiredString(body.time, 'time', { max: 20 });
  validators.ensure(/^\d{4}-\d{2}-\d{2}$/.test(datePart), 'Date must be in YYYY-MM-DD format', 'date');
  validators.ensure(/^\d{2}:\d{2}(:\d{2})?$/.test(timePart), 'Time must be in HH:mm format', 'time');

  const tzOffsetMinutes = Number(body.tzOffsetMinutes);
  if (Number.isFinite(tzOffsetMinutes) && Math.abs(tzOffsetMinutes) <= 840) {
    const [year, month, day] = datePart.split('-').map(Number);
    const [hours, minutes, seconds = 0] = timePart.split(':').map(Number);
    const utcMs = Date.UTC(year, month - 1, day, hours, minutes, seconds) + tzOffsetMinutes * 60 * 1000;
    const parsed = new Date(utcMs);
    validators.ensure(!Number.isNaN(parsed.getTime()), 'Invalid reminder date and time', 'remindAt');
    return parsed;
  }

  const parsed = new Date(`${datePart}T${timePart}`);
  validators.ensure(!Number.isNaN(parsed.getTime()), 'Invalid reminder date and time', 'remindAt');
  return parsed;
};

const getMyReminders = asyncHandler(async (req, res) => {
  const query = { user: req.user._id };
  if (req.query.status && ['pending', 'dismissed'].includes(String(req.query.status))) {
    query.status = String(req.query.status);
  }

  const now = new Date();
  const [items, pendingCount, dueCount] = await Promise.all([
    PersonalReminder.find(query).sort({ status: 1, remindAt: 1, createdAt: -1 }).limit(100).lean(),
    PersonalReminder.countDocuments({ user: req.user._id, status: 'pending' }),
    PersonalReminder.countDocuments({ user: req.user._id, status: 'pending', remindAt: { $lte: now } }),
  ]);

  res.json({ items, pendingCount, dueCount });
});

const getDueReminders = asyncHandler(async (req, res) => {
  const now = new Date();
  const [dueItems, pendingCount] = await Promise.all([
    PersonalReminder.find({
      user: req.user._id,
      status: 'pending',
      remindAt: { $lte: now },
    })
      .sort({ remindAt: 1 })
      .limit(20)
      .lean(),
    PersonalReminder.countDocuments({ user: req.user._id, status: 'pending' }),
  ]);

  res.json({ items: dueItems, pendingCount });
});

const createReminder = asyncHandler(async (req, res) => {
  const remindAt = parseRemindAt(req.body);
  const reason = validators.requiredString(req.body.reason ?? req.body.title, 'reason', { min: 2, max: 200 });
  const description = validators.optionalString(req.body.description, 'description', { max: 1000 }) || '';

  const reminder = await PersonalReminder.create({
    user: req.user._id,
    remindAt,
    reason,
    description,
    status: 'pending',
  });

  res.status(201).json(reminder);
});

const dismissReminder = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'reminder id');
  const reminder = await PersonalReminder.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { status: 'dismissed', dismissedAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();

  if (!reminder) throw new AppError('Reminder not found', 404, 'REMINDER_NOT_FOUND');
  res.json(reminder);
});

const snoozeReminder = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'reminder id');
  const minutesRaw = Number(req.body?.minutes ?? 10);
  const minutes = Number.isFinite(minutesRaw) ? Math.min(Math.max(minutesRaw, 1), 1440) : 10;
  const nextRemindAt = new Date(Date.now() + minutes * 60 * 1000);

  const reminder = await PersonalReminder.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { remindAt: nextRemindAt, status: 'pending', dismissedAt: null } },
    { returnDocument: 'after' }
  ).lean();

  if (!reminder) throw new AppError('Reminder not found', 404, 'REMINDER_NOT_FOUND');
  res.json(reminder);
});

const deleteReminder = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'reminder id');
  const deleted = await PersonalReminder.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!deleted) throw new AppError('Reminder not found', 404, 'REMINDER_NOT_FOUND');
  res.status(204).send();
});

module.exports = {
  getMyReminders,
  getDueReminders,
  createReminder,
  dismissReminder,
  snoozeReminder,
  deleteReminder,
};
