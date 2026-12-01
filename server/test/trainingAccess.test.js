process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-with-at-least-32-chars';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const {
  hasCandidateSignedPreJoiningAgreement,
  ensureTraineeUserForCandidate,
} = require('../src/services/trainingMilestoneService');
const authController = require('../src/controllers/authController');
const interviewController = require('../src/controllers/interviewController');
const agreementController = require('../src/controllers/agreementController');
const Agreement = require('../src/models/Agreement');
const AssessmentCandidate = require('../src/models/AssessmentCandidate');
const RecruitmentManagement = require('../src/models/RecruitmentManagement');
const Interview = require('../src/models/Interview');
const User = require('../src/models/User');
const Role = require('../src/models/Role');
const Notification = require('../src/models/Notification');
const Settings = require('../src/models/Settings');

const invokeHandler = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      cookies: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      cookie(name, value, opts) {
        this.cookies[name] = { value, opts };
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body, cookies: this.cookies });
        return this;
      },
    };
    Promise.resolve(handler(req, res, (err) => (err ? reject(err) : resolve({ statusCode: res.statusCode })))).catch(reject);
  });

test('hasCandidateSignedPreJoiningAgreement checks signed agreements and pre-joining completion', async (t) => {
  const candId = new mongoose.Types.ObjectId();

  t.mock.method(Agreement, 'find', () => ({
    select: () => ({
      lean: async () => [{ status: 'signed', candidateHasSigned: true }],
    }),
  }));
  assert.equal(await hasCandidateSignedPreJoiningAgreement({ _id: candId, preJoiningStatus: 'pending' }), true);

  t.mock.method(Agreement, 'find', () => ({
    select: () => ({
      lean: async () => [{ status: 'pending', candidateHasSigned: false }],
    }),
  }));
  assert.equal(await hasCandidateSignedPreJoiningAgreement({ _id: candId, preJoiningStatus: 'completed' }), false);

  t.mock.method(Agreement, 'find', () => ({
    select: () => ({
      lean: async () => [],
    }),
  }));
  assert.equal(await hasCandidateSignedPreJoiningAgreement({ _id: candId, preJoiningStatus: 'completed' }), true);
  assert.equal(await hasCandidateSignedPreJoiningAgreement({ _id: candId, preJoiningStatus: 'pending' }), false);
});

test('ensureTraineeUserForCandidate creates Intern trainee user with assessment candidateCode username', async (t) => {
  let createdDoc = null;
  t.mock.method(User, 'findById', async () => null);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User, 'exists', async () => false);
  t.mock.method(Role, 'findOne', async () => ({ allowedRoutes: ['/dashboard/employee', '/attendance'], permissions: [] }));
  t.mock.method(User, 'create', async (doc) => {
    createdDoc = doc;
    return { _id: new mongoose.Types.ObjectId(), ...doc };
  });

  const candidate = {
    _id: new mongoose.Types.ObjectId(),
    candidateName: 'Priya Patel',
    email: 'priya@example.com',
    phoneNumber: '9876543210',
    department: 'Sales',
    candidatePost: 'Sales Associate',
    trainingStartDate: new Date('2026-12-01'),
  };
  const assessment = { candidateCode: 'VAH202699' };

  const user = await ensureTraineeUserForCandidate(candidate, assessment);
  assert.ok(createdDoc);
  assert.equal(createdDoc.username, 'vah202699');
  assert.equal(createdDoc.employmentType, 'Intern');
  assert.equal(createdDoc.probationStatus, 'None');
  assert.equal(user.employmentType, 'Intern');
});

test('loginUser allows trainee in 8-day training with Assessment ID and Password after signing agreement', async (t) => {
  const candId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const hashedPassword = await bcrypt.hash('AssessPass@123', 4);
  let savedCandidate = false;

  const mockRecruitment = {
    _id: candId,
    candidateName: 'Rohan Mehta',
    email: 'rohan@example.com',
    candidateCode: 'VAH202601',
    stage: 'Training Candidates',
    status: 'In Training',
    trainingStatus: 'Ongoing',
    preJoiningStatus: 'completed',
    convertedUserId: null,
    async save() {
      savedCandidate = true;
    },
  };

  const mockUser = {
    _id: userId,
    name: 'Rohan Mehta',
    email: 'rohan@example.com',
    role: 'user',
    department: 'Operations',
    employeeId: 'Vah0099',
    allowedRoutes: ['/dashboard/employee', '/attendance'],
    permissions: [],
    isActive: true,
    isLocked: () => false,
    matchPassword: async () => false,
    recordSuccessfulLogin: async () => {},
  };

  t.mock.method(User, 'findOne', () => Object.assign(Promise.resolve(null), {
    select: async () => null,
  }));
  t.mock.method(User, 'findById', (id) => {
    if (String(id) === String(userId)) {
      return Object.assign(Promise.resolve(mockUser), {
        select: async () => mockUser,
      });
    }
    return Object.assign(Promise.resolve(null), {
      select: async () => null,
    });
  });
  t.mock.method(User, 'exists', async () => false);
  t.mock.method(User, 'create', async () => mockUser);
  t.mock.method(Role, 'findOne', () => ({
    allowedRoutes: ['/dashboard/employee', '/attendance'],
    permissions: [],
    select: () => ({
      lean: async () => ({ allowedRoutes: ['/dashboard/employee', '/attendance'], permissions: [], dataScope: 'self' }),
    }),
  }));
  t.mock.method(AssessmentCandidate, 'find', () => ({
    sort: async () => [{ _id: new mongoose.Types.ObjectId(), candidateCode: 'VAH202601', email: 'rohan@example.com', password: hashedPassword, interviewId: candId }],
  }));
  t.mock.method(RecruitmentManagement, 'findOne', () => ({
    sort: async () => mockRecruitment,
  }));
  t.mock.method(Agreement, 'find', () => ({
    select: () => ({
      lean: async () => [{ status: 'signed', candidateHasSigned: true }],
    }),
  }));

  const res = await invokeHandler(authController.loginUser, {
    body: { username: 'VAH202601', password: 'AssessPass@123' },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.name, 'Rohan Mehta');
  assert.equal(savedCandidate, true);
  assert.equal(String(mockRecruitment.convertedUserId), String(userId));
});

test('loginUser blocks candidate from ERP login if pre-joining agreement is not signed', async (t) => {
  const candId = new mongoose.Types.ObjectId();
  const hashedPassword = await bcrypt.hash('AssessPass@123', 4);

  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
  t.mock.method(AssessmentCandidate, 'find', () => ({
    sort: async () => [{ _id: new mongoose.Types.ObjectId(), candidateCode: 'VAH202602', password: hashedPassword, interviewId: candId }],
  }));
  t.mock.method(RecruitmentManagement, 'findOne', () => ({
    sort: async () => ({
      _id: candId,
      stage: 'Training Candidates',
      status: 'In Training',
      preJoiningStatus: 'pending',
    }),
  }));
  t.mock.method(Agreement, 'find', () => ({
    select: () => ({ lean: async () => [] }),
  }));

  await assert.rejects(
    () => invokeHandler(authController.loginUser, { body: { username: 'VAH202602', password: 'AssessPass@123' } }),
    (err) => err.code === 'PRE_JOINING_AGREEMENT_REQUIRED' && err.statusCode === 403,
  );
});

test('updateInterview blocks moving candidate into Training without signed pre-joining agreement', async (t) => {
  const candId = new mongoose.Types.ObjectId();
  t.mock.method(Interview, 'findById', async () => ({
    _id: candId,
    stage: 'Interview Candidate Updates',
    status: 'Selected',
    preJoiningStatus: 'mail_sent',
    department: 'Sales',
  }));
  t.mock.method(Agreement, 'find', () => ({
    select: () => ({ lean: async () => [] }),
  }));

  await assert.rejects(
    () =>
      invokeHandler(interviewController.updateInterview, {
        params: { id: String(candId) },
        body: { stage: 'Training Candidates', status: 'In Training' },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', name: 'Admin' },
      }),
    (err) => err.code === 'PRE_JOINING_AGREEMENT_REQUIRED' && err.statusCode === 400,
  );
});

test('signAgreement automatically enters candidate into 8-day Training and provisions trainee user', async (t) => {
  const agId = new mongoose.Types.ObjectId();
  const candId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  const mockAgreement = {
    _id: agId,
    candidate: candId,
    candidateName: 'Neha Verma',
    candidateEmail: 'neha@example.com',
    templateId: 'policy',
    documentTitle: 'Training & Company Policy',
    status: 'pending',
    candidateHasSigned: false,
    async save() {},
  };

  const mockCandidate = {
    _id: candId,
    candidateName: 'Neha Verma',
    email: 'neha@example.com',
    stage: 'Interview Candidate Updates',
    status: 'Selected',
    trainingStatus: '',
    stageNotes: {},
    convertedUserId: null,
    markModified() {},
    async save() {},
  };

  t.mock.method(Agreement, 'findById', async () => mockAgreement);
  t.mock.method(RecruitmentManagement, 'findById', async () => mockCandidate);
  t.mock.method(AssessmentCandidate, 'findOne', () => ({ sort: () => ({ lean: async () => ({ candidateCode: 'VAH202655' }) }) }));
  t.mock.method(User, 'findById', async () => null);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User, 'exists', async () => false);
  t.mock.method(User, 'create', async (doc) => ({ _id: userId, ...doc }));
  t.mock.method(Role, 'findOne', async () => ({ allowedRoutes: ['/dashboard/employee'], permissions: [] }));
  t.mock.method(User, 'find', () => ({ distinct: async () => [] }));
  t.mock.method(Notification, 'insertMany', async () => []);
  t.mock.method(Settings, 'findOne', () => ({ lean: async () => null }));

  const res = await invokeHandler(agreementController.signAgreement, {
    params: { id: String(agId) },
    body: {
      candidateSignatureImage: 'data:image/png;base64,abc',
      termsAccepted: true,
      questionAnswers: {},
    },
    headers: {},
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.enteredTraining, true);
  assert.equal(mockCandidate.stage, 'Training Candidates');
  assert.equal(mockCandidate.status, 'In Training');
  assert.equal(mockCandidate.trainingStatus, 'Ongoing');
  assert.ok(mockCandidate.trainingStartDate instanceof Date);
  assert.equal(String(mockCandidate.convertedUserId), String(userId));
});
