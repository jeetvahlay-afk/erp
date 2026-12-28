const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Role = require('../models/Role');
const AssessmentCandidate = require('../models/AssessmentCandidate');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const pick = require('../utils/pick');
const validators = require('../validation/validators');
const { writeAuditLog } = require('../services/auditService');
const { resolvePublicAppBaseUrl } = require('../utils/publicUrl');
const { permissionsForRoutes, sanitizeRoutes } = require('../utils/routePermissions');
const { sendSystemEmail } = require('../services/mailService');
const { invalidateUserAuthCache } = require('../middleware/authMiddleware');
const {
  ensureTraineeUserForCandidate,
  hasCandidateSignedPreJoiningAgreement,
  isTrainingStageOrStatus,
  isDroppedOrTerminalStatus,
  isProbationOrJoinedStatus,
} = require('../services/trainingMilestoneService');
const {
  isDepartmentScopedUser,
  isSelfScopedUser,
  isExcludedAdminRole,
  isSameDepartment,
  normalizeDepartmentName,
  normalizeDataScope,
} = require('../utils/departmentScope');
const logger = require('../utils/logger');

const generateToken = (user, remember = false) => jwt.sign(
  { id: user._id.toString(), tokenVersion: user.tokenVersion || 0 },
  env.jwtSecret,
  {
    expiresIn: remember ? env.jwtRememberExpiresIn : env.jwtExpiresIn,
    issuer: 'teamhub-erp',
    audience: 'teamhub-web',
  },
);

const cookieOptions = (remember = false, httpOnly = true) => ({
  httpOnly,
  secure: env.cookieSecure,
  sameSite: env.cookieSameSite,
  domain: env.cookieDomain,
  path: '/',
  ...(remember ? { maxAge: env.rememberCookieDays * 24 * 60 * 60 * 1000 } : {}),
});

const resolveUserDataScope = (user, roleDoc = null) => {
  if (['super admin', 'admin'].includes(String(user?.role || '').toLowerCase())) return 'all';
  if (roleDoc?.dataScope) return normalizeDataScope(roleDoc.dataScope);
  return normalizeDataScope(user?.dataScope);
};

const serializeAuthUser = (user, roleDoc = null) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  department: user.department || '',
  dataScope: resolveUserDataScope(user, roleDoc),
  employeeId: user.employeeId,
  allowedRoutes: user.allowedRoutes || [],
  permissions: user.permissions || [],
  preferences: user.preferences || {},
});

const establishBrowserSession = (res, user, remember) => {
  const token = generateToken(user, remember);
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  res.cookie(env.sessionCookieName, token, cookieOptions(remember, true));
  res.cookie(env.csrfCookieName, csrfToken, cookieOptions(remember, false));
  return { token, csrfToken };
};


const registerUser = asyncHandler(async (req, res) => {
  const payload = pick(req.body, [
    'name', 'firstName', 'lastName', 'username', 'email', 'password', 'role', 'employeeId',
    'phone', 'emergencyName', 'emergencyPhone', 'currentAddress', 'permanentAddress', 'address',
    'dob', 'gender', 'bloodGroup', 'documents', 'shift', 'department', 'baseSalary', 'allowedRoutes',
    'permissions', 'designation', 'joiningDate', 'employmentType', 'company', 'profileImage', 'bio',
    'reportingManager', 'bankInformation', 'familyInformation', 'education', 'experience',
  ]);

  if (req.file?.filename) payload.profileImage = req.file.filename;
  if (typeof payload.permissions === 'string') {
    try { payload.permissions = JSON.parse(payload.permissions); } catch { payload.permissions = []; }
  }
  if (typeof payload.allowedRoutes === 'string') {
    try { payload.allowedRoutes = JSON.parse(payload.allowedRoutes); } catch { payload.allowedRoutes = []; }
  }
  if (typeof payload.bankInformation === 'string') {
    try { payload.bankInformation = JSON.parse(payload.bankInformation); } catch { payload.bankInformation = {}; }
  }
  if (typeof payload.familyInformation === 'string') {
    try { payload.familyInformation = JSON.parse(payload.familyInformation); } catch { payload.familyInformation = []; }
  }
  if (typeof payload.education === 'string') {
    try { payload.education = JSON.parse(payload.education); } catch { payload.education = []; }
  }
  if (typeof payload.experience === 'string') {
    try { payload.experience = JSON.parse(payload.experience); } catch { payload.experience = []; }
  }
  if (!Array.isArray(payload.allowedRoutes)) payload.allowedRoutes = [];
  payload.allowedRoutes = sanitizeRoutes(payload.allowedRoutes);
  payload.permissions = permissionsForRoutes(payload.allowedRoutes);
  payload.email = validators.email(payload.email);
  payload.password = validators.password(payload.password);
  payload.firstName = validators.optionalString(payload.firstName, 'firstName', { max: 60 });
  payload.lastName = validators.optionalString(payload.lastName, 'lastName', { max: 60 });
  payload.name = validators.optionalString(payload.name, 'name', { max: 120 })
    || `${payload.firstName || ''} ${payload.lastName || ''}`.trim();
  validators.ensure(payload.name, 'Employee name is required', 'name');

  payload.role = String(payload.role || 'user').trim().toLowerCase();
  if (payload.role === 'super admin' && req.user.role !== 'super admin') {
    throw new AppError('Only a super admin can create another super admin', 403, 'FORBIDDEN');
  }
  if (isSelfScopedUser(req.user)) {
    throw new AppError('Employee-scoped roles cannot create employee accounts', 403, 'FORBIDDEN');
  }
  if (isDepartmentScopedUser(req.user)) {
    if (isExcludedAdminRole(payload.role)) {
      throw new AppError('Department heads cannot create administrator accounts', 403, 'FORBIDDEN');
    }
    const headDept = normalizeDepartmentName(req.user.department);
    if (!headDept) {
      throw new AppError('Your account does not have an assigned department', 403, 'FORBIDDEN');
    }
    if (payload.department && !isSameDepartment(payload.department, headDept)) {
      throw new AppError('You can only create employees in your assigned department', 403, 'FORBIDDEN');
    }
    payload.department = headDept;
  }

  const roleDoc = await Role.findOne({ name: payload.role, isActive: true });
  if (!roleDoc && !['user', 'admin', 'super admin'].includes(payload.role)) {
    throw new AppError('Selected role does not exist or is inactive', 400, 'INVALID_ROLE');
  }
  if (roleDoc?.allowedRoutes?.length) {
    payload.allowedRoutes = sanitizeRoutes([...new Set([...roleDoc.allowedRoutes, ...payload.allowedRoutes])]);
    payload.permissions = [...new Set([...(roleDoc.permissions || []), ...permissionsForRoutes(payload.allowedRoutes)])];
  }
  payload.dataScope = ['super admin', 'admin'].includes(payload.role)
    ? 'all'
    : normalizeDataScope(roleDoc?.dataScope);

  if (payload.address && !payload.currentAddress) payload.currentAddress = payload.address;
  delete payload.address;
  payload.baseSalary = Number(payload.baseSalary || 0);
  validators.ensure(payload.baseSalary >= 0, 'Base salary cannot be negative', 'baseSalary');

  const user = await User.create(payload);
  await writeAuditLog(req, 'user.created', 'User', user._id, { role: user.role, email: user.email });

  res.status(201).json({
    message: 'Employee account created successfully',
    user: user.toJSON(),
  });
});

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const authenticateAssessmentTrainee = async (rawIdentifier, password) => {
  const clean = String(rawIdentifier || '').trim();
  if (!clean) return null;

  const candidates = await AssessmentCandidate.find({
    $or: [
      { candidateCode: clean.toUpperCase() },
      { email: clean.toLowerCase() },
    ],
  }).sort({ updatedAt: -1 });

  let matchedAssessment = null;
  for (const cand of candidates) {
    if (!cand.password) continue;
    const ok = await bcrypt.compare(password, cand.password).catch(() => false);
    if (ok) {
      matchedAssessment = cand;
      break;
    }
  }
  if (!matchedAssessment) return null;

  const recOr = [];
  if (matchedAssessment.interviewId) recOr.push({ _id: matchedAssessment.interviewId });
  if (matchedAssessment.candidateCode) {
    recOr.push({ candidateCode: matchedAssessment.candidateCode });
    recOr.push({ candidateReference: matchedAssessment.candidateCode });
  }
  if (matchedAssessment.email) {
    recOr.push({ email: new RegExp(`^${escapeRegex(matchedAssessment.email)}$`, 'i') });
  }

  const recruitmentCandidate = recOr.length
    ? await RecruitmentManagement.findOne({ $or: recOr }).sort({ updatedAt: -1 })
    : null;

  if (!recruitmentCandidate) {
    throw new AppError('No training record found for this Assessment ID. Please contact HR.', 403, 'TRAINING_NOT_STARTED');
  }
  if (isDroppedOrTerminalStatus(recruitmentCandidate)) {
    throw new AppError('Your training or recruitment status is inactive. Please contact HR.', 403, 'ACCOUNT_DISABLED');
  }

  const alreadyEmployee = isProbationOrJoinedStatus(recruitmentCandidate);
  const hasSigned = await hasCandidateSignedPreJoiningAgreement(recruitmentCandidate);
  if (!alreadyEmployee && !hasSigned) {
    throw new AppError(
      'Please sign your pre-joining agreement first to enter 8-day training and log into the ERP.',
      403,
      'PRE_JOINING_AGREEMENT_REQUIRED',
    );
  }

  const inTrainingOrEmployee = isTrainingStageOrStatus(recruitmentCandidate) || alreadyEmployee;
  if (!inTrainingOrEmployee) {
    throw new AppError('Your 8-day training has not started yet. Please contact HR.', 403, 'TRAINING_NOT_STARTED');
  }

  const traineeUser = await ensureTraineeUserForCandidate(recruitmentCandidate, matchedAssessment);
  if (!recruitmentCandidate.convertedUserId || String(recruitmentCandidate.convertedUserId) !== String(traineeUser._id)) {
    recruitmentCandidate.convertedUserId = traineeUser._id;
    await recruitmentCandidate.save();
  }

  return User.findById(traineeUser._id).select('+password +tokenVersion +failedLoginAttempts +lockUntil');
};

const loginUser = asyncHandler(async (req, res) => {
  const rawIdentifier = String(req.body.username || req.body.email || '').trim();
  const identifier = rawIdentifier.toLowerCase();
  validators.ensure(identifier, 'Username, email, or Assessment ID is required', 'username');
  const password = validators.requiredString(req.body.password, 'password', { max: 128 });
  const query = identifier.includes('@')
    ? { email: identifier, deletedAt: null }
    : { $or: [{ username: identifier }, { email: identifier }], deletedAt: null };
  let user = await User.findOne(query).select('+password +tokenVersion +failedLoginAttempts +lockUntil');

  let authenticatedViaAssessment = false;
  if (!user || !(await user.matchPassword(password))) {
    const traineeUser = await authenticateAssessmentTrainee(rawIdentifier, password);
    if (traineeUser) {
      user = traineeUser;
      authenticatedViaAssessment = true;
    }
  }

  if (!user) {
    throw new AppError('Invalid username or password', 401, 'INVALID_CREDENTIALS');
  }
  if (user.isLocked()) {
    throw new AppError('Too many failed attempts. Try again in 15 minutes', 429, 'ACCOUNT_LOCKED');
  }
  if (!user.isActive) {
    throw new AppError('This account has been disabled. Contact an administrator', 403, 'ACCOUNT_DISABLED');
  }

  if (!authenticatedViaAssessment && !(await user.matchPassword(password))) {
    await user.recordFailedLogin();
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  await user.recordSuccessfulLogin();
  const remember = req.body.remember === true;
  const { token, csrfToken } = establishBrowserSession(res, user, remember);
  const roleDoc = await Role.findOne({ name: user.role, isActive: true }).select('allowedRoutes permissions dataScope').lean();
  const authUser = serializeAuthUser(user, roleDoc);
  if (roleDoc?.allowedRoutes?.length) {
    authUser.allowedRoutes = sanitizeRoutes([...new Set([...roleDoc.allowedRoutes, ...(authUser.allowedRoutes || [])])]);
    authUser.permissions = [...new Set([...(roleDoc.permissions || []), ...permissionsForRoutes(authUser.allowedRoutes)])];
  }
  res.json({ ...authUser, token, csrfToken });
});

const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  const userJson = user.toJSON();
  const roleDoc = await Role.findOne({ name: user.role, isActive: true }).select('allowedRoutes permissions dataScope').lean();
  userJson.dataScope = resolveUserDataScope(user, roleDoc);
  if (roleDoc?.allowedRoutes?.length) {
    userJson.allowedRoutes = sanitizeRoutes([...new Set([...roleDoc.allowedRoutes, ...(userJson.allowedRoutes || [])])]);
    userJson.permissions = [...new Set([...(roleDoc.permissions || []), ...permissionsForRoutes(userJson.allowedRoutes)])];
  }
  if (req.cookies?.[env.csrfCookieName]) {
    userJson.csrfToken = req.cookies[env.csrfCookieName];
  }
  res.json(userJson);
});

const verifyCredentials = asyncHandler(async (req, res) => {
  const password = validators.requiredString(req.body.password, 'password', { max: 128 });
  const user = await User.findById(req.user._id).select('+password +breakPasskey');
  const validPasskey = user ? await user.matchBreakPasskey(password) : false;
  const validPassword = user ? await user.matchPassword(password) : false;
  if (!user || (!validPasskey && !validPassword)) {
    throw new AppError('Invalid break passkey or password', 401, 'INVALID_CREDENTIALS');
  }
  res.json({ success: true });
});

const updateBreakPasskey = asyncHandler(async (req, res) => {
  const oldPasskey = validators.requiredString(req.body?.oldPasskey, 'oldPasskey', { max: 20 });
  const newPasskey = validators.requiredString(req.body?.newPasskey, 'newPasskey', { min: 4, max: 20 });
  const user = await User.findById(req.user._id).select('+breakPasskey');
  if (!user) throw new AppError('User account not found', 404, 'USER_NOT_FOUND');

  const isOldValid = await user.matchBreakPasskey(oldPasskey);
  if (!isOldValid) {
    throw new AppError('Old PIN is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  user.breakPasskey = newPasskey;
  await user.save({ validateBeforeSave: false });
  await writeAuditLog(req, 'auth.break_passkey_updated', 'User', user._id);
  res.json({ message: 'Break passkey updated successfully.' });
});

const logoutUser = asyncHandler(async (req, res) => {
  await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
  invalidateUserAuthCache(req.user._id);
  await writeAuditLog(req, 'auth.logout_all', 'User', req.user._id);
  const clearOptions = { path: '/', domain: env.cookieDomain, secure: env.cookieSecure, sameSite: env.cookieSameSite };
  res.clearCookie(env.sessionCookieName, clearOptions);
  res.clearCookie(env.csrfCookieName, clearOptions);
  res.status(204).send();
});

const forgotPassword = asyncHandler(async (req, res) => {
  const email = validators.email(req.body.email);
  const user = await User.findOne({ email, deletedAt: null, isActive: true });
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url');
    await User.updateOne({ _id: user._id }, { $set: { passwordResetTokenHash: crypto.createHash('sha256').update(token).digest('hex'), passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
    try {
      const link = new URL('/reset-password', resolvePublicAppBaseUrl(req)); link.searchParams.set('token', token);
      await sendSystemEmail({ to: user.email, routeKey: 'system', subject: '[TeamHub ERP] Reset your password', text: `A password reset was requested for your TeamHub ERP account.\n\nReset your password within 30 minutes: ${link}\n\nIf you did not request this, ignore this email.` });
    } catch (error) {
      logger.error('Password reset email delivery failed', { userId: user._id, error: error.message });
    }
  }
  res.json({ message: 'If an active account matches that email, a password reset link has been sent.' });
});

const resetPassword = asyncHandler(async (req, res) => {
  const token = validators.requiredString(req.body.token, 'token', { max: 200 });
  const password = validators.password(req.body.password);
  const user = await User.findOne({ passwordResetTokenHash: crypto.createHash('sha256').update(token).digest('hex'), passwordResetExpiresAt: { $gt: new Date() }, deletedAt: null, isActive: true }).select('+passwordResetTokenHash +passwordResetExpiresAt +tokenVersion');
  if (!user) throw new AppError('This password reset link is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
  user.password = password;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();
  invalidateUserAuthCache(user._id);
  await writeAuditLog(req, 'auth.password_reset', 'User', user._id);
  res.json({ message: 'Password reset successfully. You can now sign in.' });
});

module.exports = { registerUser, loginUser, getMe, verifyCredentials, updateBreakPasskey, logoutUser, forgotPassword, resetPassword };
