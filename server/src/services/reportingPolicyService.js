const User = require('../models/User');
const Role = require('../models/Role');
const Department = require('../models/Department');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const ReportingPolicy = require('../models/ReportingPolicy');
const { sanitizeRoutes, permissionsForRoutes } = require('../utils/routePermissions');
const { departmentMatch } = require('../utils/departmentScope');

const AGREEMENTS_ROUTE = '/manage-interviews?section=agreements';

const ORDERED_AGREEMENT_TEMPLATE_IDS = Object.freeze([
  'policy',
  'assessment',
  'salary',
  'offer',
  'nda',
  'revision',
  'appointment',
  'performance_leave',
  'relieving',
  'fnf',
  'acknowledgement',
]);

const normalizeRole = (role) => String(role || '').trim().toLowerCase();
const isHrDepartmentName = (department) => /^(human\s*resources?|hr)$/i.test(String(department || '').trim());

const getHrDepartmentDoc = async () =>
  Department.findOne({ name: /^(human\s*resources?|hr)$/i, isActive: true })
    .select('name headName')
    .lean();

const isHrDepartmentHeadOrAdmin = (reqUser, hrDeptDoc = null) => {
  if (!reqUser) return false;
  const role = normalizeRole(reqUser.role);
  if (role === 'super admin' || role === 'admin') return true;

  if (!isHrDepartmentName(reqUser.department)) return false;

  const isHeadByName = Boolean(
    hrDeptDoc?.headName &&
      reqUser.name &&
      String(hrDeptDoc.headName).trim().toLowerCase() === String(reqUser.name).trim().toLowerCase()
  );

  if (isHeadByName) return true;
  if (['hr head', 'department head', 'hr', 'manager'].includes(role)) return true;
  if (reqUser.dataScope === 'department') return true;

  return false;
};

const isFullAgreementAdmin = (reqUser, hrDeptDoc = null) => {
  if (!reqUser) return false;
  const role = normalizeRole(reqUser.role);
  if (role === 'super admin' || role === 'admin') return true;
  if (role === 'hr' && reqUser.dataScope !== 'self') return true;
  return isHrDepartmentHeadOrAdmin(reqUser, hrDeptDoc);
};

const syncReportingManagerRouteAccess = async (managerId) => {
  if (!managerId) return null;

  const [userCount, candCount, activePolicy, user] = await Promise.all([
    User.countDocuments({ reportingManager: managerId, deletedAt: null, isActive: true }),
    RecruitmentManagement.countDocuments({ reportingManager: managerId }),
    ReportingPolicy.exists({ manager: managerId, isActive: { $ne: false } }),
    User.findById(managerId),
  ]);

  if (!user) return null;

  const assignedCount = userCount + candCount;
  const shouldHaveAccess = assignedCount > 0 || Boolean(activePolicy);
  const roleDoc = await Role.findOne({ name: user.role, isActive: true })
    .select('allowedRoutes permissions')
    .lean();

  const roleHasAgreementsRoute = Boolean(
    roleDoc?.allowedRoutes?.includes(AGREEMENTS_ROUTE) ||
      roleDoc?.allowedRoutes?.includes('/manage-interviews')
  );

  if (shouldHaveAccess) {
    await ReportingPolicy.findOneAndUpdate(
      { manager: managerId },
      {
        $setOnInsert: {
          manager: managerId,
          agreementLimit: 3,
          allowedTemplateIds: ORDERED_AGREEMENT_TEMPLATE_IDS.slice(0, 3),
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );

    const existingRoutes = Array.isArray(user.allowedRoutes) ? user.allowedRoutes : [];
    const alreadyHasRoute =
      existingRoutes.includes(AGREEMENTS_ROUTE) ||
      existingRoutes.includes('/manage-interviews') ||
      roleHasAgreementsRoute;

    if (!alreadyHasRoute) {
      const nextRoutes = sanitizeRoutes([...existingRoutes, AGREEMENTS_ROUTE]);
      const nextPermissions = [
        ...new Set([
          ...(Array.isArray(user.permissions) ? user.permissions : []),
          ...permissionsForRoutes([AGREEMENTS_ROUTE]),
        ]),
      ];
      user.allowedRoutes = nextRoutes;
      user.permissions = nextPermissions;
      user.autoGrantedAgreementsRoute = true;
      await user.save();
    }
  } else if (user.autoGrantedAgreementsRoute) {
    const existingRoutes = Array.isArray(user.allowedRoutes) ? user.allowedRoutes : [];
    const nextRoutes = sanitizeRoutes(existingRoutes.filter((r) => r !== AGREEMENTS_ROUTE));
    const rolePerms = Array.isArray(roleDoc?.permissions) ? roleDoc.permissions : [];
    user.allowedRoutes = nextRoutes;
    user.permissions = [...new Set([...rolePerms, ...permissionsForRoutes(nextRoutes)])];
    user.autoGrantedAgreementsRoute = false;
    await user.save();
  }

  return { assignedCount, autoGrantedAgreementsRoute: user.autoGrantedAgreementsRoute };
};

const getReportingManagerScope = async (reqUser) => {
  if (!reqUser?._id) {
    return {
      canManageReportingPolicy: false,
      isReportingManagerScoped: true,
      agreementLimit: 0,
      allowedTemplateIds: [],
      assignedTraineeUserIds: [],
      assignedTraineeCandidateIds: [],
      assignedUsers: [],
      assignedCandidates: [],
    };
  }

  const hrDeptDoc = await getHrDepartmentDoc();
  const canManageReportingPolicy = isHrDepartmentHeadOrAdmin(reqUser, hrDeptDoc);
  const fullAdmin = isFullAgreementAdmin(reqUser, hrDeptDoc);

  if (fullAdmin) {
    return {
      canManageReportingPolicy,
      isReportingManagerScoped: false,
      agreementLimit: null,
      allowedTemplateIds: [...ORDERED_AGREEMENT_TEMPLATE_IDS],
      assignedTraineeUserIds: [],
      assignedTraineeCandidateIds: [],
      assignedUsers: [],
      assignedCandidates: [],
    };
  }

  const policy = await ReportingPolicy.findOne({ manager: reqUser._id }).lean();
  const hasActivePolicy = Boolean(policy && policy.isActive !== false);
  const deptMatcher = hasActivePolicy && reqUser.department ? departmentMatch(reqUser.department) : null;

  const userOrClauses = [{ reportingManager: reqUser._id }];
  if (deptMatcher) {
    userOrClauses.push({
      department: deptMatcher,
      $and: [
        { $or: [{ reportingManager: null }, { reportingManager: { $exists: false } }] },
        {
          $or: [
            { employmentType: { $in: ['Intern', 'Probation'] } },
            { probationStatus: { $in: ['In Probation', 'Extended'] } },
            { role: { $in: ['intern', 'trainee'] } },
          ],
        },
      ],
    });
  }

  const assignedUsers = await User.find({
    deletedAt: null,
    isActive: true,
    $or: userOrClauses,
  })
    .select(
      'name email employeeId department designation branch officeLocation role employmentType probationStatus probationCandidateId reportingManager'
    )
    .lean();

  const assignedUserIds = assignedUsers.map((u) => u._id);
  const linkedCandIds = assignedUsers.map((u) => u.probationCandidateId).filter(Boolean);

  const candOrClauses = [{ reportingManager: reqUser._id }];
  if (assignedUserIds.length) {
    candOrClauses.push({ convertedUserId: { $in: assignedUserIds } });
  }
  if (linkedCandIds.length) {
    candOrClauses.push({ _id: { $in: linkedCandIds } });
  }
  if (deptMatcher) {
    candOrClauses.push({
      department: deptMatcher,
      $and: [
        { $or: [{ reportingManager: null }, { reportingManager: { $exists: false } }] },
        {
          $or: [
            { stage: 'Training & Probation' },
            { status: { $in: ['In Training', 'All Trainees', 'Ongoing', 'Completed', 'Probation', 'Moved to Probation'] } },
            { probationStatus: { $in: ['In Probation', 'Extended'] } },
          ],
        },
      ],
    });
  }

  const assignedCandidates = await RecruitmentManagement.find({ $or: candOrClauses })
    .select(
      'candidateName email phoneNumber candidatePost positionAppliedFor branch department stage status preJoiningStatus preJoiningCompletedAt convertedUserId probationStatus reportingManager'
    )
    .lean();

  const hasAssignedTrainees = assignedUsers.length > 0 || assignedCandidates.length > 0;

  let agreementLimit = 0;
  let allowedTemplateIds = [];
  if (hasAssignedTrainees || (policy && policy.isActive !== false)) {
    if (policy && policy.isActive === false) {
      agreementLimit = 0;
      allowedTemplateIds = [];
    } else if (Array.isArray(policy?.allowedTemplateIds) && policy.allowedTemplateIds.length > 0) {
      const allowedSet = new Set(policy.allowedTemplateIds);
      allowedTemplateIds = ORDERED_AGREEMENT_TEMPLATE_IDS.filter((id) => allowedSet.has(id));
      agreementLimit = allowedTemplateIds.length;
    } else {
      const rawLimit = Number(policy?.agreementLimit ?? 3);
      agreementLimit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(ORDERED_AGREEMENT_TEMPLATE_IDS.length, rawLimit))
        : 3;
      allowedTemplateIds = ORDERED_AGREEMENT_TEMPLATE_IDS.slice(0, agreementLimit);
    }
  }

  return {
    canManageReportingPolicy: false,
    isReportingManagerScoped: true,
    agreementLimit,
    allowedTemplateIds,
    assignedTraineeUserIds: assignedUserIds.map((id) => String(id)),
    assignedTraineeCandidateIds: assignedCandidates.map((c) => String(c._id)),
    assignedUsers,
    assignedCandidates,
  };
};

module.exports = {
  AGREEMENTS_ROUTE,
  ORDERED_AGREEMENT_TEMPLATE_IDS,
  isHrDepartmentHeadOrAdmin,
  isFullAgreementAdmin,
  syncReportingManagerRouteAccess,
  getReportingManagerScope,
};
