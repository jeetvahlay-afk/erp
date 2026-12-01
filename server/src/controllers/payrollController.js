const Payroll = require('../models/Payroll');
const User = require('../models/User');
const Leave = require('../models/Leave');
const SalaryStructure = require('../models/SalaryStructure');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { isIsoMonth } = require('../utils/date');
const { writeAuditLog } = require('../services/auditService');
const { dispatchNotifications } = require('../services/notificationService');
const { sendSystemEmail } = require('../services/mailService');
const {
  isRestrictedScopeUser,
  buildDepartmentUserQuery,
  getDepartmentScopedUserIds,
  isTargetUserInDepartmentScope,
} = require('../utils/departmentScope');
const {
  DEFAULT_SALARY_DAYS,
  calculateSalarySlip,
  numberToWordsIndian,
  resolveEmployeeCtc,
  round2,
} = require('../utils/salaryStructure');

const DEFAULT_LETTERHEAD = {
  companyName: 'VAHLAY CONSULTING',
  employerPan: 'AAXFV8943Q',
  regions: 'USA | CANADA | BHARAT',
  managerName: 'Mr. Harshad Prajapati',
  managerTitle: 'HR / Manager',
  email: 'info@vahlayconsulting.com',
  address: 'Ahmedabad, Gujarat, India',
  logoData: '/vahlay-logo.jpg',
  signatureData: '',
  stampData: '',
};

const countApprovedUnpaidLeaveDays = (userLeaves = [], monthStart, monthEnd) => {
  let totalUnpaidDays = 0;
  userLeaves.forEach((leave) => {
    const leaveStart = new Date(leave.startDate);
    const leaveEnd = new Date(leave.endDate);
    const overlapStart = new Date(Math.max(leaveStart, monthStart));
    const overlapEnd = new Date(Math.min(leaveEnd, monthEnd));
    const overlapDays = overlapStart <= overlapEnd
      ? Math.ceil(Math.abs(overlapEnd - overlapStart) / (1000 * 60 * 60 * 24)) + 1
      : 0;
    if (overlapDays <= 0) return;

    if (leave.leaveType === 'Paid Leave' || leave.leaveType === 'Birthday Leave') {
      const noticeDays = (new Date(leave.startDate) - new Date(leave.createdAt)) / (1000 * 60 * 60 * 24);
      if (noticeDays < 7) {
        totalUnpaidDays += overlapDays;
      }
    } else {
      totalUnpaidDays += overlapDays;
    }
  });
  return totalUnpaidDays;
};

const buildPayroll = ({
  user,
  candidate = null,
  structure = null,
  latestSlip = null,
  monthStr,
  generatedBy,
  userLeaves = [],
  year,
  monthIndex,
  monthStart,
  monthEnd,
  applyApprovedLeaves = false,
}) => {
  const { ctc, ctcSource } = resolveEmployeeCtc({
    employee: user,
    candidate,
    structure,
    latestSlip,
  });

  const ctcType = structure?.ctcType === 'annual' ? 'annual' : 'monthly';
  const salaryDays = Number(structure?.salaryDays ?? user?.salaryDays ?? DEFAULT_SALARY_DAYS) || DEFAULT_SALARY_DAYS;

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

  const baseComponents = hasSavedStructure && compSum > 0
    ? {
        basic: structure.baseSalary,
        da: structure.da,
        hra: structure.hra,
        conveyance: structure.conveyance,
        medical: structure.medical,
        special: structure.special,
      }
    : null;

  const lopDays = applyApprovedLeaves
    ? countApprovedUnpaidLeaveDays(userLeaves, monthStart, monthEnd)
    : 0;

  const slip = calculateSalarySlip({
    ctc,
    ctcType,
    baseComponents,
    year,
    monthIndex: monthIndex - 1,
    salaryDays,
    presentDays: Math.max(0, salaryDays - lopDays),
    leavesTaken: lopDays,
    allowedLeaves: 0,
    lopDays,
    pf: Number(structure?.pfDeduction || 0),
    pt: Number(structure?.ptDeduction || 0),
    tds: Number(structure?.taxDeduction || 0),
    advance: Number(structure?.advance || 0),
  });

  const netWords = `${numberToWordsIndian(slip.netPay)} Only`;

  return {
    user: user._id,
    month: monthStr,
    monthlyCtc: ctc,
    ctcType,
    ctcSource,
    baseSalary: slip.payable.basic,
    allowances: {
      da: slip.payable.da,
      housing: slip.payable.hra,
      conveyance: slip.payable.conveyance,
      medical: slip.payable.medical,
      special: slip.payable.special,
    },
    deductions: {
      pf: slip.ded.pf,
      pt: slip.ded.pt,
      tax: slip.ded.tds,
      advance: slip.advance,
    },
    unprorated: slip.baseline,
    grossSalary: slip.totalGross,
    salaryAfterDeductions: slip.salaryAfterDed,
    prorateFactor: slip.prorateFactor,
    attendance: slip.attendance,
    empPan: user.pan || '',
    empOfficeLocation: structure?.officeLocation || user.officeLocation || candidate?.branch || '',
    netPayInWords: netWords,
    netSalary: slip.netPay,
    paymentStatus: 'unpaid',
    generatedBy,
  };
};

const sendPayslipEmailRecord = async ({ payroll, user, letterhead }) => {
  const companyName = letterhead?.companyName || DEFAULT_LETTERHEAD.companyName;
  const managerName = letterhead?.managerName || DEFAULT_LETTERHEAD.managerName;
  const managerTitle = letterhead?.managerTitle || DEFAULT_LETTERHEAD.managerTitle;
  const toEmail = user?.email;
  if (!toEmail) {
    throw new AppError(`No email registered for ${user?.name || 'employee'}`, 400, 'MISSING_EMAIL');
  }

  const allowancesTotal = Object.values(payroll.allowances || {}).reduce((s, v) => s + Number(v || 0), 0);
  const deductionsTotal = Object.values(payroll.deductions || {}).reduce((s, v) => s + Number(v || 0), 0);
  const gross = Number(payroll.grossSalary || (Number(payroll.baseSalary || 0) + allowancesTotal));
  const net = Number(payroll.netSalary || 0);

  await sendSystemEmail({
    to: toEmail,
    routeKey: 'payroll',
    subject: `${companyName} — Salary Slip for ${payroll.month}`,
    text: `Dear ${payroll.empNameOverride || user.name},

Your salary slip for ${payroll.month} has been issued.

Employee: ${payroll.empNameOverride || user.name}
Designation: ${payroll.empDesignationOverride || user.designation || 'Staff'}
PAN: ${payroll.empPan || user.pan || '—'}
Gross Salary: INR ${gross.toLocaleString('en-IN')}
Total Deductions: INR ${deductionsTotal.toLocaleString('en-IN')}
Net Payable: INR ${net.toLocaleString('en-IN')}${payroll.netPayInWords ? ` (${payroll.netPayInWords})` : ''}

You can view and print your full payslip from My Payroll in TeamHub ERP.

Regards,
${managerName}
${managerTitle} · ${companyName}`,
  });
};

const generatePayrollBatch = asyncHandler(async (req, res) => {
  const month = String(req.body.month || '');
  if (!isIsoMonth(month)) throw new AppError('Month must use YYYY-MM format', 400, 'INVALID_MONTH');

  const requestedUserIds = Array.isArray(req.body.userIds) && req.body.userIds.length
    ? new Set(req.body.userIds.map(String))
    : null;
  const sendEmail = Boolean(req.body.sendEmail);
  const applyApprovedLeaves = Boolean(req.body.applyApprovedLeaves);
  const overwriteExisting = Boolean(req.body.overwriteExisting);

  const [year, monthIndex] = month.split('-').map(Number);
  const monthStart = new Date(year, monthIndex - 1, 1);
  const monthEnd = new Date(year, monthIndex, 0, 23, 59, 59, 999);

  const userQuery = buildDepartmentUserQuery(req.user, { isActive: true, deletedAt: null });
  if (requestedUserIds) userQuery._id = { $in: [...requestedUserIds] };

  const activeUsers = await User.find(userQuery)
    .select('_id name email designation pan baseSalary salaryDays officeLocation probationCandidateId')
    .lean();
  const activeUserIds = activeUsers.map((u) => u._id);
  const candidateIds = activeUsers.map((u) => u.probationCandidateId).filter(Boolean);

  const [structures, existingPayrolls, latestSlips, candidates, leaves, letterheadDoc] = await Promise.all([
    SalaryStructure.find({ user: { $in: activeUserIds } }).lean(),
    Payroll.find({ month, user: { $in: activeUserIds } }).select('user').lean(),
    Payroll.aggregate([
      { $match: { user: { $in: activeUserIds } } },
      { $sort: { month: -1, createdAt: -1 } },
      { $group: { _id: '$user', doc: { $first: '$$ROOT' } } },
    ]),
    candidateIds.length
      ? RecruitmentManagement.find({ _id: { $in: candidateIds } }).select('_id branch salaryStructure').lean()
      : [],
    applyApprovedLeaves
      ? Leave.find({
          user: { $in: activeUserIds },
          status: 'Approved',
          startDate: { $lte: monthEnd },
          endDate: { $gte: monthStart },
        }).lean()
      : [],
    Settings.findOne({ type: 'payroll' }).lean(),
  ]);

  const structureByUser = new Map(structures.map((item) => [String(item.user), item]));
  const existingUserIds = new Set(existingPayrolls.map((item) => String(item.user)));
  const slipByUser = new Map(latestSlips.map((entry) => [String(entry._id), entry.doc]));
  const candidateById = new Map(candidates.map((c) => [String(c._id), c]));
  const userById = new Map(activeUsers.map((u) => [String(u._id), u]));

  const leavesByUser = new Map();
  leaves.forEach((leave) => {
    const userIdStr = String(leave.user);
    if (!leavesByUser.has(userIdStr)) leavesByUser.set(userIdStr, []);
    leavesByUser.get(userIdStr).push(leave);
  });

  const toCreate = [];
  const toOverwrite = [];

  activeUsers.forEach((user) => {
    const uid = String(user._id);
    const alreadyExists = existingUserIds.has(uid);
    if (alreadyExists && !overwriteExisting) return;

    const record = buildPayroll({
      user,
      candidate: user.probationCandidateId ? candidateById.get(String(user.probationCandidateId)) || null : null,
      structure: structureByUser.get(uid) || null,
      latestSlip: slipByUser.get(uid) || null,
      monthStr: month,
      generatedBy: req.user._id,
      userLeaves: leavesByUser.get(uid) || [],
      year,
      monthIndex,
      monthStart,
      monthEnd,
      applyApprovedLeaves,
    });

    if (alreadyExists) toOverwrite.push(record);
    else toCreate.push(record);
  });

  let savedRecords = [];
  if (toCreate.length > 0) {
    const inserted = await Payroll.insertMany(toCreate, { ordered: false });
    savedRecords = savedRecords.concat(inserted);
  }
  if (toOverwrite.length > 0) {
    const updated = await Promise.all(
      toOverwrite.map((rec) =>
        Payroll.findOneAndUpdate(
          { user: rec.user, month: rec.month },
          { $set: rec },
          { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
        )
      )
    );
    savedRecords = savedRecords.concat(updated.filter(Boolean));
  }

  if (toCreate.length > 0) {
    await dispatchNotifications({
      recipients: toCreate.map((record) => record.user),
      title: 'Payroll generated',
      message: `Your payroll statement for ${month} is now available.`,
      type: 'info',
      link: '/my-payroll',
      createdBy: req.user._id,
      metadata: { month },
    });
  }

  let emailedCount = 0;
  const emailFailures = [];
  if (sendEmail && savedRecords.length > 0) {
    const letterhead = letterheadDoc?.config || DEFAULT_LETTERHEAD;
    for (const payroll of savedRecords) {
      const targetUser = userById.get(String(payroll.user));
      try {
        await sendPayslipEmailRecord({ payroll, user: targetUser, letterhead });
        await Payroll.updateOne({ _id: payroll._id }, { $set: { emailed: true, emailedAt: new Date() } });
        emailedCount += 1;
      } catch (err) {
        emailFailures.push({ user: targetUser?.name || String(payroll.user), error: err.message });
      }
    }
  }

  const processedCount = savedRecords.length;
  const skippedCount = activeUsers.length - processedCount;
  await writeAuditLog(req, 'payroll.generated', 'Payroll', undefined, {
    month,
    count: toCreate.length,
    updated: toOverwrite.length,
    emailedCount,
  });

  res.status(201).json({
    message: `Processed ${processedCount} payroll records for ${month}${toOverwrite.length ? ` (${toOverwrite.length} updated)` : ''}`,
    count: processedCount,
    created: toCreate.length,
    updated: toOverwrite.length,
    skipped: skippedCount,
    emailedCount,
    emailFailures,
  });
});

const getAllPayroll = asyncHandler(async (req, res) => {
  const query = {};
  if (isRestrictedScopeUser(req.user)) {
    const deptUserIds = await getDepartmentScopedUserIds(req.user);
    if (req.query.userId) {
      validators.objectId(req.query.userId, 'userId');
      if (!deptUserIds.some((id) => String(id) === String(req.query.userId))) {
        return res.json([]);
      }
      query.user = req.query.userId;
    } else {
      query.user = { $in: deptUserIds };
    }
  } else if (req.query.userId) {
    validators.objectId(req.query.userId, 'userId');
    query.user = req.query.userId;
  }
  if (req.query.month) {
    if (!isIsoMonth(req.query.month)) throw new AppError('Month must use YYYY-MM format', 400, 'INVALID_MONTH');
    query.month = req.query.month;
  }
  if (req.query.paymentStatus) query.paymentStatus = req.query.paymentStatus;
  const payrolls = await Payroll.find(query)
    .populate('user', 'name employeeId email role department designation pan officeLocation baseSalary salaryDays')
    .sort({ month: -1, createdAt: -1 })
    .lean();
  res.json(payrolls);
});

const updatePayrollStatus = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'payroll id');
  const payroll = await Payroll.findById(req.params.id);
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (isRestrictedScopeUser(req.user)) {
    const targetUser = await User.findById(payroll.user).select('department role');
    if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
      throw new AppError('You can only update payroll records for employees in your department', 403, 'FORBIDDEN');
    }
  }

  if (req.body.paymentStatus) {
    payroll.paymentStatus = validators.enumValue(req.body.paymentStatus, ['unpaid', 'paid', 'processing'], 'paymentStatus');
    payroll.paymentDate = payroll.paymentStatus === 'paid' ? new Date() : undefined;
  }
  if (req.body.paymentMethod) {
    payroll.paymentMethod = validators.enumValue(req.body.paymentMethod, ['bank_transfer', 'cash', 'check', 'other'], 'paymentMethod');
  }
  if (req.body.referenceNumber !== undefined) {
    payroll.referenceNumber = validators.optionalString(req.body.referenceNumber, 'referenceNumber', { max: 120 });
  }
  await payroll.save();
  await writeAuditLog(req, 'payroll.updated', 'Payroll', payroll._id, {
    paymentStatus: payroll.paymentStatus,
    paymentMethod: payroll.paymentMethod,
  });
  if (req.body.paymentStatus) {
    await dispatchNotifications({
      recipients: payroll.user,
      title: 'Payroll status updated',
      message: `Your payroll for ${payroll.month} is now ${payroll.paymentStatus}.`,
      type: payroll.paymentStatus === 'paid' ? 'success' : 'info',
      link: '/my-payroll',
      createdBy: req.user._id,
      sendEmail: true,
      metadata: { payrollId: payroll._id, month: payroll.month, paymentStatus: payroll.paymentStatus },
    });
  }
  res.json(payroll);
});

const getMyPayroll = asyncHandler(async (req, res) => {
  const payrolls = await Payroll.find({ user: req.user._id })
    .populate('user', 'name employeeId email role department designation pan officeLocation')
    .sort({ month: -1 })
    .lean();
  res.json(payrolls);
});

const saveSalarySlip = asyncHandler(async (req, res) => {
  const {
    userId,
    month,
    monthlyCtc = 0,
    ctcType = 'monthly',
    ctcSource = 'structure',
    baseSalary = 0,
    allowances = {},
    deductions = {},
    attendance = {},
    unprorated = {},
    prorateFactor = 1,
    empPan,
    empNameOverride,
    empDesignationOverride,
    empOfficeLocation,
    netPayInWords,
    netSalary,
  } = req.body || {};
  validators.objectId(userId, 'userId');
  const monthStr = String(month || '');
  if (!isIsoMonth(monthStr)) throw new AppError('Month must use YYYY-MM format', 400, 'INVALID_MONTH');

  const targetUser = await User.findOne({ _id: userId, deletedAt: null });
  if (!targetUser) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only save salary slips for employees in your department', 403, 'FORBIDDEN');
  }

  const cleanAllowances = {
    da: round2(Math.max(0, Number(allowances.da || 0))),
    housing: round2(Math.max(0, Number(allowances.housing || 0))),
    conveyance: round2(Math.max(0, Number(allowances.conveyance || 0))),
    medical: round2(Math.max(0, Number(allowances.medical || 0))),
    special: round2(Math.max(0, Number(allowances.special || 0))),
  };

  const cleanDeductions = {
    pf: round2(Math.max(0, Number(deductions.pf || 0))),
    pt: round2(Math.max(0, Number(deductions.pt || 0))),
    tax: round2(Math.max(0, Number(deductions.tax || 0))),
    advance: round2(Math.max(0, Number(deductions.advance || 0))),
  };

  const cleanBase = round2(Math.max(0, Number(baseSalary || 0)));
  const computedGross = round2(cleanBase + Object.values(cleanAllowances).reduce((s, v) => s + v, 0));
  const statutoryDed = round2(cleanDeductions.pf + cleanDeductions.pt + cleanDeductions.tax);
  const salaryAfterDed = round2(computedGross - statutoryDed);
  const cleanNet = netSalary !== undefined
    ? round2(Math.max(0, Number(netSalary || 0)))
    : Math.max(0, round2(salaryAfterDed - cleanDeductions.advance));

  const cleanPan = empPan ? String(empPan).trim().toUpperCase().slice(0, 20) : targetUser.pan || '';
  if (cleanPan && cleanPan !== targetUser.pan) {
    await User.updateOne({ _id: targetUser._id }, { $set: { pan: cleanPan } });
  }

  // NOTE: Intentionally do NOT overwrite User.baseSalary or SalaryStructure.monthlyCtc
  // with prorated slip gross (fixes Salary-Structure.md section 10.3 / 15.2).
  const payroll = await Payroll.findOneAndUpdate(
    { user: userId, month: monthStr },
    {
      $set: {
        monthlyCtc: round2(Math.max(0, Number(monthlyCtc || 0))),
        ctcType: ctcType === 'annual' ? 'annual' : 'monthly',
        ctcSource: String(ctcSource || 'structure').slice(0, 60),
        baseSalary: cleanBase,
        allowances: cleanAllowances,
        deductions: cleanDeductions,
        unprorated: {
          basic: round2(Math.max(0, Number(unprorated.basic ?? cleanBase))),
          da: round2(Math.max(0, Number(unprorated.da ?? cleanAllowances.da))),
          hra: round2(Math.max(0, Number(unprorated.hra ?? cleanAllowances.housing))),
          conveyance: round2(Math.max(0, Number(unprorated.conveyance ?? cleanAllowances.conveyance))),
          medical: round2(Math.max(0, Number(unprorated.medical ?? cleanAllowances.medical))),
          special: round2(Math.max(0, Number(unprorated.special ?? cleanAllowances.special))),
          gross: round2(Math.max(0, Number(unprorated.gross ?? computedGross))),
        },
        grossSalary: computedGross,
        salaryAfterDeductions: salaryAfterDed,
        prorateFactor: Math.min(1, Math.max(0, Number(prorateFactor ?? 1) || 0)),
        attendance: {
          salaryDays: Math.max(0, Number(attendance.salaryDays ?? 30)),
          presentDays: Math.max(0, Number(attendance.presentDays ?? 30)),
          leavesTaken: Math.max(0, Number(attendance.leavesTaken ?? 0)),
          allowedLeaves: Math.max(0, Number(attendance.allowedLeaves ?? 0)),
          lopDays: Math.max(0, Number(attendance.lopDays ?? 0)),
        },
        empPan: cleanPan,
        empNameOverride: empNameOverride ? String(empNameOverride).trim().slice(0, 120) : undefined,
        empDesignationOverride: empDesignationOverride ? String(empDesignationOverride).trim().slice(0, 120) : undefined,
        empOfficeLocation: empOfficeLocation ? String(empOfficeLocation).trim().slice(0, 120) : (targetUser.officeLocation || undefined),
        netPayInWords: netPayInWords ? String(netPayInWords).trim().slice(0, 300) : `${numberToWordsIndian(cleanNet)} Only`,
        netSalary: cleanNet,
        generatedBy: req.user._id,
      },
    },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).populate('user', 'name employeeId email role department designation pan officeLocation baseSalary salaryDays');

  await writeAuditLog(req, 'payroll.slip_saved', 'Payroll', payroll._id, { userId, month: monthStr });
  res.status(200).json(payroll);
});

const emailSalarySlip = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'payroll id');
  const payroll = await Payroll.findById(req.params.id).populate('user', 'name employeeId email role department designation pan officeLocation');
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, payroll.user)) {
    throw new AppError('You can only email salary slips for employees in your department', 403, 'FORBIDDEN');
  }

  const letterheadDoc = await Settings.findOne({ type: 'payroll' }).lean();
  await sendPayslipEmailRecord({
    payroll,
    user: payroll.user,
    letterhead: letterheadDoc?.config || DEFAULT_LETTERHEAD,
  });

  payroll.emailed = true;
  payroll.emailedAt = new Date();
  await payroll.save();

  await writeAuditLog(req, 'payroll.slip_emailed', 'Payroll', payroll._id, { email: payroll.user?.email, month: payroll.month });
  res.json(payroll);
});

const deletePayrollSlip = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'payroll id');
  const payroll = await Payroll.findById(req.params.id).populate('user', 'department role');
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, payroll.user)) {
    throw new AppError('You can only delete payroll records for employees in your department', 403, 'FORBIDDEN');
  }

  await Payroll.deleteOne({ _id: payroll._id });
  await writeAuditLog(req, 'payroll.deleted', 'Payroll', payroll._id, { month: payroll.month });
  res.json({ message: 'Salary slip deleted' });
});

const getPayrollLetterhead = asyncHandler(async (_req, res) => {
  const doc = await Settings.findOne({ type: 'payroll' }).lean();
  res.json({ ...DEFAULT_LETTERHEAD, ...(doc?.config || {}) });
});

const updatePayrollLetterhead = asyncHandler(async (req, res) => {
  if (!req.body || typeof req.body !== 'object') {
    throw new AppError('Letterhead configuration must be an object', 400, 'INVALID_CONFIG');
  }
  const cleanConfig = {
    companyName: String(req.body.companyName || DEFAULT_LETTERHEAD.companyName).trim().slice(0, 140),
    employerPan: String(req.body.employerPan || DEFAULT_LETTERHEAD.employerPan).trim().toUpperCase().slice(0, 20),
    regions: String(req.body.regions || DEFAULT_LETTERHEAD.regions).trim().slice(0, 120),
    managerName: String(req.body.managerName || DEFAULT_LETTERHEAD.managerName).trim().slice(0, 120),
    managerTitle: String(req.body.managerTitle || DEFAULT_LETTERHEAD.managerTitle).trim().slice(0, 120),
    email: String(req.body.email || DEFAULT_LETTERHEAD.email).trim().slice(0, 160),
    address: String(req.body.address || DEFAULT_LETTERHEAD.address).trim().slice(0, 300),
    logoData: String(req.body.logoData || DEFAULT_LETTERHEAD.logoData),
    signatureData: String(req.body.signatureData || ''),
    stampData: String(req.body.stampData || ''),
  };

  const doc = await Settings.findOneAndUpdate(
    { type: 'payroll' },
    { $set: { config: cleanConfig, updatedBy: req.user._id } },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog(req, 'payroll.letterhead_updated', 'Settings', doc._id);
  res.json(doc.config);
});

module.exports = {
  buildPayroll,
  generatePayrollBatch,
  getAllPayroll,
  updatePayrollStatus,
  getMyPayroll,
  saveSalarySlip,
  emailSalarySlip,
  deletePayrollSlip,
  getPayrollLetterhead,
  updatePayrollLetterhead,
};
