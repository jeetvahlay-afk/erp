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
const AuditLog = require('../src/models/AuditLog');
const Interview = require('../src/models/Interview');
const RecruitmentManagement = require('../src/models/RecruitmentManagement');
const { getHrPendingMilestones } = require('../src/services/joiningReminderService');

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

test('checkProbation3MonthMilestones creates HR task for 3-month performance, review & paid leave report', async (t) => {
  const empId = new mongoose.Types.ObjectId();
  const hrId = new mongoose.Types.ObjectId();
  const managerId = new mongoose.Types.ObjectId();
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const createdTasks = [];

  const mockEmployee = {
    _id: empId,
    name: 'Aarav Mehta',
    department: 'Technology',
    employmentType: 'Probation',
    probationStartDate: ninetyDaysAgo,
    probationDurationMonths: 3,
    probationTrainingDays: 0,
    probation3MonthNotified: false,
    async save() {},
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
    const isHrOnlyQuery = Array.isArray(query?.$or) && query.$or.some((c) => c.department && !c.dataScope);
    return {
      select: () => ({
        lean: async () => (isHrOnlyQuery ? [{ _id: hrId }] : [{ _id: hrId }, { _id: managerId }]),
      }),
    };
  });
  t.mock.method(Role, 'find', () => ({
    distinct: async () => ['manager'],
  }));
  t.mock.method(Task, 'create', async (doc) => {
    createdTasks.push(doc);
    return doc;
  });

  await checkProbation3MonthMilestones();

  const reportTasks = createdTasks.filter((task) =>
    String(task.title).includes('Performance, Review & Paid Leave Report')
  );
  assert.equal(reportTasks.length, 1);
  assert.equal(String(reportTasks[0].assignee), String(hrId));
  assert.match(reportTasks[0].description, /performance report/i);
  assert.match(reportTasks[0].description, /review report/i);
  assert.match(reportTasks[0].description, /paid leave report/i);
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

test('decideProbation extend grants 2nd chance with extra days and reason (even from Rejected status)', async (t) => {
  const candidateId = new mongoose.Types.ObjectId();
  const actorId = new mongoose.Types.ObjectId();
  let savedCandidate = false;
  let updatedTraineeQuery = null;
  let updatedTraineeSet = null;

  const mockCandidate = {
    _id: candidateId,
    candidateName: 'Priya Nair',
    department: 'Engineering',
    candidatePost: 'Software Trainee',
    stage: 'Interview Candidate Updates',
    status: 'Rejected',
    trainingStatus: 'Ineligible',
    trainingDurationDays: 8,
    trainingDay8Notified: true,
    trainingDay8NotifiedAt: new Date(),
    trainingExtensions: [],
    stageNotes: { rejected: 'Needs stronger pitch' },
    convertedUserId: new mongoose.Types.ObjectId(),
    async save() { savedCandidate = true; },
  };

  t.mock.method(Interview, 'findById', async () => mockCandidate);
  t.mock.method(User, 'updateOne', async (query, update) => {
    updatedTraineeQuery = query;
    updatedTraineeSet = update?.$set || null;
    return { modifiedCount: 1 };
  });
  t.mock.method(AuditLog, 'create', async () => ({}));
  t.mock.method(RecruitmentManagement, 'find', async () => []);

  const missingReasonReq = {
    params: { id: String(candidateId) },
    user: { _id: actorId, name: 'HR Lead', role: 'hr' },
    body: { decision: 'extend', extraDays: 4, reason: ' ' },
  };
  const missingReasonRes = { json() {} };
  await assert.rejects(
    () => new Promise((resolve, reject) => {
      interviewController.decideProbation(missingReasonReq, missingReasonRes, (err) => {
        if (err) reject(err);
        else resolve();
      });
    }),
    (err) => err && err.statusCode === 400,
  );

  let responsePayload = null;
  await new Promise((resolve, reject) => {
    const req = {
      params: { id: String(candidateId) },
      user: { _id: actorId, name: 'HR Lead', role: 'hr' },
      body: {
        decision: 'extend',
        extraDays: 4,
        reason: 'Needs 4 more days to pass mock calls',
        department: 'Sales',
        candidatePost: 'Sales Executive',
      },
    };
    const res = {
      json(data) {
        responsePayload = data;
        resolve();
      },
    };
    interviewController.decideProbation(req, res, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });

  assert.equal(savedCandidate, true);
  assert.equal(mockCandidate.status, 'Ongoing');
  assert.equal(mockCandidate.stage, 'Training Candidates');
  assert.equal(mockCandidate.department, 'Sales');
  assert.equal(mockCandidate.candidatePost, 'Sales Executive');
  assert.equal(mockCandidate.trainingStatus, 'Extended Training');
  assert.equal(mockCandidate.trainingDay8Decision, 'Extended Training');
  assert.equal(mockCandidate.trainingDurationDays, 12);
  assert.equal(mockCandidate.trainingDay8Notified, false);
  assert.equal(mockCandidate.trainingExtensions.length, 1);
  assert.equal(mockCandidate.trainingExtensions[0].extraDays, 4);
  assert.equal(mockCandidate.trainingExtensions[0].newDurationDays, 12);
  assert.equal(mockCandidate.trainingExtensions[0].previousDepartment, 'Engineering');
  assert.equal(mockCandidate.trainingExtensions[0].newDepartment, 'Sales');
  assert.equal(mockCandidate.trainingExtensions[0].previousRole, 'Software Trainee');
  assert.equal(mockCandidate.trainingExtensions[0].newRole, 'Sales Executive');
  assert.equal(mockCandidate.trainingExtensions[0].reason, 'Needs 4 more days to pass mock calls');
  assert.ok(mockCandidate.stageNotes.training.includes('2ND CHANCE (+4d'));
  assert.equal(updatedTraineeQuery.employmentType, 'Intern');
  assert.equal(updatedTraineeSet?.department, 'Sales');
  assert.equal(updatedTraineeSet?.designation, 'Sales Executive');
  assert.ok(responsePayload?.message?.includes('12 days'));
  await new Promise((resolve) => setImmediate(resolve));
});

test('checkTrainingDay8Milestones waits until extended trainingDurationDays elapse', async (t) => {
  const candidateId = new mongoose.Types.ObjectId();
  const hrId = new mongoose.Types.ObjectId();
  const nineDaysAgo = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000);
  const createdTasks = [];
  let saved = false;

  const extendedCandidate = {
    _id: candidateId,
    candidateName: 'Priya Nair',
    department: 'Engineering',
    stage: 'Training Candidates',
    status: 'Ongoing',
    trainingStartDate: nineDaysAgo,
    trainingDurationDays: 12,
    trainingDay8Notified: false,
    async save() { saved = true; },
  };

  t.mock.method(RecruitmentManagement, 'find', async () => [extendedCandidate]);
  t.mock.method(Role, 'find', () => ({ distinct: async () => [] }));
  t.mock.method(User, 'find', (query) => {
    if (query?.$or) return { select: () => ({ lean: async () => [{ _id: hrId, role: 'hr' }] }) };
    if (query?.role) return { distinct: async () => [] };
    return { select: () => ({ lean: async () => [] }) };
  });
  t.mock.method(Notification, 'insertMany', async (docs) => docs);
  t.mock.method(Task, 'create', async (doc) => {
    createdTasks.push(doc);
    return doc;
  });

  await checkTrainingDay8Milestones();
  assert.equal(saved, false);
  assert.equal(createdTasks.length, 0);

  extendedCandidate.trainingStartDate = new Date(Date.now() - 12 * 24 * 60 * 60 * 1000);
  await checkTrainingDay8Milestones();
  assert.equal(saved, true);
  assert.equal(extendedCandidate.trainingDay8Notified, true);
  assert.equal(createdTasks.length, 1);
  assert.ok(createdTasks[0].title.includes('12-Day Training'));
  assert.ok(createdTasks[0].description.includes('12 days of extended training'));
});

test('getHrPendingMilestones formats extended training day counts cleanly', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const candidateId = new mongoose.Types.ObjectId();
  t.mock.method(Task, 'find', () => ({
    select: () => ({
      sort: () => ({
        lean: async () => [
          {
            _id: new mongoose.Types.ObjectId(),
            title: 'Review 12-Day Training: Priya Nair',
            description: `Review at /interview/${candidateId}?action=probation-decision`,
            status: 'pending',
          },
        ],
      }),
    }),
  }));
  t.mock.method(Notification, 'find', () => ({
    select: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
  }));

  const milestones = await getHrPendingMilestones(userId);
  assert.equal(milestones.length, 1);
  assert.equal(milestones[0].text, "Priya Nair's 12 days training is completed.");
});
