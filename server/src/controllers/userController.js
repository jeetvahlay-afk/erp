const fs = require('fs');
const path = require('path');
const { isValidId } = require('../db/helpers');
const User = require('../models/User');
const Role = require('../models/Role');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const { dispatchNotifications } = require('../services/notificationService');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const pick = require('../utils/pick');
const validators = require('../validation/validators');
const { sendStoredFile } = require('../models/shared/storedFileSchema');
const { permissionsForRoutes, sanitizeRoutes } = require('../utils/routePermissions');
const { writeAuditLog } = require('../services/auditService');
const cacheService = require('../redis/cacheService');
const { invalidateUserAuthCache } = require('../middleware/authMiddleware');
const {
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  isExcludedAdminRole,
  isSameDepartment,
  normalizeDataScope,
  buildDepartmentUserQuery,
  isTargetUserInDepartmentScope,
} = require('../utils/departmentScope');

const ADMIN_UPDATABLE_FIELDS = [
  'email', 'username', 'emergencyName', 'emergencyPhone', 'currentAddress', 'permanentAddress',
  'dob', 'gender', 'bloodGroup', 'role', 'firstName', 'lastName', 'name', 'allowedRoutes', 'phone',
  'baseSalary', 'salaryDays', 'officeLocation', 'shift', 'department', 'documents', 'employeeId', 'permissions', 'designation',
  'joiningDate', 'employmentType', 'probationStartDate', 'probationDurationMonths', 'probationTrainingDays', 'probationStatus', 'officialConversionDate', 'probationCandidateId', 'company', 'profileImage', 'bio', 'reportingManager',
  'bankInformation', 'familyInformation', 'education', 'experience', 'separationType', 'exitDate',
  'exitReason', 'isActive', 'reactivationDate', 'reactivationReason', 'statusHistory',
];

const APPEARANCE_KEYS = new Set([
  'mode', 'primaryColor', 'secondaryColor', 'accentColor', 'successColor', 'dangerColor',
  'warningColor', 'infoColor', 'sidebarColor', 'navbarColor', 'backgroundColor', 'cardColor',
  'borderColor', 'tableHeaderColor', 'hoverColor', 'linkColor', 'iconColor', 'fontFamily',
  'fontSize', 'headingScale', 'lineHeight', 'letterSpacing', 'fontWeight', 'borderRadius',
  'density', 'sidebarWidth', 'contentWidth', 'navbarHeight', 'gapScale', 'animationSpeed',
  'shadowIntensity', 'blurIntensity', 'glassEffect',
]);

const sanitizeAppearance = (value) => {
  validators.ensure(value && typeof value === 'object' && !Array.isArray(value), 'appearance must be an object', 'appearance');
  return Object.fromEntries(Object.entries(value).filter(([key, entry]) => (
    APPEARANCE_KEYS.has(key)
    && ['string', 'number', 'boolean'].includes(typeof entry)
  )));
};

const getMyPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('preferences').lean();
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  res.json(user.preferences || {});
});

const updateMyPreferences = asyncHandler(async (req, res) => {
  const current = await User.findById(req.user._id).select('preferences');
  if (!current) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

  const nextPreferences = { ...(current.preferences || {}) };
  if (req.body.appearance !== undefined) {
    nextPreferences.appearance = {
      ...(nextPreferences.appearance || {}),
      ...sanitizeAppearance(req.body.appearance),
    };
  }
  if (req.body.navigation !== undefined) {
    validators.ensure(req.body.navigation && typeof req.body.navigation === 'object', 'navigation must be an object', 'navigation');
    const favorites = Array.isArray(req.body.navigation.favorites)
      ? [...new Set(req.body.navigation.favorites.map(String))].slice(0, 20)
      : (nextPreferences.navigation?.favorites || []);
    const recent = Array.isArray(req.body.navigation.recent)
      ? [...new Set(req.body.navigation.recent.map(String))].slice(0, 12)
      : (nextPreferences.navigation?.recent || []);
    nextPreferences.navigation = { favorites, recent };
  }

  current.preferences = nextPreferences;
  current.markModified('preferences');
  await current.save({ validateBeforeSave: false });
  res.json({ message: 'Preferences updated successfully', data: current.preferences });
});


const buildInitialsAvatarSvg = (name = 'User') => {
  const initials = String(name || 'User')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
    .replace(/[<>&"']/g, '') || 'U';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#eef2ff"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#4f46e5" font-family="Inter,system-ui,sans-serif" font-size="34" font-weight="700">${initials}</text></svg>`;
};

const getUserAvatar = asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  let user = null;
  if (isValidId(targetId)) {
    user = await User.findOne({ _id: targetId, deletedAt: null }).select('name profileImage').lean();
  }
  if (!user) {
    user = await User.findOne({ employeeId: targetId, deletedAt: null }).select('name profileImage').lean();
  }
  const filePath = user?.profileImage
    ? path.resolve(__dirname, '../../uploads/avatars', path.basename(user.profileImage))
    : null;
  if (!filePath || !fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.status(200).send(buildInitialsAvatarSvg(user?.name));
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(filePath);
});

const uploadProfileAvatar = asyncHandler(async (req, res) => {
  validators.ensure(req.file?.filename, 'Profile image is required', 'profileImage');
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { profileImage: req.file.filename } }, { returnDocument: 'after' });
  res.json({ message: 'Profile photo updated', profileImage: user.profileImage });
});

const updateUserAvatarById = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  validators.ensure(req.file?.filename, 'Profile image is required', 'profileImage');
  const targetUser = await User.findById(req.params.id);
  if (!targetUser || targetUser.deletedAt) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only update employees within your assigned department', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can modify another super admin', 403, 'FORBIDDEN');
  }

  if (targetUser.profileImage) {
    try {
      const oldPath = path.resolve(__dirname, '../../uploads/avatars', path.basename(targetUser.profileImage));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch (_) {}
  }

  targetUser.profileImage = req.file.filename;
  await targetUser.save({ validateBeforeSave: false });
  await writeAuditLog(req, 'user.avatar_updated', 'User', targetUser._id);
  res.json({ message: 'Profile photo updated successfully', profileImage: targetUser.profileImage });
});

const deleteUserAvatarById = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const targetUser = await User.findById(req.params.id);
  if (!targetUser || targetUser.deletedAt) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only update employees within your assigned department', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can modify another super admin', 403, 'FORBIDDEN');
  }

  if (targetUser.profileImage) {
    try {
      const oldPath = path.resolve(__dirname, '../../uploads/avatars', path.basename(targetUser.profileImage));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch (_) {}
  }

  targetUser.profileImage = '';
  await targetUser.save({ validateBeforeSave: false });
  await writeAuditLog(req, 'user.avatar_removed', 'User', targetUser._id);
  res.json({ message: 'Profile photo removed successfully', profileImage: '' });
});

const uploadMyDocument = asyncHandler(async (req, res) => {
  validators.ensure(req.file?.buffer, 'Document file is required', 'document');
  const document = {
    name: req.file.originalname,
    filename: req.file.originalname,
    size: String(req.file.size),
    type: req.file.mimetype,
    data: req.file.buffer,
    date: new Date(),
  };
  const user = await User.findByIdAndUpdate(req.user._id, { $push: { documents: document } }, { returnDocument: 'after' });
  const savedDoc = user.documents[user.documents.length - 1];
  const { data: _buf, ...meta } = typeof savedDoc?.toObject === 'function' ? savedDoc.toObject() : savedDoc;
  res.status(201).json(meta);
});

const uploadUserDocument = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  validators.ensure(req.file?.buffer, 'Document file is required', 'document');
  const existing = await User.findById(req.params.id).select('department role deletedAt');
  if (!existing || existing.deletedAt) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, existing)) {
    throw new AppError('You can only upload documents for employees in your assigned department', 403, 'FORBIDDEN');
  }
  const document = {
    name: req.file.originalname,
    filename: req.file.originalname,
    size: String(req.file.size),
    type: req.file.mimetype,
    data: req.file.buffer,
    date: new Date(),
  };
  const user = await User.findByIdAndUpdate(req.params.id, { $push: { documents: document } }, { returnDocument: 'after' });
  if (!user) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');
  const savedDoc = user.documents[user.documents.length - 1];
  const { data: _buf, ...meta } = typeof savedDoc?.toObject === 'function' ? savedDoc.toObject() : savedDoc;
  res.status(201).json(meta);
});

const downloadUserDocument = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const isSelf = String(req.user._id) === String(req.params.id);
  const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
  const isPrivileged = ['super admin', 'admin', 'hr'].includes(String(req.user.role).toLowerCase())
    || perms.includes('employees.read')
    || perms.includes('employees.write')
    || perms.includes('*');
  if (!isSelf && !isPrivileged) {
    throw new AppError('You do not have permission to view this document', 403, 'FORBIDDEN');
  }

  const user = await User.findById(req.params.id).select('+documents.data').lean();
  if (!user || user.deletedAt) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');
  if (!isSelf && !isTargetUserInDepartmentScope(req.user, user)) {
    throw new AppError('You can only view documents for employees in your assigned department', 403, 'FORBIDDEN');
  }

  const doc = user.documents?.find((d) => String(d._id) === String(req.params.docId));
  if (!doc) throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');

  if (!sendStoredFile(res, { data: doc.data, mimeType: doc.type, originalName: doc.name }, { disposition: 'attachment', fallbackName: 'document' })) {
    throw new AppError('Document file is unavailable in database', 404, 'FILE_NOT_FOUND');
  }
});

const deleteUserDocument = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const user = await User.findById(req.params.id);
  if (!user || user.deletedAt) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, user)) {
    throw new AppError('You can only delete documents for employees in your assigned department', 403, 'FORBIDDEN');
  }

  const doc = user.documents?.find((d) => String(d._id) === String(req.params.docId));
  if (!doc) throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');

  user.documents = user.documents.filter((d) => String(d._id) !== String(req.params.docId));
  await user.save();

  res.json({ message: 'Document deleted successfully' });
});

const getUsers = asyncHandler(async (req, res) => {
  let query = { deletedAt: null };
  if (req.query.role) query.role = String(req.query.role).toLowerCase();
  if (req.query.isActive !== undefined) query.isActive = req.query.isActive === 'true';
  if (isRestrictedScopeUser(req.user)) {
    query = buildDepartmentUserQuery(req.user, query);
  } else if (req.query.department) {
    query.department = req.query.department;
  }
  if (req.query.search) query.$text = { $search: String(req.query.search).trim() };

  const sort = req.query.sort === 'oldest' ? { createdAt: 1 } : { createdAt: -1 };
  const pageRequested = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 500);

  const allowedUserSelectFields = new Set([
    '_id', 'id', 'name', 'firstName', 'lastName', 'email', 'username', 'employeeId',
    'role', 'department', 'designation', 'phone', 'profileImage', 'isActive',
    'joiningDate', 'employmentType', 'probationStatus', 'officeLocation', 'shift',
    'reportingManager', 'dataScope', 'allowedRoutes', 'permissions', 'createdAt',
  ]);
  const requestedFields = req.query.fields
    ? String(req.query.fields)
      .split(',')
      .map((f) => f.trim())
      .filter((f) => allowedUserSelectFields.has(f))
    : [];

  const cursor = User.find(query).sort(sort);
  if (typeof cursor.select === 'function') {
    if (requestedFields.length > 0) {
      const projection = [...new Set(['_id', 'role', 'allowedRoutes', ...requestedFields])].join(' ');
      cursor.select(projection);
    } else {
      cursor.select('-preferences -documents -statusHistory -education -experience -familyInformation -bankInformation');
    }
  }
  if (pageRequested) cursor.skip((page - 1) * limit).limit(limit);
  const users = await cursor.lean();

  const activeRoles = await cacheService.withCache('roles:active-routes', 120, () => (
    Role.find({ isActive: true }).select('name allowedRoutes').lean()
  ));
  const roleRouteMap = new Map(activeRoles.map((r) => [String(r.name).toLowerCase(), r.allowedRoutes || []]));
  const withEffectiveRoutes = (list) => list.map((u) => {
    const roleRoutes = roleRouteMap.get(String(u.role || '').toLowerCase()) || [];
    if (!roleRoutes.length) return u;
    return {
      ...u,
      allowedRoutes: sanitizeRoutes([...new Set([...roleRoutes, ...(u.allowedRoutes || [])])]),
    };
  });

  const effectiveUsers = withEffectiveRoutes(users);
  if (!pageRequested) return res.json(effectiveUsers);
  const total = await User.countDocuments(query);
  return res.json({ items: effectiveUsers, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const getUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  res.json(user);
});

const updateUserProfile = asyncHandler(async (req, res) => {
  const currentPassword = validators.requiredString(req.body.currentPassword, 'currentPassword', { max: 128 });
  const newPassword = validators.password(req.body.password || req.body.newPassword);
  const user = await User.findById(req.user._id).select('+password +tokenVersion');

  if (!user || !(await user.matchPassword(currentPassword))) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }
  user.password = newPassword;
  await user.save();
  invalidateUserAuthCache(user._id);
  await writeAuditLog(req, 'user.password_changed', 'User', user._id);
  const clearOptions = {
    path: '/',
    domain: env.cookieDomain,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
  };
  res.clearCookie(env.sessionCookieName, clearOptions);
  res.clearCookie(env.csrfCookieName, clearOptions);
  res.json({ message: 'Password updated successfully. Please sign in again' });
});

const deleteUser = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const targetUser = await User.findById(req.params.id).select('+tokenVersion');
  if (!targetUser || targetUser.deletedAt) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (targetUser._id.equals(req.user._id)) throw new AppError('You cannot delete your own account', 400, 'SELF_DELETE_BLOCKED');
  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only delete employees within your assigned department', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can delete another super admin', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin') {
    const activeSuperAdmins = await User.countDocuments({ role: 'super admin', isActive: true, deletedAt: null });
    if (activeSuperAdmins <= 1) throw new AppError('The final active super admin cannot be deleted', 409, 'LAST_SUPER_ADMIN');
  }

  targetUser.isActive = false;
  targetUser.deletedAt = new Date();
  targetUser.tokenVersion += 1;
  await targetUser.save({ validateBeforeSave: false });
  invalidateUserAuthCache(targetUser._id);
  await writeAuditLog(req, 'user.deleted', 'User', targetUser._id, { email: targetUser.email });
  res.json({ message: 'User archived successfully' });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  validators.ensure(typeof req.body.isActive === 'boolean', 'isActive must be a boolean', 'isActive');
  const targetUser = await User.findById(req.params.id).select('+tokenVersion');
  if (!targetUser || targetUser.deletedAt) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (targetUser._id.equals(req.user._id) && !req.body.isActive) {
    throw new AppError('You cannot disable your own account', 400, 'SELF_DISABLE_BLOCKED');
  }
  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only modify employees within your assigned department', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can modify another super admin', 403, 'FORBIDDEN');
  }

  targetUser.isActive = req.body.isActive;
  if (!Array.isArray(targetUser.statusHistory)) {
    targetUser.statusHistory = [];
  }

  if (!targetUser.isActive) {
    targetUser.tokenVersion += 1;
    targetUser.separationType = req.body.separationType ? String(req.body.separationType).trim() : 'Deactivated';
    targetUser.exitDate = req.body.exitDate ? new Date(req.body.exitDate) : new Date();
    targetUser.exitReason = req.body.exitReason
      ? String(req.body.exitReason).trim()
      : (req.body.reason ? String(req.body.reason).trim() : '');

    targetUser.statusHistory.push({
      action: 'deactivated',
      date: targetUser.exitDate,
      separationType: targetUser.separationType,
      reason: targetUser.exitReason,
      performedBy: req.user._id,
      performedByName: req.user.name,
    });
  } else {
    targetUser.reactivationDate = req.body.reactivationDate ? new Date(req.body.reactivationDate) : new Date();
    targetUser.reactivationReason = req.body.reactivationReason
      ? String(req.body.reactivationReason).trim()
      : (req.body.reason ? String(req.body.reason).trim() : '');

    targetUser.statusHistory.push({
      action: 'reactivated',
      date: targetUser.reactivationDate,
      reason: targetUser.reactivationReason,
      performedBy: req.user._id,
      performedByName: req.user.name,
    });
  }
  await targetUser.save({ validateBeforeSave: false });
  invalidateUserAuthCache(targetUser._id);
  await writeAuditLog(req, 'user.status_changed', 'User', targetUser._id, {
    isActive: targetUser.isActive,
    separationType: targetUser.separationType,
    exitDate: targetUser.exitDate,
    exitReason: targetUser.exitReason,
    reactivationDate: targetUser.reactivationDate,
    reactivationReason: targetUser.reactivationReason,
  });
  res.json({ message: 'User status updated successfully', user: targetUser.toJSON() });
});

const updateUser = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const targetUser = await User.findById(req.params.id).select('+tokenVersion');
  if (!targetUser || targetUser.deletedAt) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only update employees within your assigned department', 403, 'FORBIDDEN');
  }
  if (targetUser.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can modify another super admin', 403, 'FORBIDDEN');
  }

  const updates = pick(req.body, ADMIN_UPDATABLE_FIELDS);
  if (updates.email) updates.email = validators.email(updates.email);
  if (updates.role) {
    updates.role = String(updates.role).trim().toLowerCase();
    if (updates.role === 'super admin' && req.user.role !== 'super admin') {
      throw new AppError('Only a super admin can assign the super admin role', 403, 'FORBIDDEN');
    }
    if (isRestrictedScopeUser(req.user) && isExcludedAdminRole(updates.role)) {
      throw new AppError('Scoped roles cannot assign administrator roles', 403, 'FORBIDDEN');
    }
    if (isSelfScopedUser(req.user) && updates.role !== targetUser.role) {
      throw new AppError('Employee-scoped roles cannot change user roles', 403, 'FORBIDDEN');
    }
    // When role changes and allowedRoutes is not explicitly provided,
    // sync the new role's routes to the user, preserving any extra routes.
    if (updates.role !== targetUser.role) {
      const newRoleDoc = await Role.findOne({ name: updates.role, isActive: true });
      if (newRoleDoc) {
        updates.dataScope = ['super admin', 'admin'].includes(updates.role)
          ? 'all'
          : normalizeDataScope(newRoleDoc.dataScope);
        if (updates.allowedRoutes === undefined) {
          const oldRoleDoc = await Role.findOne({ name: targetUser.role });
          const oldRoutes = new Set(oldRoleDoc?.allowedRoutes || []);
          const userExtraRoutes = (targetUser.allowedRoutes || []).filter((r) => !oldRoutes.has(r));
          updates.allowedRoutes = sanitizeRoutes([...new Set([...(newRoleDoc.allowedRoutes || []), ...userExtraRoutes])]);
          updates.permissions = [...new Set([...(newRoleDoc.permissions || []), ...permissionsForRoutes(updates.allowedRoutes)])];
        }
      }
    }
  }
  if (updates.baseSalary !== undefined) updates.baseSalary = validators.number(updates.baseSalary, 'baseSalary', { min: 0 });
  if (updates.allowedRoutes !== undefined) {
    validators.ensure(Array.isArray(updates.allowedRoutes), 'allowedRoutes must be an array', 'allowedRoutes');
    updates.allowedRoutes = sanitizeRoutes(updates.allowedRoutes);
    const userRole = updates.role || targetUser.role;
    const roleDoc = await Role.findOne({ name: userRole, isActive: true });
    const rolePermissions = roleDoc?.permissions || [];
    updates.permissions = [...new Set([...rolePermissions, ...permissionsForRoutes(updates.allowedRoutes)])];
  }
  if (isSelfScopedUser(req.user) && updates.department !== undefined && !isSameDepartment(updates.department, targetUser.department)) {
    throw new AppError('Employee-scoped roles cannot change departments', 403, 'FORBIDDEN');
  }
  if (isDepartmentScopedUser(req.user) && updates.department !== undefined && !isSameDepartment(updates.department, req.user.department)) {
    throw new AppError('You cannot move employees outside your assigned department', 403, 'FORBIDDEN');
  }
  if (updates.firstName !== undefined || updates.lastName !== undefined) {
    const firstName = updates.firstName ?? targetUser.firstName ?? '';
    const lastName = updates.lastName ?? targetUser.lastName ?? '';
    updates.name = `${firstName} ${lastName}`.trim() || targetUser.name;
  }

  const changedFields = Object.keys(updates);
  Object.assign(targetUser, updates);
  await targetUser.save();
  invalidateUserAuthCache(targetUser._id);
  await writeAuditLog(req, 'user.updated', 'User', targetUser._id, { fields: changedFields });
  res.json({ message: 'User updated successfully', user: targetUser.toJSON() });
});

const getUserById = asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  let user = null;
  if (isValidId(targetId)) {
    user = await User.findOne({ _id: targetId, deletedAt: null }).lean();
  }
  if (!user) {
    user = await User.findOne({ employeeId: targetId, deletedAt: null }).lean();
  }
  if (!user) {
    throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');
  }
  if (String(user._id) !== String(req.user._id) && !isTargetUserInDepartmentScope(req.user, user)) {
    throw new AppError('Access to employee outside your assigned department is forbidden', 403, 'FORBIDDEN');
  }
  if (!user.probationTrainingDays && user.probationCandidateId && (user.employmentType === 'Probation' || user.probationStatus === 'In Probation')) {
    user.probationTrainingDays = 8;
  }
  const roleDoc = await Role.findOne({ name: user.role, isActive: true }).select('allowedRoutes').lean();
  if (roleDoc?.allowedRoutes?.length) {
    user.allowedRoutes = sanitizeRoutes([...new Set([...roleDoc.allowedRoutes, ...(user.allowedRoutes || [])])]);
  }
  res.json(user);
});

const bulkUpdateShift = asyncHandler(async (req, res) => {
  const shiftId = validators.requiredString(req.body.shiftId, 'shiftId', { max: 120 });
  const employeeIds = Array.isArray(req.body.employeeIds) ? req.body.employeeIds : [];
  employeeIds.forEach((id) => validators.objectId(id, 'employee id'));

  if (isRestrictedScopeUser(req.user) && employeeIds.length > 0) {
    const allowedCount = await User.countDocuments(buildDepartmentUserQuery(req.user, {
      _id: { $in: employeeIds },
      deletedAt: null,
    }));
    if (allowedCount !== new Set(employeeIds.map(String)).size) {
      throw new AppError('You can only update shifts for employees within your access scope', 403, 'FORBIDDEN');
    }
  }

  await User.updateMany(buildDepartmentUserQuery(req.user, { shift: shiftId, deletedAt: null }), { $set: { shift: '' } });
  if (employeeIds.length > 0) {
    await User.updateMany(buildDepartmentUserQuery(req.user, { _id: { $in: employeeIds }, deletedAt: null }), { $set: { shift: shiftId } });
  }
  await writeAuditLog(req, 'shift.assignments_updated', 'User', undefined, { shiftId, employeeCount: employeeIds.length });
  res.json({ message: 'Shift assignments updated successfully', updatedCount: employeeIds.length });
});

const decideEmployeeProbation = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'user id');
  const targetUser = await User.findById(req.params.id);
  if (!targetUser || targetUser.deletedAt) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only decide probation for employees in your assigned department', 403, 'FORBIDDEN');
  }

  const userRole = String(req.user.role || '').toLowerCase();
  const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
  const isPrivileged = ['admin', 'super admin', 'hr'].includes(userRole)
    || perms.includes('employees.write')
    || perms.includes('recruitment.write')
    || perms.includes('*');
  const isManager = targetUser.reportingManager && targetUser.reportingManager.equals(req.user._id);
  if (!isPrivileged && !isManager) {
    throw new AppError('Only an admin, HR, or reporting manager can decide probation status', 403, 'FORBIDDEN');
  }

  const { decision, durationMonths, reason } = req.body;
  validators.ensure(['official', 'extend', 'terminate'].includes(decision), 'Valid decision (official, extend, terminate) is required', 'decision');

  let message = '';
  const now = new Date();

  if (decision === 'official') {
    targetUser.employmentType = 'Full Time';
    targetUser.probationStatus = 'Completed';
    targetUser.officialConversionDate = now;
    message = `${targetUser.name} has been successfully converted into an official Full Time employee.`;

    if (targetUser.probationCandidateId) {
      await RecruitmentManagement.findByIdAndUpdate(targetUser.probationCandidateId, {
        $set: {
          status: 'Joined',
          stage: 'Joined Candidates',
          trainingStatus: 'Completed',
          probation3MonthDecision: 'Official',
          candidateJoinedOn: now,
        },
      });
    }

    try {
      await dispatchNotifications({
        recipients: targetUser._id,
        title: 'Congratulations on Official Appointment!',
        message: 'You have successfully completed your probation and are now an official Full Time team member!',
        type: 'info',
        link: `/employee/${targetUser._id}`,
        metadata: { category: 'official_conversion', officialDate: now },
      });
    } catch (_) {}
  } else if (decision === 'extend') {
    const extraMonths = Math.min(Math.max(Number(durationMonths) || 1, 1), 6);
    targetUser.probationDurationMonths = (targetUser.probationDurationMonths || 3) + extraMonths;
    targetUser.probationStatus = 'Extended';
    targetUser.probation3MonthNotified = false;
    message = `${targetUser.name}'s probation has been extended by ${extraMonths} month(s).`;

    if (targetUser.probationCandidateId) {
      await RecruitmentManagement.findByIdAndUpdate(targetUser.probationCandidateId, {
        $set: {
          probation3MonthDecision: 'Extended',
          probation3MonthNotified: false,
        },
      });
    }
  } else if (decision === 'terminate') {
    targetUser.isActive = false;
    targetUser.employmentType = 'Probation';
    targetUser.probationStatus = 'Terminated';
    targetUser.separationType = 'Probation Ineligible';
    targetUser.exitDate = now;
    targetUser.exitReason = reason || 'Probation criteria not met';
    message = `${targetUser.name}'s probation was rejected and marked Ineligible.`;

    if (targetUser.probationCandidateId) {
      await RecruitmentManagement.findByIdAndUpdate(targetUser.probationCandidateId, {
        $set: {
          status: 'Ineligible',
          trainingStatus: 'Ineligible',
          probation3MonthDecision: 'Terminated',
        },
      });
    }
  }

  await targetUser.save({ validateBeforeSave: false });
  await writeAuditLog(req, 'employee.probation_decision', 'User', targetUser._id, {
    decision,
    reason: reason || '',
    durationMonths: durationMonths || 0,
    employeeName: targetUser.name,
  });

  res.json({ message, user: targetUser.toJSON() });
});

module.exports = {
  getUsers, deleteUser, updateUserStatus, updateUser, getUserProfile, updateUserProfile,
  getUserById, getUserAvatar, uploadProfileAvatar, updateUserAvatarById, deleteUserAvatarById, uploadMyDocument, bulkUpdateShift,
  getMyPreferences, updateMyPreferences, uploadUserDocument, downloadUserDocument, deleteUserDocument,
  decideEmployeeProbation,
};
