const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const Role = require('../src/models/Role');
const Department = require('../src/models/Department');
const RecruitmentManagement = require('../src/models/RecruitmentManagement');
const ReportingPolicy = require('../src/models/ReportingPolicy');
const {
  AGREEMENTS_ROUTE,
  ORDERED_AGREEMENT_TEMPLATE_IDS,
  isHrDepartmentHeadOrAdmin,
  syncReportingManagerRouteAccess,
  getReportingManagerScope,
} = require('../src/services/reportingPolicyService');

const stubMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  return () => {
    target[key] = original;
  };
};

test('isHrDepartmentHeadOrAdmin allows Super Admin, Admin, and HR Department Head only', () => {
  assert.equal(isHrDepartmentHeadOrAdmin({ role: 'super admin', department: 'Engineering' }), true);
  assert.equal(isHrDepartmentHeadOrAdmin({ role: 'admin', department: 'Operations' }), true);
  assert.equal(
    isHrDepartmentHeadOrAdmin({ role: 'hr', department: 'Human Resources', dataScope: 'department' }),
    true
  );
  assert.equal(
    isHrDepartmentHeadOrAdmin(
      { role: 'employee', name: 'Priya Sharma', department: 'Human Resources' },
      { name: 'Human Resources', headName: 'Priya Sharma' }
    ),
    true
  );
  assert.equal(
    isHrDepartmentHeadOrAdmin({ role: 'manager', department: 'Engineering', dataScope: 'department' }),
    false
  );
  assert.equal(
    isHrDepartmentHeadOrAdmin({ role: 'employee', department: 'Engineering', dataScope: 'self' }),
    false
  );
});

test('syncReportingManagerRouteAccess auto-grants and auto-revokes Agreements & Joining route cleanly', async () => {
  const mgrId = new mongoose.Types.ObjectId();
  let assignedUsers = 1;
  let hasActivePolicy = true;
  let savedDoc = null;

  const mockUser = {
    _id: mgrId,
    role: 'employee',
    allowedRoutes: ['/dashboard/employee'],
    permissions: [],
    autoGrantedAgreementsRoute: false,
    async save() {
      savedDoc = {
        allowedRoutes: [...this.allowedRoutes],
        permissions: [...this.permissions],
        autoGrantedAgreementsRoute: this.autoGrantedAgreementsRoute,
      };
      return this;
    },
  };

  const restores = [
    stubMethod(User, 'countDocuments', async () => assignedUsers),
    stubMethod(RecruitmentManagement, 'countDocuments', async () => 0),
    stubMethod(ReportingPolicy, 'exists', async () => hasActivePolicy),
    stubMethod(User, 'findById', async () => mockUser),
    stubMethod(Role, 'findOne', () => ({
      select: () => ({
        lean: async () => ({ allowedRoutes: ['/dashboard/employee'], permissions: [] }),
      }),
    })),
    stubMethod(ReportingPolicy, 'findOneAndUpdate', async () => ({ manager: mgrId, agreementLimit: 3 })),
  ];

  try {
    await syncReportingManagerRouteAccess(mgrId);
    assert.equal(savedDoc.autoGrantedAgreementsRoute, true);
    assert.ok(savedDoc.allowedRoutes.includes(AGREEMENTS_ROUTE));
    assert.ok(savedDoc.permissions.includes('recruitment.read'));
    assert.ok(savedDoc.permissions.includes('recruitment.write'));

    // Now simulate removing policy & changing trainee to a different reporting manager (0 remaining trainees)
    assignedUsers = 0;
    hasActivePolicy = false;
    await syncReportingManagerRouteAccess(mgrId);
    assert.equal(savedDoc.autoGrantedAgreementsRoute, false);
    assert.equal(savedDoc.allowedRoutes.includes(AGREEMENTS_ROUTE), false);
    assert.equal(savedDoc.permissions.includes('recruitment.read'), false);
    assert.equal(savedDoc.permissions.includes('recruitment.write'), false);
  } finally {
    restores.forEach((r) => r());
  }
});

test('getReportingManagerScope restricts assigned reporting managers to assigned trainees and agreement limit', async () => {
  const mgrId = new mongoose.Types.ObjectId();
  const traineeUserId = new mongoose.Types.ObjectId();
  const traineeCandId = new mongoose.Types.ObjectId();

  const restores = [
    stubMethod(Department, 'findOne', () => ({
      select: () => ({
        lean: async () => ({ name: 'Human Resources', headName: 'HR Head' }),
      }),
    })),
    stubMethod(User, 'find', () => ({
      select: () => ({
        lean: async () => [
          { _id: traineeUserId, name: 'Trainee One', reportingManager: mgrId, probationCandidateId: traineeCandId },
        ],
      }),
    })),
    stubMethod(RecruitmentManagement, 'find', () => ({
      select: () => ({
        lean: async () => [{ _id: traineeCandId, candidateName: 'Trainee One', convertedUserId: traineeUserId }],
      }),
    })),
    stubMethod(ReportingPolicy, 'findOne', () => ({
      lean: async () => ({ manager: mgrId, agreementLimit: 3, isActive: true }),
    })),
  ];

  try {
    const scope = await getReportingManagerScope({
      _id: mgrId,
      name: 'Team Lead',
      role: 'employee',
      department: 'Engineering',
      dataScope: 'self',
    });

    assert.equal(scope.canManageReportingPolicy, false);
    assert.equal(scope.isReportingManagerScoped, true);
    assert.equal(scope.agreementLimit, 3);
    assert.deepEqual(scope.allowedTemplateIds, ORDERED_AGREEMENT_TEMPLATE_IDS.slice(0, 3));
    assert.deepEqual(scope.assignedTraineeUserIds, [String(traineeUserId)]);
    assert.deepEqual(scope.assignedTraineeCandidateIds, [String(traineeCandId)]);
  } finally {
    restores.forEach((r) => r());
  }
});
