const Payroll = require('../models/Payroll');
const User = require('../models/User');
const Leave = require('../models/Leave');
const SalaryStructure = require('../models/SalaryStructure');
const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { isIsoMonth } = require('../utils/date');
const { writeAuditLog } = require('../services/auditService');
const { dispatchNotifications } = require('../services/notificationService');
const { sendSystemEmail } = require('../services/mailService');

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

const buildPayroll = (user, structure, monthStr, generatedBy, userLeaves, year, monthIndex, daysInMonth, monthStart, monthEnd, settings) => {
  const baseSalary = Number(structure?.baseSalary ?? user.baseSalary ?? 0);
  const dailyRate = baseSalary / daysInMonth;

  let totalUnpaidDays = 0;

  userLeaves.forEach((leave) => {
    const leaveStart = new Date(leave.startDate);
    const leaveEnd = new Date(leave.endDate);

    const overlapStart = new Date(Math.max(leaveStart, monthStart));
    const overlapEnd = new Date(Math.min(leaveEnd, monthEnd));

    const overlapDays = overlapStart <= overlapEnd
      ? Math.ceil(Math.abs(overlapEnd - overlapStart) / (1000 * 60 * 60 * 24)) + 1
      : 0;

    if (overlapDays > 0) {
      if (leave.leaveType === 'Paid Leave' || leave.leaveType === 'Birthday Leave') {
        const noticeDays = (new Date(leave.startDate) - new Date(leave.createdAt)) / (1000 * 60 * 60 * 24);
        if (noticeDays >= 7) {
          // Informed 7 days before: Paid leave (no deduction)
        } else {
          // Not informed 7 days before: Unpaid leave (deducted)
          totalUnpaidDays += overlapDays;
        }
      } else {
        // All other leave types (Sick Leave, Casual Leave, Unpaid Leave, etc.) are always unpaid (deducted)
        totalUnpaidDays += overlapDays;
      }
    }
  });

  const unpaidLeaveDeduction = Math.round(totalUnpaidDays * dailyRate);

  let leaveEncashmentAmount = 0;

  if (monthIndex === 12) {
    let totalUnusedPaidDays = 0;
    
    for (let m = 1; m <= 12; m++) {
      const mStart = new Date(year, m - 1, 1);
      const mEnd = new Date(year, m, 0, 23, 59, 59, 999);
      
      let mValidPaidDays = 0;
      userLeaves.forEach((leave) => {
        const leaveStart = new Date(leave.startDate);
        const leaveEnd = new Date(leave.endDate);
        const overlapStart = new Date(Math.max(leaveStart, mStart));
        const overlapEnd = new Date(Math.min(leaveEnd, mEnd));
        if (overlapStart <= overlapEnd) {
          if (leave.leaveType === 'Paid Leave') {
            const noticeDays = (new Date(leave.startDate) - new Date(leave.createdAt)) / (1000 * 60 * 60 * 24);
            if (noticeDays >= 7) {
              mValidPaidDays += Math.ceil(Math.abs(overlapEnd - overlapStart) / (1000 * 60 * 60 * 24)) + 1;
            }
          }
        }
      });
      
      const mPaidConsumed = Math.min(1, mValidPaidDays);
      totalUnusedPaidDays += (1 - mPaidConsumed);
    }

    leaveEncashmentAmount = Math.round(totalUnusedPaidDays * dailyRate);
  }

  const allowances = {
    bonus: leaveEncashmentAmount,
    da: Number(structure?.da || 0),
    housing: Number(structure?.hra || 0),
    conveyance: Number(structure?.conveyance || 0),
    transport: Number(structure?.transportAllowance || 0),
    medical: Number(structure?.medical || 0),
    security: Number(structure?.securityAllowance || 0),
    special: Number(structure?.special || 0),
    other: Number(structure?.otherAllowances || 0),
  };

  const deductions = {
    tax: Number(structure?.taxDeduction || 0),
    pt: Number(structure?.ptDeduction || 0),
    insurance: 0,
    unpaidLeave: unpaidLeaveDeduction,
    securityDeposit: Number(structure?.securityDeposit || 0),
    pf: Number(structure?.pfDeduction || 0),
    advance: 0,
    other: Number(structure?.otherDeductions || 0),
  };

  const totalAllowances = Object.values(allowances).reduce((sum, value) => sum + value, 0);
  const totalDeductions = Object.values(deductions).reduce((sum, value) => sum + value, 0);

  return {
    user: user._id,
    month: monthStr,
    baseSalary,
    allowances,
    deductions,
    attendance: {
      salaryDays: daysInMonth,
      presentDays: Math.max(0, daysInMonth - totalUnpaidDays),
      leavesTaken: totalUnpaidDays,
      allowedLeaves: 0,
      lopDays: totalUnpaidDays,
    },
    empPan: user.pan || '',
    netSalary: Math.max(0, baseSalary + totalAllowances - totalDeductions),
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
  const gross = Number(payroll.baseSalary || 0) + allowancesTotal;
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

  const [year, monthIndex] = month.split('-').map(Number);
  const startOfYearDate = new Date(year, 0, 1);
  const monthStart = new Date(year, monthIndex - 1, 1);
  const monthEnd = new Date(year, monthIndex, 0, 23, 59, 59, 999);
  const daysInMonth = new Date(year, monthIndex, 0).getDate();

  const userQuery = { isActive: true, deletedAt: null };
  if (requestedUserIds) userQuery._id = { $in: [...requestedUserIds] };

  const [activeUsers, structures, existingPayrolls, leaves, settings, letterheadDoc] = await Promise.all([
    User.find(userQuery).select('_id name email designation pan baseSalary').lean(),
    SalaryStructure.find().lean(),
    Payroll.find({ month }).select('user').lean(),
    Leave.find({
      status: 'Approved',
      startDate: { $gte: startOfYearDate },
      endDate: { $lte: monthEnd },
    }).lean(),
    Settings.findOne({ type: 'leave-policy' }).lean(),
    Settings.findOne({ type: 'payroll' }).lean(),
  ]);

  const structureByUser = new Map(structures.map((item) => [String(item.user), item]));
  const existingUserIds = new Set(existingPayrolls.map((item) => String(item.user)));
  const userById = new Map(activeUsers.map((u) => [String(u._id), u]));

  const leavesByUser = new Map();
  leaves.forEach((leave) => {
    const userIdStr = String(leave.user);
    if (!leavesByUser.has(userIdStr)) {
      leavesByUser.set(userIdStr, []);
    }
    leavesByUser.get(userIdStr).push(leave);
  });

  const records = [];
  activeUsers.forEach((user) => {
    if (!existingUserIds.has(String(user._id))) {
      const userStructure = structureByUser.get(String(user._id));
      const userLeaves = leavesByUser.get(String(user._id)) || [];
      const record = buildPayroll(
        user,
        userStructure,
        month,
        req.user._id,
        userLeaves,
        year,
        monthIndex,
        daysInMonth,
        monthStart,
        monthEnd,
        settings
      );
      records.push(record);
    }
  });

  let inserted = [];
  if (records.length > 0) {
    inserted = await Payroll.insertMany(records, { ordered: false });
    await dispatchNotifications({
      recipients: records.map((record) => record.user),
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
  if (sendEmail && inserted.length > 0) {
    const letterhead = letterheadDoc?.config || DEFAULT_LETTERHEAD;
    for (const payroll of inserted) {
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

  await writeAuditLog(req, 'payroll.generated', 'Payroll', undefined, { month, count: records.length, emailedCount });
  res.status(201).json({
    message: `Generated ${records.length} payroll records for ${month}`,
    count: records.length,
    skipped: activeUsers.length - records.length,
    emailedCount,
    emailFailures,
  });
});

const getAllPayroll = asyncHandler(async (req, res) => {
  const query = {};
  if (req.user?.dataScope === 'department' && req.user.department) {
    const deptUserIds = await User.find({ department: req.user.department, deletedAt: null }).distinct('_id');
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
    .populate('user', 'name employeeId email role department designation pan')
    .sort({ month: -1, createdAt: -1 })
    .lean();
  res.json(payrolls);
});

const updatePayrollStatus = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'payroll id');
  const payroll = await Payroll.findById(req.params.id);
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (req.user?.dataScope === 'department' && req.user.department) {
    const targetUser = await User.findById(payroll.user).select('department');
    if (!targetUser || targetUser.department !== req.user.department) {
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
    .populate('user', 'name employeeId email role department designation pan')
    .sort({ month: -1 })
    .lean();
  res.json(payrolls);
});

const saveSalarySlip = asyncHandler(async (req, res) => {
  const { userId, month, baseSalary = 0, allowances = {}, deductions = {}, attendance = {}, empPan, empNameOverride, empDesignationOverride, netPayInWords, netSalary } = req.body || {};
  validators.objectId(userId, 'userId');
  const monthStr = String(month || '');
  if (!isIsoMonth(monthStr)) throw new AppError('Month must use YYYY-MM format', 400, 'INVALID_MONTH');

  const targetUser = await User.findOne({ _id: userId, deletedAt: null });
  if (!targetUser) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');

  if (req.user?.dataScope === 'department' && req.user.department && targetUser.department !== req.user.department) {
    throw new AppError('You can only save salary slips for employees in your department', 403, 'FORBIDDEN');
  }

  const cleanAllowances = {
    bonus: Math.max(0, Number(allowances.bonus || 0)),
    da: Math.max(0, Number(allowances.da || 0)),
    housing: Math.max(0, Number(allowances.housing || 0)),
    conveyance: Math.max(0, Number(allowances.conveyance || 0)),
    transport: Math.max(0, Number(allowances.transport || 0)),
    medical: Math.max(0, Number(allowances.medical || 0)),
    security: Math.max(0, Number(allowances.security || 0)),
    special: Math.max(0, Number(allowances.special || 0)),
    other: Math.max(0, Number(allowances.other || 0)),
  };

  const cleanDeductions = {
    tax: Math.max(0, Number(deductions.tax || 0)),
    pt: Math.max(0, Number(deductions.pt || 0)),
    insurance: Math.max(0, Number(deductions.insurance || 0)),
    unpaidLeave: Math.max(0, Number(deductions.unpaidLeave || 0)),
    securityDeposit: Math.max(0, Number(deductions.securityDeposit || 0)),
    pf: Math.max(0, Number(deductions.pf || 0)),
    advance: Math.max(0, Number(deductions.advance || 0)),
    other: Math.max(0, Number(deductions.other || 0)),
  };

  const computedAllowances = Object.values(cleanAllowances).reduce((s, v) => s + v, 0);
  const computedDeductions = Object.values(cleanDeductions).reduce((s, v) => s + v, 0);
  const cleanBase = Math.max(0, Number(baseSalary || 0));
  const cleanNet = netSalary !== undefined ? Math.max(0, Number(netSalary || 0)) : Math.max(0, cleanBase + computedAllowances - computedDeductions);

  const cleanPan = empPan ? String(empPan).trim().toUpperCase().slice(0, 20) : targetUser.pan || '';
  if (cleanPan && cleanPan !== targetUser.pan) {
    await User.updateOne({ _id: targetUser._id }, { $set: { pan: cleanPan } });
  }

  const payroll = await Payroll.findOneAndUpdate(
    { user: userId, month: monthStr },
    {
      $set: {
        baseSalary: cleanBase,
        allowances: cleanAllowances,
        deductions: cleanDeductions,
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
        netPayInWords: netPayInWords ? String(netPayInWords).trim().slice(0, 300) : undefined,
        netSalary: cleanNet,
        generatedBy: req.user._id,
      },
    },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).populate('user', 'name employeeId email role department designation pan');

  await writeAuditLog(req, 'payroll.slip_saved', 'Payroll', payroll._id, { userId, month: monthStr });
  res.status(200).json(payroll);
});

const emailSalarySlip = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'payroll id');
  const payroll = await Payroll.findById(req.params.id).populate('user', 'name employeeId email role department designation pan');
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (req.user?.dataScope === 'department' && req.user.department && payroll.user?.department !== req.user.department) {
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
  const payroll = await Payroll.findById(req.params.id).populate('user', 'department');
  if (!payroll) throw new AppError('Payroll record not found', 404, 'PAYROLL_NOT_FOUND');

  if (req.user?.dataScope === 'department' && req.user.department && payroll.user?.department !== req.user.department) {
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
