const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const User = require('../models/User');
const Department = require('../models/Department');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const ReportingPolicy = require('../models/ReportingPolicy');
const { writeAuditLog } = require('../services/auditService');
const {
  ORDERED_AGREEMENT_TEMPLATE_IDS,
  getReportingManagerScope,
  syncReportingManagerRouteAccess,
} = require('../services/reportingPolicyService');

const assertCanManageReportingPolicy = async (reqUser) => {
  const scope = await getReportingManagerScope(reqUser);
  if (!scope.canManageReportingPolicy) {
    throw new AppError(
      'Only the HR Department Head or an Administrator can manage Reporting & Policy',
      403,
      'FORBIDDEN'
    );
  }
  return scope;
};

const getReportingPolicyContext = asyncHandler(async (req, res) => {
  const scope = await getReportingManagerScope(req.user);

  if (!scope.canManageReportingPolicy) {
    return res.json({
      canManageReportingPolicy: false,
      isReportingManagerScoped: scope.isReportingManagerScoped,
      agreementLimit: scope.agreementLimit,
      allowedTemplateIds: scope.allowedTemplateIds,
      assignedTraineeUserIds: scope.assignedTraineeUserIds,
      assignedTraineeCandidateIds: scope.assignedTraineeCandidateIds,
      assignedUsers: scope.assignedUsers,
      assignedCandidates: scope.assignedCandidates,
      managers: [],
      policies: [],
      trainees: [],
    });
  }

  const [managers, policies, traineeUsers, traineeCandidates, deptDocs] = await Promise.all([
    User.find({ deletedAt: null, isActive: true })
      .select(
        'name email employeeId role department designation officeLocation allowedRoutes autoGrantedAgreementsRoute'
      )
      .sort({ name: 1 })
      .lean(),
    ReportingPolicy.find({})
      .populate('manager', 'name email employeeId role department designation')
      .populate('updatedBy', 'name email')
      .lean(),
    User.find({
      deletedAt: null,
      isActive: true,
      $or: [
        { employmentType: { $in: ['Intern', 'Probation'] } },
        { probationStatus: { $in: ['In Probation', 'Extended'] } },
        { role: { $in: ['intern', 'trainee'] } },
      ],
    })
      .select(
        'name email employeeId role department designation branch officeLocation employmentType probationStatus probationCandidateId reportingManager'
      )
      .populate('reportingManager', 'name email employeeId role department')
      .sort({ createdAt: -1 })
      .lean(),
    RecruitmentManagement.find({
      $or: [
        { stage: 'Training & Probation' },
        { status: { $in: ['In Training', 'All Trainees', 'Ongoing', 'Completed', 'Probation', 'Moved to Probation'] } },
        { probationStatus: { $in: ['In Probation', 'Extended'] } },
      ],
    })
      .select(
        'candidateName email phoneNumber candidatePost positionAppliedFor branch department stage status preJoiningStatus convertedUserId probationStatus reportingManager'
      )
      .populate('reportingManager', 'name email employeeId role department')
      .sort({ createdAt: -1 })
      .lean(),
    Department.find({ isActive: true }).select('name').sort({ name: 1 }).lean(),
  ]);

  const linkedCandidateIds = new Set(
    traineeUsers.map((u) => String(u.probationCandidateId || '')).filter(Boolean)
  );
  const linkedUserIds = new Set(traineeUsers.map((u) => String(u._id)));

  const normalizedTrainees = [
    ...traineeUsers.map((u) => ({
      _id: u._id,
      traineeType: 'user',
      name: u.name,
      email: u.email,
      code: u.employeeId || '',
      department: u.department || 'General',
      designation: u.designation || 'Trainee',
      branch: u.branch || u.officeLocation || 'Ahmedabad',
      stageLabel: u.employmentType === 'Intern' ? 'Trainee' : u.probationStatus || u.employmentType,
      reportingManager: u.reportingManager || null,
      reportingManagerId: u.reportingManager?._id ? String(u.reportingManager._id) : '',
      linkedCandidateId: u.probationCandidateId ? String(u.probationCandidateId) : '',
    })),
    ...traineeCandidates
      .filter((c) => {
        if (linkedCandidateIds.has(String(c._id))) return false;
        if (c.convertedUserId && linkedUserIds.has(String(c.convertedUserId))) return false;
        return true;
      })
      .map((c) => ({
        _id: c._id,
        traineeType: 'candidate',
        name: c.candidateName,
        email: c.email || '',
        code: '',
        department: c.department || 'Operations',
        designation: c.candidatePost || c.positionAppliedFor || 'Trainee',
        branch: c.branch || 'Ahmedabad',
        stageLabel: c.status || c.stage || 'In Training',
        reportingManager: c.reportingManager || null,
        reportingManagerId: c.reportingManager?._id ? String(c.reportingManager._id) : '',
        linkedCandidateId: String(c._id),
      })),
  ];

  const departmentSet = new Set();
  deptDocs.forEach((d) => {
    if (d?.name) departmentSet.add(String(d.name).trim());
  });
  managers.forEach((m) => {
    if (m?.department) departmentSet.add(String(m.department).trim());
  });
  normalizedTrainees.forEach((t) => {
    if (t?.department) departmentSet.add(String(t.department).trim());
  });

  return res.json({
    canManageReportingPolicy: true,
    isReportingManagerScoped: false,
    agreementLimit: null,
    allowedTemplateIds: [...ORDERED_AGREEMENT_TEMPLATE_IDS],
    departments: [...departmentSet].filter(Boolean).sort((a, b) => a.localeCompare(b)),
    managers,
    policies,
    trainees: normalizedTrainees,
  });
});

const assignTraineeReportingManager = asyncHandler(async (req, res) => {
  await assertCanManageReportingPolicy(req.user);

  const { traineeType, traineeId } = req.params;
  if (!['user', 'candidate'].includes(traineeType)) {
    throw new AppError('Invalid trainee type', 400, 'INVALID_TRAINEE_TYPE');
  }
  validators.objectId(traineeId, 'traineeId');

  const rawManagerId = req.body.reportingManagerId ? String(req.body.reportingManagerId).trim() : '';
  if (rawManagerId) {
    validators.objectId(rawManagerId, 'reportingManagerId');
    const managerExists = await User.exists({ _id: rawManagerId, deletedAt: null, isActive: true });
    if (!managerExists) {
      throw new AppError('Selected reporting manager not found or inactive', 404, 'MANAGER_NOT_FOUND');
    }
  }

  const nextManagerId = rawManagerId || null;
  let previousManagerId = null;

  if (traineeType === 'user') {
    const traineeUser = await User.findOne({ _id: traineeId, deletedAt: null });
    if (!traineeUser) {
      throw new AppError('Trainee user not found', 404, 'TRAINEE_NOT_FOUND');
    }
    if (nextManagerId && String(traineeUser._id) === String(nextManagerId)) {
      throw new AppError('A trainee cannot be assigned as their own reporting manager', 400, 'INVALID_MANAGER');
    }

    previousManagerId = traineeUser.reportingManager ? String(traineeUser.reportingManager) : null;
    traineeUser.reportingManager = nextManagerId;
    await traineeUser.save();

    if (traineeUser.probationCandidateId) {
      await RecruitmentManagement.updateOne(
        { _id: traineeUser.probationCandidateId },
        { $set: { reportingManager: nextManagerId } }
      );
    }
  } else {
    const traineeCandidate = await RecruitmentManagement.findById(traineeId);
    if (!traineeCandidate) {
      throw new AppError('Trainee candidate not found', 404, 'CANDIDATE_NOT_FOUND');
    }
    previousManagerId = traineeCandidate.reportingManager ? String(traineeCandidate.reportingManager) : null;
    traineeCandidate.reportingManager = nextManagerId;
    await traineeCandidate.save();

    if (traineeCandidate.convertedUserId) {
      await User.updateOne(
        { _id: traineeCandidate.convertedUserId, deletedAt: null },
        { $set: { reportingManager: nextManagerId } }
      );
    }
  }

  if (nextManagerId && req.body.agreementLimit !== undefined) {
    const limitNum = Number(req.body.agreementLimit);
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > ORDERED_AGREEMENT_TEMPLATE_IDS.length) {
      throw new AppError(
        `agreementLimit must be an integer between 1 and ${ORDERED_AGREEMENT_TEMPLATE_IDS.length}`,
        400,
        'INVALID_AGREEMENT_LIMIT'
      );
    }
    await ReportingPolicy.findOneAndUpdate(
      { manager: nextManagerId },
      {
        $set: {
          agreementLimit: limitNum,
          isActive: true,
          updatedBy: req.user._id,
        },
      },
      { upsert: true, new: true }
    );
  }

  const affectedManagers = new Set();
  if (previousManagerId && previousManagerId !== nextManagerId) {
    affectedManagers.add(previousManagerId);
  }
  if (nextManagerId) {
    affectedManagers.add(nextManagerId);
  }

  const routeSyncResults = {};
  for (const mgrId of affectedManagers) {
    routeSyncResults[mgrId] = await syncReportingManagerRouteAccess(mgrId);
  }

  await writeAuditLog(req, 'reporting_manager_assigned', 'ReportingPolicy', traineeId, {
    traineeType,
    previousManagerId,
    nextManagerId,
    routeSyncResults,
  });

  res.json({
    message: nextManagerId
      ? 'Reporting manager assigned and route access updated'
      : 'Reporting manager unassigned and route access synced',
    previousManagerId,
    reportingManagerId: nextManagerId,
    routeSyncResults,
  });
});

const upsertReportingManagerPolicy = asyncHandler(async (req, res) => {
  await assertCanManageReportingPolicy(req.user);

  const { managerId } = req.params;
  validators.objectId(managerId, 'managerId');

  const managerExists = await User.exists({ _id: managerId, deletedAt: null, isActive: true });
  if (!managerExists) {
    throw new AppError('Manager user not found or inactive', 404, 'MANAGER_NOT_FOUND');
  }

  let resolvedAllowedIds = [];
  if (Array.isArray(req.body.allowedTemplateIds)) {
    const requestedSet = new Set(req.body.allowedTemplateIds.map((id) => String(id).trim()));
    resolvedAllowedIds = ORDERED_AGREEMENT_TEMPLATE_IDS.filter((id) => requestedSet.has(id));
    if (resolvedAllowedIds.length === 0) {
      throw new AppError('Select at least 1 agreement template', 400, 'INVALID_AGREEMENT_LIMIT');
    }
  } else {
    const limitNum = Number(req.body.agreementLimit);
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > ORDERED_AGREEMENT_TEMPLATE_IDS.length) {
      throw new AppError(
        `agreementLimit must be an integer between 1 and ${ORDERED_AGREEMENT_TEMPLATE_IDS.length}`,
        400,
        'INVALID_AGREEMENT_LIMIT'
      );
    }
    resolvedAllowedIds = ORDERED_AGREEMENT_TEMPLATE_IDS.slice(0, limitNum);
  }

  const limitNum = resolvedAllowedIds.length;
  const notes = validators.optionalString(req.body.notes, 'notes', { max: 500 }) ?? '';
  const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : true;

  const policy = await ReportingPolicy.findOneAndUpdate(
    { manager: managerId },
    {
      $set: {
        agreementLimit: limitNum,
        allowedTemplateIds: resolvedAllowedIds,
        isActive,
        notes,
        updatedBy: req.user._id,
      },
    },
    { upsert: true, new: true }
  )
    .populate('manager', 'name email employeeId role department designation')
    .populate('updatedBy', 'name email')
    .lean();

  const routeSync = isActive ? await syncReportingManagerRouteAccess(managerId) : await syncReportingManagerRouteAccess(managerId);

  await writeAuditLog(req, 'reporting_policy_updated', 'ReportingPolicy', managerId, {
    agreementLimit: limitNum,
    isActive,
    routeSync,
  });

  res.json({
    message: 'Reporting manager agreement policy updated and Agreements access synced',
    policy,
    routeSync,
  });
});

const removeReportingManagerPolicy = asyncHandler(async (req, res) => {
  await assertCanManageReportingPolicy(req.user);

  const { managerId } = req.params;
  validators.objectId(managerId, 'managerId');

  await Promise.all([
    ReportingPolicy.deleteOne({ manager: managerId }),
    User.updateMany({ reportingManager: managerId }, { $set: { reportingManager: null } }),
    RecruitmentManagement.updateMany({ reportingManager: managerId }, { $set: { reportingManager: null } }),
  ]);

  const routeSync = await syncReportingManagerRouteAccess(managerId);

  await writeAuditLog(req, 'reporting_policy_removed', 'ReportingPolicy', managerId, {
    routeSync,
  });

  res.json({
    message: 'Reporting manager removed and route access synced',
    routeSync,
  });
});

module.exports = {
  getReportingPolicyContext,
  assignTraineeReportingManager,
  upsertReportingManagerPolicy,
  removeReportingManagerPolicy,
};
