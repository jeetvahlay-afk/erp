const bcrypt = require('bcryptjs');
const SalaryStructure = require('../models/SalaryStructure');
const Payroll = require('../models/Payroll');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const Settings = require('../models/Settings');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const pick = require('../utils/pick');
const { writeAuditLog } = require('../services/auditService');
const { buildDepartmentUserQuery, isTargetUserInDepartmentScope } = require('../utils/departmentScope');
const {
  DEFAULT_SALARY_DAYS,
  calcFromCtc,
  resolveEmployeeCtc,
  round2,
} = require('../utils/salaryStructure');

const ACCESS_SETTINGS_TYPE = 'salary-structure-access';

const MONEY_FIELDS = [
  'monthlyCtc', 'baseSalary', 'da', 'hra', 'conveyance', 'medical', 'special',
  'pfDeduction', 'ptDeduction', 'taxDeduction', 'advance',
];

const buildNormalizedSalaryPayload = ({ user, candidate = null, structure = null, latestSlip = null }) => {
  const { ctc, ctcSource, hasExplicitSalary } = resolveEmployeeCtc({
    employee: user,
    candidate,
    structure,
    latestSlip,
  });

  const ctcType = structure?.ctcType === 'annual' ? 'annual' : 'monthly';
  const split = calcFromCtc(ctc, ctcType);
  const salaryDays = Number(structure?.salaryDays ?? user?.salaryDays ?? DEFAULT_SALARY_DAYS) || DEFAULT_SALARY_DAYS;
  const officeLocation = structure?.officeLocation || user?.officeLocation || candidate?.branch || '';

  const hasSavedStructure = Boolean(structure && structure._id);
  const compSum = hasSavedStructure
    ? round2(
        Number(structure.baseSalary || 0)
        + Number(structure.da || 0)
        + Number(structure.hra || 0)
        + Number(structure.conveyance || 0)
        + Number(structure.medical || 0)
        + Number(structure.special || 0)
      )
    : 0;

  const useStructureComponents = hasSavedStructure && compSum > 0;
  const baseSalary = useStructureComponents ? round2(structure.baseSalary) : split.basic;
  const da = useStructureComponents ? round2(structure.da) : split.da;
  const hra = useStructureComponents ? round2(structure.hra) : split.hra;
  const conveyance = useStructureComponents ? round2(structure.conveyance) : split.conveyance;
  const medical = useStructureComponents ? round2(structure.medical) : split.medical;
  const special = useStructureComponents ? round2(structure.special) : split.special;

  const pfDeduction = round2(structure?.pfDeduction || 0);
  const ptDeduction = round2(structure?.ptDeduction || 0);
  const taxDeduction = round2(structure?.taxDeduction || 0);
  const advance = round2(structure?.advance || 0);

  const totalAllowance = round2(da + hra + conveyance + medical + special);
  const totalDeduction = round2(pfDeduction + ptDeduction + taxDeduction);
  const gross = round2(baseSalary + totalAllowance);
  const netSalary = Math.max(0, round2(gross - totalDeduction - advance));

  return {
    user: user._id,
    monthlyCtc: ctc,
    ctcType,
    ctcSource,
    hasExplicitSalary,
    autoSplitApplied: !useStructureComponents,
    baseSalary,
    da,
    hra,
    conveyance,
    medical,
    special,
    pfDeduction,
    ptDeduction,
    taxDeduction,
    advance,
    salaryDays,
    officeLocation,
    totalAllowance,
    totalDeduction,
    grossSalary: gross,
    netSalary,
    pan: user?.pan || '',
    designation: user?.designation || '',
  };
};

const getSalaryRoster = asyncHandler(async (req, res) => {
  const userQuery = buildDepartmentUserQuery(req.user, { isActive: true, deletedAt: null });

  const users = await User.find(userQuery)
    .select('_id name employeeId email role department designation pan baseSalary salaryDays officeLocation probationCandidateId profileImage isActive')
    .sort({ name: 1 })
    .lean();

  const userIds = users.map((u) => u._id);
  const candidateIds = users.map((u) => u.probationCandidateId).filter(Boolean);

  const [structures, latestSlips, candidates] = await Promise.all([
    SalaryStructure.find({ user: { $in: userIds } }).lean(),
    Payroll.aggregate([
      { $match: { user: { $in: userIds } } },
      { $sort: { month: -1, createdAt: -1 } },
      { $group: { _id: '$user', doc: { $first: '$$ROOT' } } },
    ]),
    candidateIds.length
      ? RecruitmentManagement.find({ _id: { $in: candidateIds } }).select('_id branch salaryStructure').lean()
      : [],
  ]);

  const structureByUser = new Map(structures.map((s) => [String(s.user), s]));
  const slipByUser = new Map(latestSlips.map((entry) => [String(entry._id), entry.doc]));
  const candidateById = new Map(candidates.map((c) => [String(c._id), c]));

  const roster = users.map((user) => {
    const structure = structureByUser.get(String(user._id)) || null;
    const latestSlip = slipByUser.get(String(user._id)) || null;
    const candidate = user.probationCandidateId ? candidateById.get(String(user.probationCandidateId)) || null : null;
    const resolved = buildNormalizedSalaryPayload({ user, candidate, structure, latestSlip });
    return {
      ...user,
      officeLocation: resolved.officeLocation,
      salaryDays: resolved.salaryDays,
      resolvedSalary: resolved,
    };
  });

  res.json(roster);
});

const getSalaryStructure = asyncHandler(async (req, res) => {
  validators.objectId(req.params.userId, 'user id');
  const targetUser = await User.findById(req.params.userId)
    .select('_id department role pan designation baseSalary salaryDays officeLocation probationCandidateId')
    .lean();
  if (!targetUser) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only view salary structures for employees in your department', 403, 'FORBIDDEN');
  }

  const [structure, latestSlip, candidate] = await Promise.all([
    SalaryStructure.findOne({ user: req.params.userId }).lean(),
    Payroll.findOne({ user: req.params.userId }).sort({ month: -1, createdAt: -1 }).lean(),
    targetUser.probationCandidateId
      ? RecruitmentManagement.findById(targetUser.probationCandidateId).select('branch salaryStructure').lean()
      : null,
  ]);

  const payload = buildNormalizedSalaryPayload({
    user: targetUser,
    candidate,
    structure,
    latestSlip,
  });

  res.json(structure ? { ...structure, ...payload } : payload);
});

const upsertSalaryStructure = asyncHandler(async (req, res) => {
  validators.objectId(req.body.userId, 'user id');
  const user = await User.findOne({ _id: req.body.userId, deletedAt: null });
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  if (!isTargetUserInDepartmentScope(req.user, user)) {
    throw new AppError('You can only update salary structures for employees in your department', 403, 'FORBIDDEN');
  }

  const values = pick(req.body, MONEY_FIELDS);
  MONEY_FIELDS.forEach((field) => {
    values[field] = round2(validators.number(values[field] ?? 0, field, { min: 0 }));
  });

  const ctcType = req.body.ctcType === 'annual' ? 'annual' : 'monthly';
  const salaryDays = validators.number(req.body.salaryDays ?? user.salaryDays ?? DEFAULT_SALARY_DAYS, 'salaryDays', {
    min: 0,
    max: 31,
  });
  const officeLocation = req.body.officeLocation !== undefined
    ? String(req.body.officeLocation || '').trim().slice(0, 120)
    : (user.officeLocation || '');

  const updateSet = {
    ...values,
    ctcType,
    salaryDays,
    officeLocation,
    updatedBy: req.user._id,
  };

  const structure = await SalaryStructure.findOneAndUpdate(
    { user: req.body.userId },
    { $set: updateSet },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

  const monthlyEquivalentCtc = ctcType === 'annual'
    ? calcFromCtc(structure.monthlyCtc, 'annual').gross
    : round2(structure.monthlyCtc ?? (structure.baseSalary + structure.totalAllowance));

  const userUpdate = {
    baseSalary: monthlyEquivalentCtc,
    salaryDays,
    officeLocation,
  };
  if (req.body.pan !== undefined) {
    userUpdate.pan = String(req.body.pan || '').trim().toUpperCase().slice(0, 20);
  }
  if (req.body.designation !== undefined && String(req.body.designation).trim()) {
    userUpdate.designation = String(req.body.designation).trim().slice(0, 120);
  }

  await User.findByIdAndUpdate(req.body.userId, { $set: userUpdate });
  await writeAuditLog(req, 'salary.updated', 'SalaryStructure', structure._id, {
    userId: req.body.userId,
    ctcType,
  });

  res.status(200).json({
    ...structure.toObject(),
    pan: userUpdate.pan ?? user.pan ?? '',
    designation: userUpdate.designation ?? user.designation ?? '',
    officeLocation,
    salaryDays,
    ctcSource: 'structure',
    hasExplicitSalary: true,
    grossSalary: round2((structure.baseSalary || 0) + (structure.totalAllowance || 0)),
  });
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
  getSalaryRoster,
  getSalaryStructure,
  upsertSalaryStructure,
  getSalaryAccessStatus,
  verifySalaryAccess,
  updateSalaryAccessCredentials,
};
