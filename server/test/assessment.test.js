const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-with-at-least-thirty-two-characters';

const AssessmentCandidate = require('../src/models/AssessmentCandidate');
const Interview = require('../src/models/Interview');
const assessmentData = require('../src/data/assessmentQuestions.json');
const assessmentController = require('../src/controllers/assessmentController');

test('assessment JSON contains all 10 roles with totalQuestions 30 and timeMinutes 50', () => {
  const keys = Object.keys(assessmentData.assessments);
  assert.equal(keys.length, 10, 'Must have 10 assessment sets');

  for (const key of keys) {
    const asm = assessmentData.assessments[key];
    assert.ok(asm.assessmentTitle, `${key} has a title`);
    assert.equal(asm.totalQuestions, 30, `${key} totalQuestions is 30 in JSON`);
    assert.equal(asm.timeMinutes, 50, `${key} has 50 minutes duration in JSON`);
    assert.ok(Array.isArray(asm.sections), `${key} has sections`);
    assert.ok(asm.sections.length > 0, `${key} has at least 1 section`);
    assert.ok(asm.sections[0].questions.length > 0, `${key} has questions in section`);
  }
});

test('assessmentController exports all required public endpoint handlers', () => {
  assert.equal(typeof assessmentController.getMetadata, 'function');
  assert.equal(typeof assessmentController.registerCandidate, 'function');
  assert.equal(typeof assessmentController.verifyEmail, 'function');
  assert.equal(typeof assessmentController.resendVerificationOtp, 'function');
  assert.equal(typeof assessmentController.loginCandidate, 'function');
  assert.equal(typeof assessmentController.getAssessmentIntro, 'function');
  assert.equal(typeof assessmentController.startOrGetExam, 'function');
  assert.equal(typeof assessmentController.saveAnswer, 'function');
  assert.equal(typeof assessmentController.recordTabSwitch, 'function');
  assert.equal(typeof assessmentController.submitAssessment, 'function');
  assert.equal(typeof assessmentController.getAssessmentResult, 'function');
});

test('assessment JSON defines position details and valid role mapping', () => {
  const step2 = assessmentData.assessmentForm.step2_positionDetails;
  assert.ok(step2, 'Must have step2_positionDetails');
  assert.ok(step2.positionToAssessmentKey, 'Must have positionToAssessmentKey');

  const posField = step2.fields.find((f) => f.fieldName === 'positionAppliedFor');
  assert.ok(posField, 'Must have positionAppliedFor field');
  assert.ok(Array.isArray(posField.options), 'Options must be an array');
  assert.ok(posField.options.length >= 10, 'Must have at least 10 role options');

  for (const opt of posField.options) {
    const mappedKey = step2.positionToAssessmentKey[opt.value];
    assert.ok(mappedKey, `Position ${opt.value} must map to an assessment key`);
    assert.ok(assessmentData.assessments[mappedKey], `Assessment key ${mappedKey} must exist in assessments`);
  }
});

test('requireCandidateAuth enforces candidate JWT and matching candidateCode', () => {
  const token = assessmentController.signCandidateToken({
    _id: '507f1f77bcf86cd799439011',
    candidateCode: 'WK-ABC123-2026',
    email: 'candidate@example.com',
  });

  const makeReq = (code, authHeader) => ({
    params: { candidateCode: code },
    get: (header) => (header.toLowerCase() === 'authorization' ? authHeader : ''),
  });

  let nextErr;
  assessmentController.requireCandidateAuth(makeReq('WK-ABC123-2026', `Bearer ${token}`), {}, (err) => {
    nextErr = err || null;
  });
  assert.equal(nextErr, null);

  assessmentController.requireCandidateAuth(makeReq('WK-OTHER-2026', `Bearer ${token}`), {}, (err) => {
    nextErr = err || null;
  });
  assert.equal(nextErr?.statusCode, 403);

  assessmentController.requireCandidateAuth(makeReq('WK-ABC123-2026', ''), {}, (err) => {
    nextErr = err || null;
  });
  assert.equal(nextErr?.statusCode, 401);
});

test('startOrGetExam auto-submits expired sessions instead of resetting timer', async (t) => {
  const firstKey = Object.keys(assessmentData.assessments)[0];
  const asm = assessmentData.assessments[firstKey];
  const originalStartedAt = new Date(Date.now() - ((asm.timeMinutes || 50) + 10) * 60 * 1000);
  const candidateMock = {
    _id: '507f1f77bcf86cd799439012',
    interviewId: '507f1f77bcf86cd799439099',
    candidateCode: 'WK-EXPIRED-2026',
    fullName: 'Expired Session Candidate',
    email: 'expired@example.com',
    assessmentKey: firstKey,
    status: 'Running',
    startedAt: originalStartedAt,
    answers: new Map([['1', asm.sections[0].questions[0].correctAnswer]]),
    tabSwitchCount: 1,
    save: async () => candidateMock,
  };

  t.mock.method(AssessmentCandidate, 'findOne', async () => candidateMock);
  t.mock.method(Interview, 'findOneAndUpdate', async () => ({ _id: '507f1f77bcf86cd799439099' }));

  let statusCode;
  let body;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  let nextErr = null;
  await assessmentController.startOrGetExam({ params: { candidateCode: 'WK-EXPIRED-2026' } }, res, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, null);
  assert.equal(statusCode, 200);
  assert.equal(body.data.status, 'Completed');
  assert.equal(body.data.autoSubmitted, true);
  assert.equal(body.data.autoSubmittedReason, 'time_expired');
  assert.equal(candidateMock.status, 'Completed');
  assert.equal(candidateMock.startedAt, originalStartedAt);
  assert.equal(candidateMock.score >= 1, true);
});
