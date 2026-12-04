const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Settings = require('../src/models/Settings');
const Task = require('../src/models/Task');
const Notification = require('../src/models/Notification');
const notificationController = require('../src/controllers/notificationController');
const {
  isHrDepartmentOrRoleUser,
  getTomorrowJoiningIso,
  getTomorrowJoiningReminder,
  getHrPendingMilestones,
} = require('../src/services/joiningReminderService');

const mockChain = (value) => ({
  select() { return this; },
  sort() { return this; },
  lean: async () => value,
});

test('isHrDepartmentOrRoleUser identifies HR and Recruitment members only', () => {
  assert.equal(isHrDepartmentOrRoleUser({ department: 'HR', role: 'user' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Human Resource', role: 'employee' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Human Resources', role: 'manager' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Recruitment', role: 'user' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Operations', role: 'hr' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Operations', role: 'recruiter' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Operations', role: 'recruiting' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Operations', role: 'recruits' }), true);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Talent Acquisition', role: 'user' }), false);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Technology', role: 'user' }), false);
  assert.equal(isHrDepartmentOrRoleUser({ department: 'Chronicle Support', role: 'manager' }), false);
});

test('getTomorrowJoiningIso resolves tomorrow date in IST correctly', () => {
  // 2026-12-03T19:00:00.000Z is 2026-12-04 00:30 IST -> tomorrow is 2026-12-05
  const win = getTomorrowJoiningIso(new Date('2026-12-03T19:00:00.000Z'));
  assert.equal(win.tomorrowDate, '2026-12-05');
  assert.equal(win.formattedDate, '05 Dec 2026');
});

test('getTomorrowJoiningReminder returns formatted times for both today and tomorrow slots', async (t) => {
  const now = new Date('2026-12-03T06:00:00.000Z'); // 11:30 IST -> today 2026-12-03, tomorrow 2026-12-04

  t.mock.method(Settings, 'findOne', () => ({
    lean: async () => ({
      type: 'joining-schedules',
      config: [
        { id: 'slot-today', date: '2026-12-03', time: '11:00' },
        { id: 'slot-today-notime', date: '2026-12-03', time: '' },
        { id: 'slot-1', date: '2026-12-04', time: '14:30' },
        { id: 'slot-2', date: '2026-12-10', time: '10:00' },
      ],
    }),
  }));

  const res = await getTomorrowJoiningReminder(now);
  assert.equal(res.hasReminder, true);
  assert.equal(res.todayDate, '2026-12-03');
  assert.equal(res.todayFormattedDate, '03 Dec 2026');
  assert.deepEqual(res.todayTimes, ['11:00 AM', 'Time TBD']);
  assert.equal(res.tomorrowDate, '2026-12-04');
  assert.equal(res.formattedDate, '04 Dec 2026');
  assert.deepEqual(res.times, ['02:30 PM']);
});

test('getHrPendingMilestones returns open 8-day/90-day tasks and skips completed ones', async (t) => {
  const hrUserId = new mongoose.Types.ObjectId();

  const candId = new mongoose.Types.ObjectId();
  const empId = new mongoose.Types.ObjectId();

  t.mock.method(Task, 'find', () => mockChain([
    {
      _id: new mongoose.Types.ObjectId(),
      title: 'Review 8-Day Training: Aarav Patel (8-Day Test)',
      description: `Review at: /interview/${candId}?action=probation-decision`,
      status: 'in progress',
    },
    {
      _id: new mongoose.Types.ObjectId(),
      title: 'Review 90-Day Probation: Trainee TenMin',
      status: 'completed',
    },
  ]));

  t.mock.method(Notification, 'find', () => mockChain([
    {
      _id: new mongoose.Types.ObjectId(),
      metadata: { category: 'probation_official_check', employeeName: 'Trainee TenMin' },
    },
    {
      _id: new mongoose.Types.ObjectId(),
      link: `/employee/${empId}?action=official-conversion`,
      metadata: { category: 'probation_official_check', employeeName: 'Sisodiya Jeet', userId: empId },
    },
  ]));

  const items = await getHrPendingMilestones(hrUserId);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, "Aarav Patel (8-Day Test)'s 8 days training is completed.");
  assert.equal(items[0].link, `/interview/${candId}?action=probation-decision`);
  assert.equal(items[1].text, "Sisodiya Jeet's 90 days probation cycle is over.");
  assert.equal(items[1].link, `/employee/${empId}?action=official-conversion`);
});

test('getTomorrowJoiningReminders endpoint returns joining slots and milestones only to HR members', async (t) => {
  const tomorrow = getTomorrowJoiningIso(new Date()).tomorrowDate;

  t.mock.method(Settings, 'findOne', () => ({
    lean: async () => ({
      type: 'joining-schedules',
      config: [{ id: 'slot-tmrw', date: tomorrow, time: '10:00' }],
    }),
  }));
  t.mock.method(Task, 'find', () => mockChain([
    {
      _id: new mongoose.Types.ObjectId(),
      title: 'Review 8-Day Training: Aarav Patel (8-Day Test)',
      status: 'pending',
    },
  ]));
  t.mock.method(Notification, 'find', () => mockChain([]));

  const nonHrPayload = await new Promise((resolve, reject) => {
    notificationController.getTomorrowJoiningReminders(
      { user: { _id: new mongoose.Types.ObjectId(), role: 'user', department: 'Engineering' } },
      { json: (data) => resolve(data) },
      reject,
    );
  });
  assert.equal(nonHrPayload.eligible, false);
  assert.equal(nonHrPayload.hasReminder, false);

  const hrPayload = await new Promise((resolve, reject) => {
    notificationController.getTomorrowJoiningReminders(
      { user: { _id: new mongoose.Types.ObjectId(), role: 'user', department: 'Human Resource' } },
      { json: (data) => resolve(data) },
      reject,
    );
  });
  assert.equal(hrPayload.eligible, true);
  assert.equal(hrPayload.hasReminder, true);
  assert.equal(hrPayload.tomorrowDate, tomorrow);
  assert.deepEqual(hrPayload.times, ['10:00 AM']);
  assert.equal(hrPayload.milestones.length, 1);
  assert.equal(hrPayload.milestones[0].text, "Aarav Patel (8-Day Test)'s 8 days training is completed.");
});
