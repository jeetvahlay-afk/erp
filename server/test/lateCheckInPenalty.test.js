const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-with-at-least-thirty-two-characters';

const Attendance = require('../src/models/Attendance');
const BreakLog = require('../src/models/BreakLog');
const Notification = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const Settings = require('../src/models/Settings');
const User = require('../src/models/User');
const { resolveShiftDetails, getShiftStatus, punchInOut } = require('../src/controllers/attendanceController');
const { getISTComponents } = require('../src/utils/date');

test('Attendance model: 3rd late penalty cuts 4.5 hours and sets status to Half Day', async () => {
  const loginTime = new Date('2026-11-21T09:30:00Z');
  const logoutTime = new Date('2026-11-21T18:30:00Z'); // 9 hours gross

  const attendance = new Attendance({
    user: new mongoose.Types.ObjectId(),
    date: new Date('2026-11-21T00:00:00Z'),
    loginTime,
    logoutTime,
    isLateCheckIn: true,
    lateMinutes: 15,
    isLatePenalty: true,
    penaltyDeductionHours: 4.5,
  });

  await attendance.validate();

  assert.equal(attendance.grossHours, 9);
  assert.equal(attendance.totalHours, 4.5); // 9 - 4.5
  assert.equal(attendance.status, 'Half Day');
});

test('Attendance model: standard late check-in without 3rd-late penalty keeps status Late and full hours', async () => {
  const loginTime = new Date('2026-11-21T09:30:00Z');
  const logoutTime = new Date('2026-11-21T18:30:00Z'); // 9 hours gross

  const attendance = new Attendance({
    user: new mongoose.Types.ObjectId(),
    date: new Date('2026-11-21T00:00:00Z'),
    loginTime,
    logoutTime,
    isLateCheckIn: true,
    lateMinutes: 15,
    isLatePenalty: false,
    penaltyDeductionHours: 0,
  });

  await attendance.validate();

  assert.equal(attendance.grossHours, 9);
  assert.equal(attendance.totalHours, 9);
  assert.equal(attendance.status, 'Late');
});

test('Attendance model: preserves lateReason and lateReasonSubmittedAt', async () => {
  const loginTime = new Date('2026-11-21T09:45:00Z');
  const submittedAt = new Date('2026-11-21T09:45:10Z');

  const attendance = new Attendance({
    user: new mongoose.Types.ObjectId(),
    date: new Date('2026-11-21T00:00:00Z'),
    loginTime,
    isLateCheckIn: true,
    lateMinutes: 30,
    lateReason: 'Heavy traffic on highway due to construction',
    lateReasonSubmittedAt: submittedAt,
  });

  await attendance.validate();

  assert.equal(attendance.lateReason, 'Heavy traffic on highway due to construction');
  assert.equal(attendance.lateReasonSubmittedAt.getTime(), submittedAt.getTime());
  assert.equal(attendance.isLateCheckIn, true);
});

test('resolveShiftDetails maps morning day-shift check-ins to current IST day and night-shift pre-cutoff to previous day', async (t) => {
  t.mock.method(Settings, 'findOne', () => ({
    lean: async () => ({
      config: [
        { id: 'day-1', shiftName: 'day shift', startTime: '09:30', endTime: '19:00', isNightShift: false },
        { id: 'night-1', shiftName: 'night shift', startTime: '20:30', endTime: '06:00', isNightShift: true },
      ],
    }),
  }));

  // 2026-11-30 09:41 IST = 2026-11-30 04:11 UTC
  const sampleNow = new Date('2026-11-30T04:11:00.000Z');

  const dayShift = await resolveShiftDetails({ shift: 'day-1' }, sampleNow);
  const dayIst = getISTComponents(dayShift.logicalDate);
  assert.equal(`${dayIst.year}-${dayIst.month + 1}-${dayIst.date}`, '2026-11-30');

  const nightShift = await resolveShiftDetails({ shift: 'night-1' }, sampleNow);
  const nightIst = getISTComponents(nightShift.logicalDate);
  assert.equal(`${nightIst.year}-${nightIst.month + 1}-${nightIst.date}`, '2026-11-29');
});

test('Attendance model: checking out under 7.5 hours sets isEarlyCheckout without changing status to Half Day', async () => {
  const loginTime = new Date('2026-11-21T09:30:00Z');
  const logoutTime = new Date('2026-11-21T15:30:00Z'); // 6 hours

  const earlyRecord = new Attendance({
    user: new mongoose.Types.ObjectId(),
    date: new Date('2026-11-21T00:00:00Z'),
    loginTime,
    logoutTime,
    isLateCheckIn: false,
    isLatePenalty: false,
  });
  await earlyRecord.validate();
  assert.equal(earlyRecord.isEarlyCheckout, true);
  assert.equal(earlyRecord.status, 'Present');

  const fullRecord = new Attendance({
    user: new mongoose.Types.ObjectId(),
    date: new Date('2026-11-22T00:00:00Z'),
    loginTime: new Date('2026-11-22T09:30:00Z'),
    logoutTime: new Date('2026-11-22T17:00:00Z'), // exactly 7.5 hours
    isLateCheckIn: false,
    isLatePenalty: false,
  });
  await fullRecord.validate();
  assert.equal(fullRecord.isEarlyCheckout, false);
  assert.equal(fullRecord.status, 'Present');
});

test('getShiftStatus reports isEarlyCheckout true when shift completed under 7.5 hours', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const loginTime = new Date(Date.now() - 4 * 3600000);
  const logoutTime = new Date(Date.now() - 1 * 3600000); // 3 hours worked

  t.mock.method(Settings, 'findOne', () => ({
    lean: async () => ({ config: [] }),
  }));
  t.mock.method(Attendance, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    user: userId,
    loginTime,
    logoutTime,
    grossHours: 3,
    totalHours: 3,
    status: 'Present',
    isLateCheckIn: false,
    isLatePenalty: false,
    isEarlyCheckout: true,
  }));

  const payload = await new Promise((resolve, reject) => {
    const req = { user: { _id: userId, shift: '' } };
    const res = { json: resolve };
    getShiftStatus(req, res, reject);
  });

  assert.equal(payload.isShiftCompleted, true);
  assert.equal(payload.isEarlyCheckout, true);
  assert.equal(payload.status, 'Present');
});

test('punchInOut requires earlyCheckoutReason when checking out under 7.5 hours and saves it when provided', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const loginTime = new Date(Date.now() - 3 * 3600000);
  let savedRecord = false;
  const mockRecord = {
    _id: new mongoose.Types.ObjectId(),
    user: userId,
    loginTime,
    logoutTime: null,
    isLateCheckIn: false,
    isLatePenalty: false,
    isManualOverride: false,
    async save() { savedRecord = true; },
    async populate() { return this; },
    toObject() { return { ...this }; },
  };

  t.mock.method(Settings, 'findOne', () => ({ lean: async () => ({ config: [] }) }));
  t.mock.method(Attendance, 'find', () => ({
    populate: async () => [],
    lean: async () => [],
  }));
  t.mock.method(Attendance, 'findOne', async () => mockRecord);
  t.mock.method(BreakLog, 'findOne', async () => null);
  t.mock.method(BreakLog, 'find', () => ({ lean: async () => [] }));
  t.mock.method(AuditLog, 'create', async () => ({}));
  t.mock.method(User, 'find', () => ({ select: () => ({ lean: async () => [] }), lean: async () => [] }));
  t.mock.method(Notification, 'insertMany', async (docs) => docs);

  const invokePunch = (body) => new Promise((resolve, reject) => {
    const req = { user: { _id: userId, name: 'Demo Emp', role: 'user', shift: '' }, body };
    const res = { json: resolve };
    punchInOut(req, res, (err) => {
      if (err) reject(err);
    });
  });

  await assert.rejects(
    invokePunch({ action: 'out' }),
    (err) => err && err.statusCode === 400 && err.code === 'EARLY_CHECKOUT_REASON_REQUIRED'
  );
  assert.equal(savedRecord, false);

  mockRecord.logoutTime = null;
  const result = await invokePunch({ action: 'out', earlyCheckoutReason: 'Medical appointment scheduled in afternoon' });
  assert.equal(savedRecord, true);
  assert.equal(mockRecord.isEarlyCheckout, true);
  assert.equal(mockRecord.earlyCheckoutReason, 'Medical appointment scheduled in afternoon');
  assert.ok(result.record);
});
