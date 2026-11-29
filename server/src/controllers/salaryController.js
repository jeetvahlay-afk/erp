const bcrypt = require('bcryptjs');
const SalaryStructure = require('../models/SalaryStructure');
const Settings = require('../models/Settings');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const pick = require('../utils/pick');
const { writeAuditLog } = require('../services/auditService');

const ACCESS_SETTINGS_TYPE = 'salary-structure-access';

const MONEY_FIELDS = [
  'monthlyCtc', 'baseSalary', 'da', 'hra', 'conveyance', 'transportAllowance', 'medical',
  'securityAllowance', 'special', 'otherAllowances', 'pfDeduction', 'ptDeduction',
  'taxDeduction', 'securityDeposit', 'otherDeductions',
];

const sanitizeCustomFields = (fields) => {
  if (!Array.isArray(fields)) return [];
  return fields
    .filter((f) => f && f.key && f.label && (f.category === 'earning' || f.category === 'deduction'))
    .slice(0, 30)
    .map((f) => ({
      key: String(f.key).trim().slice(0, 60),
      label: String(f.label).trim().slice(0, 80),
      category: f.category,
      amount: Math.max(0, Number(f.amount || 0)),
      enabled: f.enabled !== false,
    }));
};

const getSalaryStructure = asyncHandler(async (req, res) => {
  validators.objectId(req.params.userId, 'user id');
  const targetUser = await User.findById(req.params.userId).select('department pan designation baseSalary').lean();
  if (req.user?.dataScope === 'department' && req.user.department) {
    if (!targetUser || targetUser.department !== req.user.department) {
      throw new AppError('You can only view salary structures for employees in your department', 403, 'FORBIDDEN');
    }
  }
  const structure = await SalaryStructure.findOne({ user: req.params.userId }).lean();
  res.json(structure ? {
    ...structure,
    pan: targetUser?.pan || '',
    designation: targetUser?.designation || '',
  } : {
    user: req.params.userId,
    monthlyCtc: targetUser?.baseSalary || 0,
    baseSalary: 0,
    da: 0,
    hra: 0,
    conveyance: 0,
    transportAllowance: 0,
    medical: 0,
    securityAllowance: 0,
    special: 0,
    otherAllowances: 0,
    pfDeduction: 0,
    ptDeduction: 0,
    taxDeduction: 0,
    securityDeposit: 0,
    otherDeductions: 0,
    totalAllowance: 0,
    totalDeduction: 0,
    netSalary: 0,
    pan: targetUser?.pan || '',
    designation: targetUser?.designation || '',
  });
});

const upsertSalaryStructure = asyncHandler(async (req, res) => {
  validators.objectId(req.body.userId, 'user id');
  const user = await User.findOne({ _id: req.body.userId, deletedAt: null });
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (req.user?.dataScope === 'department' && req.user.department && user.department !== req.user.department) {
    throw new AppError('You can only update salary structures for employees in your department', 403, 'FORBIDDEN');
  }

  const values = pick(req.body, MONEY_FIELDS);
  MONEY_FIELDS.forEach((field) => {
    values[field] = validators.number(values[field] ?? 0, field, { min: 0 });
  });

  const enabledFields = Array.isArray(req.body.enabledFields)
    ? req.body.enabledFields.map((k) => String(k).trim()).filter(Boolean)
    : undefined;
  const customFields = Array.isArray(req.body.customFields)
    ? sanitizeCustomFields(req.body.customFields)
    : undefined;

  const updateSet = { ...values, updatedBy: req.user._id };
  if (enabledFields !== undefined) updateSet.enabledFields = enabledFields;
  if (customFields !== undefined) updateSet.customFields = customFields;

  const structure = await SalaryStructure.findOneAndUpdate(
    { user: req.body.userId },
    { $set: updateSet },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

  const isEnabled = (fieldKey) => !Array.isArray(structure.enabledFields) || structure.enabledFields.includes(fieldKey);
  const customEarnSum = (structure.customFields || [])
    .filter((f) => f.category === 'earning' && f.enabled !== false)
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);
  const customDedSum = (structure.customFields || [])
    .filter((f) => f.category === 'deduction' && f.enabled !== false)
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  structure.totalAllowance =
    (isEnabled('da') ? structure.da || 0 : 0)
    + (isEnabled('hra') ? structure.hra || 0 : 0)
    + (isEnabled('conveyance') ? structure.conveyance || 0 : 0)
    + (isEnabled('transportAllowance') ? structure.transportAllowance || 0 : 0)
    + (isEnabled('medical') ? structure.medical || 0 : 0)
    + (isEnabled('securityAllowance') ? structure.securityAllowance || 0 : 0)
    + (isEnabled('special') ? structure.special || 0 : 0)
    + (isEnabled('otherAllowances') ? structure.otherAllowances || 0 : 0)
    + customEarnSum;
  structure.totalDeduction =
    (isEnabled('pfDeduction') ? structure.pfDeduction || 0 : 0)
    + (isEnabled('ptDeduction') ? structure.ptDeduction || 0 : 0)
    + (isEnabled('taxDeduction') ? structure.taxDeduction || 0 : 0)
    + (isEnabled('securityDeposit') ? structure.securityDeposit || 0 : 0)
    + (isEnabled('otherDeductions') ? structure.otherDeductions || 0 : 0)
    + customDedSum;
  const activeBase = isEnabled('baseSalary') ? (structure.baseSalary || 0) : 0;
  structure.netSalary = Math.max(0, activeBase + structure.totalAllowance - structure.totalDeduction);
  await structure.save();

  const userUpdate = { baseSalary: structure.monthlyCtc || structure.baseSalary };
  if (req.body.pan !== undefined) {
    userUpdate.pan = String(req.body.pan || '').trim().toUpperCase().slice(0, 20);
  }
  if (req.body.designation !== undefined && String(req.body.designation).trim()) {
    userUpdate.designation = String(req.body.designation).trim().slice(0, 120);
  }
  await User.findByIdAndUpdate(req.body.userId, { $set: userUpdate });
  await writeAuditLog(req, 'salary.updated', 'SalaryStructure', structure._id, { userId: req.body.userId });
  res.status(200).json({ ...structure.toObject(), pan: userUpdate.pan ?? user.pan ?? '' });
});

const getSalaryAccessStatus = asyncHandler(async (_req, res) => {
  const doc = await Settings.findOne({ type: ACCESS_SETTINGS_TYPE }).lean();
  const configured = Boolean(doc?.config?.adminId && doc?.config?.passwordHash);
  res.json({
    configured,
    adminId: configured ? doc.config.adminId : '',
  });
});

const verifySalaryAccess = asyncHandler(async (req, res) => {
  const { adminId, password } = req.body || {};
  const cleanPass = String(password || '');
  if (!cleanPass) throw new AppError('Admin password is required', 400, 'PASSWORD_REQUIRED');

  const doc = await Settings.findOne({ type: ACCESS_SETTINGS_TYPE }).lean();
  const configured = Boolean(doc?.config?.adminId && doc?.config?.passwordHash);
  if (!configured) {
    throw new AppError('Salary structure credentials have not been configured yet', 400, 'ACCESS_NOT_CONFIGURED');
  }

  if (adminId !== undefined && String(adminId).trim().toLowerCase() !== String(doc.config.adminId).trim().toLowerCase()) {
    throw new AppError('Invalid salary structure Admin ID or Password', 401, 'INVALID_CREDENTIALS');
  }
  const ok = await bcrypt.compare(cleanPass, doc.config.passwordHash);
  if (!ok) throw new AppError('Invalid salary structure Admin ID or Password', 401, 'INVALID_CREDENTIALS');
  return res.json({ verified: true, configured: true });
});

const updateSalaryAccessCredentials = asyncHandler(async (req, res) => {
  const { currentPassword, adminId, newPassword } = req.body || {};
  const cleanId = String(adminId || '').trim();
  const cleanNewPass = String(newPassword || '');
  const cleanCurrent = String(currentPassword || '');

  if (!cleanId || cleanId.length < 3) {
    throw new AppError('Admin ID must be at least 3 characters', 400, 'INVALID_ADMIN_ID');
  }
  if (!cleanNewPass || cleanNewPass.length < 6) {
    throw new AppError('Password must be at least 6 characters', 400, 'INVALID_PASSWORD');
  }

  const existing = await Settings.findOne({ type: ACCESS_SETTINGS_TYPE }).lean();
  const isConfigured = Boolean(existing?.config?.passwordHash);
  if (isConfigured) {
    if (!cleanCurrent) throw new AppError('Current salary structure password is required', 400, 'CURRENT_PASSWORD_REQUIRED');
    const ok = await bcrypt.compare(cleanCurrent, existing.config.passwordHash);
    if (!ok) throw new AppError('Current salary structure password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  const passwordHash = await bcrypt.hash(cleanNewPass, 10);
  await Settings.findOneAndUpdate(
    { type: ACCESS_SETTINGS_TYPE },
    { $set: { config: { adminId: cleanId, passwordHash }, updatedBy: req.user._id } },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog(req, 'salary.access_credentials_updated', 'Settings', undefined, { adminId: cleanId });
  res.json({ configured: true, adminId: cleanId, message: 'Salary structure access credentials updated' });
});

module.exports = {
  getSalaryStructure,
  upsertSalaryStructure,
  getSalaryAccessStatus,
  verifySalaryAccess,
  updateSalaryAccessCredentials,
};
