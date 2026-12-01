const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  checkTrainingDay8Milestones,
  checkProbation3MonthMilestones,
  convertCandidateToProbationEmployee,
} = require('../src/services/trainingMilestoneService');
const userController = require('../src/controllers/userController');
const interviewController = require('../src/controllers/interviewController');
const User = require('../src/models/User');
const Role = require('../src/models/Role');
const Task = require('../src/models/Task');
const Notification = require('../src/models/Notification');
const RecruitmentManagement = require('../src/models/RecruitmentManagement');

test('probation milestone service exports all required helpers and handlers', () => {
  assert.equal(typeof checkTrainingDay8Milestones, 'function');
  assert.equal(typeof checkProbation3MonthMilestones, 'function');
  assert.equal(typeof convertCandidateToProbationEmployee, 'function');
  assert.equal(typeof userController.decideEmployeeProbation, 'function');
  assert.equal(typeof interviewController.decideProbation, 'function');
});

test('candidate conversion credits 8 training days on probation employee record', async (t) => {
  let createdPayload = null;
  t.mock.method(User, 'findById', async () => null);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User, 'exists', async () => false);
  t.mock.method(Role, 'findOne', async () => ({ allowedRoutes: [], permissions: [] }));
  t.mock.method(User, 'create', async (doc) => {
    createdPayload = doc;
    return { _id: new mongoose.Types.ObjectId(), ...doc };
  });

  const dummyCandidate = {
    _id: new mongoose.Types.ObjectId(),
    candidateName: 'Aarav Sharma',
    candidatePost: 'Fullstack Developer',
    department: 'Engineering',
    branch: 'Ahmedabad',
    phoneNumber: '+919876543210',
    email: 'aarav.test@erp.local',
    probationStartDate: new Date('2026-08-01'),
  };

  const user = await convertCandidateToProbationEmployee(dummyCandidate);
  assert.ok(createdPayload);
  assert.equal(createdPayload.probationTrainingDays, 8);
  assert.equal(user.probationTrainingDays, 8);
  assert.equal(user.employmentType, 'Probation');
});

test('checkProbation3MonthMilestones counts the 8 training days toward the 90-day probation target', async (t) => {
  const empId = new mongoose.Types.ObjectId();
  const eightyTwoDaysAgo = new Date(Date.now() - 82 * 24 * 60 * 60 * 1000);
  let saved = false;

  const mockEmployee = {
    _id: empId,
    name: 'Sisodiya Jeet',
    department: 'Business Development & Support',
    employmentType: 'Probation',
    probationStartDate: eightyTwoDaysAgo,
    probationDurationMonths: 3,
    probationTrainingDays: 8,
    probation3MonthNotified: false,
    async save() { saved = true; },
  };

  t.mock.method(User, 'find', (query) => {
    if (query?.employmentType === 'Probation') {
      return {
        populate: async () => [mockEmployee],
      };
    }
    if (query?.role) {
      return {
        distinct: async () => [],
      };
    }
    return {
      select: () => ({
        lean: async () => [],
      }),
    };
  });
  t.mock.method(Role, 'find', () => ({
    distinct: async () => ['manager'],
  }));
  t.mock.method(Task, 'create', async () => ({}));

  await checkProbation3MonthMilestones();

  assert.equal(saved, true);
  assert.equal(mockEmployee.probation3MonthNotified, true);
});

test('checkTrainingDay8Milestones notifies HR & department head and creates task with exact message', async (t) => {
  const candidateId = new mongoose.Types.ObjectId();
  const hrId = new mongoose.Types.ObjectId();
  const deptHeadId = new mongoose.Types.ObjectId();
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  const createdTasks = [];
  const createdNotificationBatches = [];
  let saved = false;

  const mockCandidate = {
    _id: candidateId,
    candidateName: 'Sisodiya Jeet',
    department: 'Engineering',
    stage: 'Training Candidates',
    status: 'Ongoing',
    trainingStartDate: eightDaysAgo,
    trainingDay8Notified: false,
    async save() { saved = true; },
  };

  t.mock.method(RecruitmentManagement, 'find', async () => [mockCandidate]);
  t.mock.method(Role, 'find', () => ({
    distinct: async () => ['manager'],
  }));
  t.mock.method(User, 'find', (query) => {
    if (query?.$or) {
      return {
        select: () => ({
          lean: async () => [
            { _id: hrId, role: 'hr' },
            { _id: deptHeadId, role: 'manager' },
          ],
        }),
      };
    }
    if (query?.role) {
      return {
        distinct: async () => [],
      };
    }
    return {
      select: () => ({ lean: async () => [] }),
    };
  });
  t.mock.method(Notification, 'insertMany', async (docs) => {
    createdNotificationBatches.push(docs);
    return docs;
  });
  t.mock.method(Task, 'create', async (doc) => {
    createdTasks.push(doc);
    return doc;
  });

  await checkTrainingDay8Milestones();

  const expectedMessage = 'The trainee has successfully completed 8 days of training. Would you like to start their probation period?';
  assert.equal(saved, true);
  assert.equal(mockCandidate.trainingDay8Notified, true);
  assert.equal(createdTasks.length, 2);
  assert.deepEqual(
    createdTasks.map((task) => String(task.assignee)).sort(),
    [String(hrId), String(deptHeadId)].sort(),
  );
  createdTasks.forEach((task) => {
    assert.ok(task.description.includes(expectedMessage));
  });
  assert.ok(
    createdNotificationBatches.some((batch) =>
      batch.some((n) => String(n.recipient) === String(hrId) && n.message.includes(expectedMessage))
      && batch.some((n) => String(n.recipient) === String(deptHeadId) && n.message.includes(expectedMessage)),
    ),
  );
});
