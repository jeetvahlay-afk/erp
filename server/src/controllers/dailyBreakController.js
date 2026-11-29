const crypto = require('crypto');
const DailySchedule = require('../models/DailySchedule');
const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { isIsoDate, getISTComponents } = require('../utils/date');
const { writeAuditLog } = require('../services/auditService');

const normalizeBreaks = (breaks) => {
  validators.ensure(Array.isArray(breaks), 'breaks must be an array', 'breaks');
  validators.ensure(breaks.length <= 20, 'A schedule cannot contain more than 20 breaks', 'breaks');
  return breaks.map((item, index) => {
    const duration = item.duration !== undefined && item.duration !== null && item.duration !== ''
      ? Number(item.duration)
      : undefined;
    if (duration !== undefined) {
      validators.ensure(Number.isFinite(duration) && duration >= 1 && duration <= 240, `breaks[${index}].duration must be between 1 and 240 minutes`, 'breaks');
    } else {
      validators.requiredString(item.fromTime, `breaks[${index}].fromTime`);
      validators.requiredString(item.toTime, `breaks[${index}].toTime`);
    }
    return {
      id: String(item.id || crypto.randomUUID()),
      breakType: validators.requiredString(item.breakType, `breaks[${index}].breakType`, { max: 120 }),
      shiftId: item.shiftId ? String(item.shiftId).trim() : '',
      shiftName: item.shiftName ? String(item.shiftName).trim() : '',
      ...(duration !== undefined ? { duration } : {}),
      ...(item.fromTime ? { fromTime: item.fromTime } : {}),
      ...(item.toTime ? { toTime: item.toTime } : {}),
    };
  });
};

const filterBreaksForShift = (breaks, userShift, shiftsList = []) => {
  if (!userShift) return breaks;
  const rawShift = String(userShift).trim();
  const matchedShift = shiftsList.find(
    (s) => String(s.id) === rawShift || String(s._id) === rawShift || String(s.shiftName || s.name || '').toLowerCase() === rawShift.toLowerCase()
  );
  const shiftIds = new Set([rawShift.toLowerCase()]);
  if (matchedShift) {
    if (matchedShift.id) shiftIds.add(String(matchedShift.id).toLowerCase());
    if (matchedShift._id) shiftIds.add(String(matchedShift._id).toLowerCase());
    if (matchedShift.shiftName || matchedShift.name) shiftIds.add(String(matchedShift.shiftName || matchedShift.name).toLowerCase());
  }
  return breaks.filter((item) => {
    const itemShiftId = String(item.shiftId || '').trim().toLowerCase();
    const itemShiftName = String(item.shiftName || '').trim().toLowerCase();
    if (!itemShiftId && (!itemShiftName || itemShiftName === 'all shifts')) return true;
    if (itemShiftId === 'all') return true;
    return shiftIds.has(itemShiftId) || (itemShiftName && shiftIds.has(itemShiftName));
  });
};

const getDailyBreaks = asyncHandler(async (req, res) => {
  if (!isIsoDate(req.query.date)) throw new AppError('A valid date is required (YYYY-MM-DD)', 400, 'INVALID_DATE');
  const dailySchedule = await DailySchedule.findOne({ dateText: req.query.date }).lean();
  if (dailySchedule) {
    return res.json({ isCustom: true, breaks: dailySchedule.breaks || [] });
  }

  const [globalBreaks, shiftsDoc] = await Promise.all([
    Settings.findOne({ type: 'breaks' }).lean(),
    req.query.forUser === '1' && req.user?.shift ? Settings.findOne({ type: 'shifts' }).lean() : Promise.resolve(null),
  ]);
  let resolvedBreaks = Array.isArray(globalBreaks?.config) ? globalBreaks.config : [];
  if (req.query.forUser === '1' && req.user?.shift) {
    const shiftsList = Array.isArray(shiftsDoc?.config) ? shiftsDoc.config : [];
    resolvedBreaks = filterBreaksForShift(resolvedBreaks, req.user.shift, shiftsList);
  }
  return res.json({ isCustom: false, breaks: resolvedBreaks });
});

const setDailyBreaks = asyncHandler(async (req, res) => {
  if (!isIsoDate(req.body.date)) throw new AppError('A valid date is required (YYYY-MM-DD)', 400, 'INVALID_DATE');
  const breaks = normalizeBreaks(req.body.breaks);
  const schedule = await DailySchedule.findOneAndUpdate(
    { dateText: req.body.date },
    { $set: { breaks, updatedBy: req.user._id } },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog(req, 'break_schedule.updated', 'DailySchedule', schedule._id, { date: req.body.date, breakCount: breaks.length });
  res.json({ message: 'Daily break schedule updated successfully', schedule });
});

const resetDailyBreaks = asyncHandler(async (req, res) => {
  if (!isIsoDate(req.query.date)) throw new AppError('A valid date is required (YYYY-MM-DD)', 400, 'INVALID_DATE');
  const deleted = await DailySchedule.findOneAndDelete({ dateText: req.query.date });
  if (deleted) await writeAuditLog(req, 'break_schedule.reset', 'DailySchedule', deleted._id, { date: req.query.date });
  res.json({ message: 'Reverted to global break configuration' });
});

module.exports = { getDailyBreaks, setDailyBreaks, resetDailyBreaks };
