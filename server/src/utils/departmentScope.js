const Role = require('../models/Role');
const User = require('../models/User');
const { dispatchNotifications } = require('../services/notificationService');

const EXCLUDED_DEPARTMENT_TARGET_ROLES = ['admin', 'super admin'];
const VALID_DATA_SCOPES = ['all', 'department', 'self'];

const normalizeDataScope = (scope) => (VALID_DATA_SCOPES.includes(scope) ? scope : 'all');

const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeDepartmentName = (department) => String(department || '').trim();

const normalizeRole = (role) => String(role || '').trim().toLowerCase();

const departmentMatch = (department) => {
  const normalized = normalizeDepartmentName(department);
  if (!normalized) return null;
  return new RegExp(`^${escapeRegex(normalized)}$`, 'i');
};

const isExcludedAdminRole = (role) => EXCLUDED_DEPARTMENT_TARGET_ROLES.includes(normalizeRole(role));

const hasAssignedDepartment = (reqUser) => Boolean(normalizeDepartmentName(reqUser?.department));

const isDepartmentScopedUser = (reqUser) => Boolean(
  reqUser
  && !isExcludedAdminRole(reqUser.role)
  && reqUser.dataScope === 'department',
);

const isSelfScopedUser = (reqUser) => Boolean(
  reqUser
  && !isExcludedAdminRole(reqUser.role)
  && reqUser.dataScope === 'self',
);

const isRestrictedScopeUser = (reqUser) => isDepartmentScopedUser(reqUser) || isSelfScopedUser(reqUser);

const isSameDepartment = (deptA, deptB) => (
  Boolean(normalizeDepartmentName(deptA))
  && normalizeDepartmentName(deptA).toLowerCase() === normalizeDepartmentName(deptB).toLowerCase()
);

const buildDepartmentUserQuery = (reqUser, baseQuery = {}) => {
  if (isSelfScopedUser(reqUser)) {
    if (!reqUser?._id) return { ...baseQuery, _id: null };
    if (baseQuery._id !== undefined) {
      const rest = { ...baseQuery };
      delete rest._id;
      return {
        ...rest,
        $and: [...(Array.isArray(rest.$and) ? rest.$and : []), { _id: baseQuery._id }, { _id: reqUser._id }],
      };
    }
    return { ...baseQuery, _id: reqUser._id };
  }

  if (!isDepartmentScopedUser(reqUser)) return { ...baseQuery };

  const deptMatcher = departmentMatch(reqUser.department);
  if (!deptMatcher) {
    return { ...baseQuery, _id: null };
  }

  const scopedQuery = {
    ...baseQuery,
    department: deptMatcher,
  };

  if (typeof baseQuery.role === 'string') {
    if (isExcludedAdminRole(baseQuery.role)) {
      scopedQuery._id = null;
    }
  } else if (baseQuery.role && typeof baseQuery.role === 'object' && !Array.isArray(baseQuery.role)) {
    scopedQuery.role = {
      ...baseQuery.role,
      $nin: [...new Set([...(baseQuery.role.$nin || []), ...EXCLUDED_DEPARTMENT_TARGET_ROLES])],
    };
  } else {
    scopedQuery.role = { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES };
  }

  return scopedQuery;
};

const isTargetUserInDepartmentScope = (reqUser, targetUser) => {
  if (isSelfScopedUser(reqUser)) {
    const targetId = targetUser?._id || targetUser;
    return Boolean(targetId && reqUser?._id && String(targetId) === String(reqUser._id));
  }
  if (!isDepartmentScopedUser(reqUser)) return true;
  if (!targetUser || !hasAssignedDepartment(reqUser)) return false;
  if (isExcludedAdminRole(targetUser.role)) return false;

  return isSameDepartment(targetUser.department, reqUser.department);
};

const getDepartmentScopedUserIds = async (reqUser, baseQuery = { deletedAt: null }) => {
  if (isSelfScopedUser(reqUser)) {
    if (!reqUser?._id) return [];
    return User.find(buildDepartmentUserQuery(reqUser, baseQuery)).distinct('_id');
  }
  if (!isDepartmentScopedUser(reqUser)) return null;
  if (!hasAssignedDepartment(reqUser)) return [];
  return User.find(buildDepartmentUserQuery(reqUser, baseQuery)).distinct('_id');
};

const notifyDepartmentHeads = async ({
  department,
  excludeUserId = null,
  requiredPermission = '',
  requiredRoute = '',
  title,
  message,
  type = 'action',
  link = '',
  createdBy = null,
  metadata = {},
  sendEmail = false,
}) => {
  const normalizedDept = normalizeDepartmentName(department);
  if (!normalizedDept) return [];

  const deptRoles = await Role.find({ dataScope: 'department', isActive: true }).distinct('name');
  const scopeFilters = [{ dataScope: 'department' }];
  if (deptRoles.length > 0) {
    scopeFilters.push({ role: { $in: deptRoles } });
  }

  const andClauses = [{ $or: scopeFilters }];
  if (requiredPermission || requiredRoute) {
    const accessOr = [{ permissions: '*' }];
    if (requiredPermission) {
      accessOr.push({ permissions: requiredPermission });
      if (requiredPermission.endsWith('.read')) {
        accessOr.push({ permissions: requiredPermission.replace(/\.read$/, '.write') });
      }
    }
    if (requiredRoute) {
      accessOr.push({ allowedRoutes: requiredRoute });
    }
    andClauses.push({ $or: accessOr });
  }

  const query = {
    deletedAt: null,
    isActive: true,
    department: departmentMatch(normalizedDept),
    role: { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES },
    $and: andClauses,
  };

  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }

  const recipients = await User.find(query).distinct('_id');
  if (!recipients.length) return [];

  return dispatchNotifications({
    recipients,
    title,
    message,
    type,
    link,
    createdBy,
    metadata,
    sendEmail,
  });
};

module.exports = {
  EXCLUDED_DEPARTMENT_TARGET_ROLES,
  VALID_DATA_SCOPES,
  normalizeDataScope,
  escapeRegex,
  normalizeDepartmentName,
  departmentMatch,
  isExcludedAdminRole,
  hasAssignedDepartment,
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  isSameDepartment,
  buildDepartmentUserQuery,
  isTargetUserInDepartmentScope,
  getDepartmentScopedUserIds,
  notifyDepartmentHeads,
};
