const User = require('../models/User');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Interview = require('../models/Interview');
const AssessmentCandidate = require('../models/AssessmentCandidate');
const Payroll = require('../models/Payroll');
const Department = require('../models/Department');
const BreakLog = require('../models/BreakLog');
const Notification = require('../models/Notification');
const Settings = require('../models/Settings');
const Task = require('../models/Task');
const WorkReport = require('../models/WorkReport');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const cacheService = require('../redis/cacheService');
const { startOfLogicalShiftDay, createFromIST, getISTComponents, isIsoDate, isIsoMonth } = require('../utils/date');
const { resolveShiftDetails } = require('./attendanceController');
const {
  EXCLUDED_DEPARTMENT_TARGET_ROLES,
  departmentMatch,
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  buildDepartmentUserQuery,
  getDepartmentScopedUserIds,
} = require('../utils/departmentScope');

const applyScopeArgToUserFilter = (userFilter, scopeArg) => {
  if (!scopeArg) return null;
  if (typeof scopeArg === 'object' && scopeArg.selfUserId) {
    userFilter._id = scopeArg.selfUserId;
    return userFilter;
  }
  userFilter.department = departmentMatch(scopeArg);
  userFilter.role = { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES };
  return userFilter;
};

const toDashboardScopeArg = (reqUser) => {
  if (isSelfScopedUser(reqUser)) return { selfUserId: reqUser._id };
  if (isDepartmentScopedUser(reqUser)) return reqUser.department || '__UNASSIGNED_DEPT__';
  return null;
};

const parseDashboardDate = (dateParam) => {
  if (dateParam && isIsoDate(dateParam)) {
    const [y, m, d] = String(dateParam).split('-').map(Number);
    return createFromIST(y, m - 1, d, 12, 0, 0, 0);
  }
  const parsed = dateParam ? new Date(dateParam) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

const ADMIN_ROLES = new Set(['admin', 'super admin']);
const HR_ROLES = new Set(['admin', 'super admin', 'hr']);
const RECRUITMENT_ROLES = new Set(['admin', 'super admin', 'hr', 'recruiter']);

const startOfDay = (value = new Date()) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};
const endOfDay = (value = new Date()) => {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
};
const startOfMonth = (value = new Date()) => {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), 1);
};
const startOfYear = (value = new Date()) => new Date(new Date(value).getFullYear(), 0, 1);
const addDays = (value, amount) => {
  const date = new Date(value);
  date.setDate(date.getDate() + amount);
  return date;
};
const isoMonth = (date = new Date()) => {
  const { year, month } = getISTComponents(date);
  return `${year}-${String(month).padStart(2, '0')}`;
};
const sum = (values) => values.reduce((total, value) => total + Number(value || 0), 0);
const round = (value, digits = 1) => Number(Number(value || 0).toFixed(digits));
const percentage = (value, total) => (total > 0 ? round((value / total) * 100, 1) : 0);

const DASHBOARD_PERMISSIONS = {
  admin: ['employees.read'],
  hr: ['employees.read', 'attendance.read', 'leaves.read'],
  payroll: ['payroll.read'],
  recruitment: ['recruitment.read'],
  attendance: ['attendance.read'],
};

const requireRole = (user, roles, view) => {
  const assigned = new Set(user.permissions || []);
  const allowedByPermission = assigned.has('*') || (DASHBOARD_PERMISSIONS[view] || []).some((permission) => assigned.has(permission));
  if (!roles.has(user.role) && !allowedByPermission) throw new AppError(`You are not authorized to view the ${view} dashboard`, 403, 'FORBIDDEN');
};

const getLeavePolicy = async () => {
  const settings = await Settings.findOne({ type: 'leave-policy' }).lean();
  const configured = settings?.config?.entitlements;
  return {
    'Sick Leave': Number(configured?.['Sick Leave'] ?? 0),
    'Casual Leave': Number(configured?.['Casual Leave'] ?? 0),
    'Paid Leave': Number(configured?.['Paid Leave'] ?? 12),
    'Unpaid Leave': Number(configured?.['Unpaid Leave'] ?? 0),
    'Birthday Leave': Number(configured?.['Birthday Leave'] ?? 1),
  };
};

const getDepartmentDistribution = async (scopeArg = null) => {
  const match = { deletedAt: null, isActive: true };
  applyScopeArgToUserFilter(match, scopeArg);
  const users = await User.find(match).select('department').lean();
  const counts = new Map();
  for (const u of users) {
    const label = u.department || 'Unassigned';
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => (b.value - a.value) || a.label.localeCompare(b.label));
};

const getWeeklyAttendance = async (scopeArg = null) => {
  const today = startOfDay();
  const from = addDays(today, -6);
  const userFilter = { deletedAt: null, isActive: true };
  applyScopeArgToUserFilter(userFilter, scopeArg);

  const [scopedUserIds, activeEmployees] = await Promise.all([
    scopeArg ? User.find(userFilter).distinct('_id') : null,
    User.countDocuments(userFilter),
  ]);

  const matchStage = { date: { $gte: from, $lte: endOfDay(today) } };
  if (scopedUserIds) matchStage.user = { $in: scopedUserIds };

  const attRecords = await Attendance.find(matchStage).select('date status isLateCheckIn').lean();
  const byDate = new Map();
  for (const rec of attRecords) {
    const key = new Date(rec.date).toISOString().slice(0, 10);
    const entry = byDate.get(key) || { _id: key, present: 0, late: 0, absent: 0 };
    if (['Present', 'Late', 'Half Day'].includes(rec.status)) entry.present += 1;
    if (rec.status === 'Late' || rec.isLateCheckIn) entry.late += 1;
    if (rec.status === 'Absent') entry.absent += 1;
    byDate.set(key, entry);
  }
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(from, index);
    const key = date.toISOString().slice(0, 10);
    const row = byDate.get(key) || {};
    const present = row.present || 0;
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    const computedAbsent = (row.absent && row.absent > 0)
      ? row.absent
      : (!isWeekend && date <= today ? Math.max(0, activeEmployees - present) : 0);
    return {
      date: key,
      label: date.toLocaleDateString('en-US', { weekday: 'short' }),
      present,
      late: row.late || 0,
      absent: computedAbsent,
    };
  });
};

const getMonthlyAttendance = async (scopeArg = null) => {
  const today = startOfDay();
  const mStart = startOfMonth(today);
  const userFilter = { deletedAt: null, isActive: true };
  applyScopeArgToUserFilter(userFilter, scopeArg);

  const [scopedUserIds, activeEmployees] = await Promise.all([
    scopeArg ? User.find(userFilter).distinct('_id') : null,
    User.countDocuments(userFilter),
  ]);

  const matchStage = { date: { $gte: mStart, $lte: endOfDay(today) } };
  if (scopedUserIds) matchStage.user = { $in: scopedUserIds };

  const attRecords = await Attendance.find(matchStage).select('date status isLateCheckIn').lean();
  const byDate = new Map();
  for (const rec of attRecords) {
    const key = new Date(rec.date).toISOString().slice(0, 10);
    const entry = byDate.get(key) || { _id: key, present: 0, late: 0, absent: 0 };
    if (['Present', 'Late', 'Half Day'].includes(rec.status)) entry.present += 1;
    if (rec.status === 'Late' || rec.isLateCheckIn) entry.late += 1;
    if (rec.status === 'Absent') entry.absent += 1;
    byDate.set(key, entry);
  }

  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const segments = [
    { label: 'Week 1', start: 1, end: 7 },
    { label: 'Week 2', start: 8, end: 14 },
    { label: 'Week 3', start: 15, end: 21 },
    { label: 'Week 4', start: 22, end: 28 },
    { label: 'Week 5', start: 29, end: daysInMonth },
  ];

  return segments.map((seg) => {
    let sumPresent = 0;
    let sumLate = 0;
    let sumAbsent = 0;
    let workingDays = 0;

    for (let day = seg.start; day <= seg.end; day++) {
      const d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d > today) break;
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      if (!isWeekend) workingDays += 1;
      const key = d.toISOString().slice(0, 10);
      const row = byDate.get(key) || {};
      const p = row.present || 0;
      sumPresent += p;
      sumLate += (row.late || 0);
      const computedAbsent = (row.absent && row.absent > 0)
        ? row.absent
        : (!isWeekend ? Math.max(0, activeEmployees - p) : 0);
      sumAbsent += computedAbsent;
    }

    const divisor = Math.max(1, workingDays);
    return {
      label: seg.label,
      present: Math.round(sumPresent / divisor),
      late: Math.round(sumLate / divisor),
      absent: Math.round(sumAbsent / divisor),
      totalPresent: sumPresent,
      workingDays,
    };
  });
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const getPayrollTrend = async (scopeArg = null, { referenceDate = new Date(), monthsCount = 6 } = {}) => {
  const { year: baseYear, month: baseMonth } = getISTComponents(referenceDate); // month is 1..12
  const count = Math.max(1, Math.min(24, Number(monthsCount) || 6));
  const months = Array.from({ length: count }, (_, index) => {
    const offset = count - 1 - index;
    const totalMonths = baseYear * 12 + (baseMonth - 1) - offset;
    const y = Math.floor(totalMonths / 12);
    const mZeroBased = ((totalMonths % 12) + 12) % 12;
    return {
      key: `${y}-${String(mZeroBased + 1).padStart(2, '0')}`,
      label: SHORT_MONTHS[mZeroBased],
    };
  });
  const match = { month: { $in: months.map((month) => month.key) } };
  if (scopeArg) {
    const userFilter = applyScopeArgToUserFilter({ deletedAt: null }, scopeArg);
    const scopedUserIds = await User.find(userFilter).distinct('_id');
    match.user = { $in: scopedUserIds };
  }
  const payrollDocs = await Payroll.find(match).select('month grossSalary baseSalary netSalary').lean();
  const byMonth = new Map();
  for (const doc of payrollDocs) {
    const entry = byMonth.get(doc.month) || { gross: 0, net: 0, count: 0 };
    entry.gross += Number(doc.grossSalary ?? doc.baseSalary ?? 0);
    entry.net += Number(doc.netSalary || 0);
    entry.count += 1;
    byMonth.set(doc.month, entry);
  }
  return months.map((month) => ({ ...month, ...(byMonth.get(month.key) || { gross: 0, net: 0, count: 0 }) }));
};

const getRecruitmentFunnel = async (scopeArg = null) => {
  // Query all active recruitment candidates
  const interviewFilter = { deletedAt: null };
  if (scopeArg && typeof scopeArg === 'object' && scopeArg.selfUserId) {
    interviewFilter.convertedUserId = scopeArg.selfUserId;
  } else if (scopeArg) {
    const deptRegex = departmentMatch(scopeArg);
    interviewFilter.department = deptRegex || '__NONE__';
  }
  const interviews = await Interview.find(interviewFilter)
    .select('status stage trainingStatus email candidateCode')
    .lean();

  let assessmentCandidates = [];
  if (!scopeArg) {
    try {
      assessmentCandidates = await AssessmentCandidate.find()
        .select('status colorCategory isVerified email candidateCode')
        .lean();
    } catch {
      // silently continue if collection is empty
    }
  }

  const interviewEmails = new Set(
    interviews.map((i) => String(i.email || '').toLowerCase().trim()).filter(Boolean)
  );
  const interviewCodes = new Set(
    interviews.map((i) => String(i.candidateCode || '').toUpperCase().trim()).filter(Boolean)
  );

  // Find any portal candidates not yet linked/synced to interview collection
  const unlinkedAssessments = assessmentCandidates.filter((a) => {
    const email = String(a.email || '').toLowerCase().trim();
    const code = String(a.candidateCode || '').toUpperCase().trim();
    return (!email || !interviewEmails.has(email)) && (!code || !interviewCodes.has(code));
  });

  let daily = 0;
  let assessment = 0;
  let interview = 0;
  let training = 0;
  let hired = 0;
  let shortlisted = 0;
  let rejected = 0;
  let selected = 0;

  for (const record of interviews) {
    const s = String(record.status || '').toLowerCase().trim();
    const stage = String(record.stage || '').toLowerCase().trim();
    const tStatus = String(record.trainingStatus || '').toLowerCase().trim();

    // 1. Hired / Joined Stage
    if (s === 'joined' || stage.includes('joined') || tStatus === 'joined') {
      hired += 1;
      shortlisted += 1;
    }
    // 2. Training Stage (Ongoing, Completed, Probation, In Training)
    else if (
      stage.includes('training') ||
      ['in training', 'training', 'training candidates', 'all trainees', 'ongoing', 'completed', 'probation', 'moved to probation'].includes(s) ||
      ['ongoing', 'completed', 'probation'].includes(tStatus)
    ) {
      training += 1;
      shortlisted += 1;
    }
    // 3. Interview Stage (1st Round, 2nd Round, Selected, Rejected)
    else if (
      stage.includes('interview') ||
      s.includes('1st round') ||
      s.includes('2nd round') ||
      s === 'selected' ||
      s === 'rejected'
    ) {
      interview += 1;
      if (s === 'selected') selected += 1;
      if (s === 'rejected') rejected += 1;
      else shortlisted += 1;
    }
    // 4. Assessment Stage (Pending, Running, Red, Yellow, Green, Assessment Done)
    else if (
      stage.includes('assessment') ||
      ['pending', 'running', 'red', 'yellow', 'green', 'assessment done'].includes(s) ||
      s.includes('assessment')
    ) {
      assessment += 1;
      // Green, Yellow, and completed assessments count as shortlisted for interview review
      if (['green', 'yellow', 'assessment done'].includes(s)) {
        shortlisted += 1;
      }
    }
    // 5. Daily Candidate Intake Stage (New candidate info, scheduled, reschedule, etc.)
    else {
      daily += 1;
      if (s === 'interview scheduled' || s === 'scheduled') {
        shortlisted += 1;
      }
    }
  }

  // Account for any unlinked assessment candidate registrations
  for (const a of unlinkedAssessments) {
    const s = String(a.status || '').toLowerCase().trim();
    const cat = String(a.colorCategory || '').toLowerCase().trim();
    assessment += 1;
    if (['green', 'yellow'].includes(cat) || s === 'completed') {
      shortlisted += 1;
    }
  }

  const applied = interviews.length + unlinkedAssessments.length;

  return {
    applied,
    daily,
    assessment,
    shortlisted: Math.max(shortlisted, interview + training + hired),
    interviewed: interview,
    interview,
    training,
    hired,
    rejected,
    selected,
  };
};

const adminDashboard = async (query = {}, reqUser = null) => {
  const validDate = parseDashboardDate(query.date);
  const today = query.date && isIsoDate(query.date) ? startOfLogicalShiftDay(query.date) : startOfLogicalShiftDay(validDate);
  const month = query.month && isIsoMonth(query.month) ? query.month : isoMonth(validDate);
  const monthStart = startOfMonth(validDate);

  const isRestricted = isRestrictedScopeUser(reqUser);
  const isSelfScoped = isSelfScopedUser(reqUser);
  const userFilter = buildDepartmentUserQuery(reqUser, { deletedAt: null });

  const [scopedUserIds] = await Promise.all([
    isRestricted ? User.find(userFilter).distinct('_id') : null,
  ]);

  const attPresentQuery = { date: today, status: { $in: ['Present', 'Late', 'Half Day'] } };
  const attLateQuery = { date: today, $or: [{ status: 'Late' }, { isLateCheckIn: true }] };
  const leavePendingQuery = { status: 'Pending' };
  const payrollQuery = { month };
  if (isRestricted) {
    attPresentQuery.user = { $in: scopedUserIds };
    attLateQuery.user = { $in: scopedUserIds };
    leavePendingQuery.user = { $in: scopedUserIds };
    payrollQuery.user = { $in: scopedUserIds };
  }

  const interviewScope = isSelfScoped
    ? { convertedUserId: reqUser._id }
    : isRestricted
      ? { department: departmentMatch(reqUser.department) || '__NONE__' }
      : {};
  const scopedDeptArg = toDashboardScopeArg(reqUser);

  const [
    totalEmployees, activeEmployees, inactiveEmployees, newJoiners, departments,
    presentToday, lateToday, pendingLeaves, payrollRows, upcomingInterviews,
    distribution, weeklyAttendance, monthlyAttendance, payrollTrend12, pendingApprovalRows, recentCandidates,
    recruitment, lateRows,
  ] = await Promise.all([
    User.countDocuments(userFilter),
    User.countDocuments({ ...userFilter, isActive: true }),
    User.countDocuments({ ...userFilter, isActive: false }),
    User.countDocuments({ ...userFilter, createdAt: { $gte: monthStart } }),
    isRestricted ? (reqUser.department ? 1 : 0) : Department.countDocuments({ isActive: true }),
    Attendance.countDocuments(attPresentQuery),
    Attendance.countDocuments(attLateQuery),
    Leave.countDocuments(leavePendingQuery),
    Payroll.find(payrollQuery).select('netSalary paymentStatus').lean(),
    Interview.countDocuments({
      ...interviewScope,
      interviewDate: { $gte: startOfDay(validDate) },
      status: { $nin: ['Rejected', 'Joined', 'Completed', 'Left', 'Ineligible', 'Discontinued'] },
    }),
    getDepartmentDistribution(scopedDeptArg),
    getWeeklyAttendance(scopedDeptArg),
    getMonthlyAttendance(scopedDeptArg),
    getPayrollTrend(scopedDeptArg, { referenceDate: validDate, monthsCount: 12 }),
    Leave.find(leavePendingQuery).populate('user', 'name employeeId department profileImage').sort({ createdAt: 1 }).limit(5).lean(),
    Interview.find(interviewScope).sort({ entryDate: -1, createdAt: -1 }).limit(5).lean(),
    getRecruitmentFunnel(scopedDeptArg),
    Attendance.find(attLateQuery)
      .populate('user', 'name department employeeId profileImage')
      .sort({ loginTime: 1 })
      .limit(10)
      .lean(),
  ]);
  const payrollTrend = payrollTrend12.slice(-6);
  const payrollNet = sum(payrollRows.map((row) => row.netSalary));
  const paidCount = payrollRows.filter((row) => row.paymentStatus === 'paid').length;
  return {
    view: 'admin', generatedAt: new Date(),
    selectedDate: validDate.toISOString().slice(0, 10),
    selectedMonth: month,
    kpis: { totalEmployees, activeEmployees, inactiveEmployees, newJoiners, departments, presentToday, lateToday, absentToday: Math.max(0, activeEmployees - presentToday), pendingLeaves, upcomingInterviews, payrollNet, payrollCount: payrollRows.length, paidCount },
    distribution, weeklyAttendance, monthlyAttendance, payrollTrend, payrollTrend12,
    pendingApprovals: pendingApprovalRows,
    recentCandidates,
    recruitment,
    lateArrivals: lateRows,
  };
};

const employeeDashboard = async (user, query = {}) => {
  const validDate = parseDashboardDate(query.date);
  const now = new Date();
  const istNow = getISTComponents(now);
  const todayIstIso = istNow
    ? `${istNow.year}-${String(istNow.month + 1).padStart(2, '0')}-${String(istNow.date).padStart(2, '0')}`
    : '';
  const isViewingLiveToday = !query.date || !isIsoDate(query.date) || query.date === todayIstIso;
  const shiftDetails = isViewingLiveToday ? await resolveShiftDetails(user, now) : null;
  const today = shiftDetails
    ? shiftDetails.logicalDate
    : startOfLogicalShiftDay(query.date);
  const weekStart = addDays(startOfDay(validDate), -6);
  const monthStart = startOfMonth(validDate);
  const yearStart = startOfYear(validDate);
  const reportIso = isIsoDate(query.date) ? query.date : todayIstIso;
  const reportDateObj = reportIso ? new Date(`${reportIso}T00:00:00.000Z`) : startOfDay(validDate);
  const [employee, attendanceRows, todayAttendance, breaks, leaves, policy, payroll, notifications, allTasks, todayWorkReport, recentWorkReports] = await Promise.all([
    User.findById(user._id).lean(),
    Attendance.find({ user: user._id, date: { $gte: yearStart } }).sort({ date: -1 }).lean(),
    Attendance.findOne({ user: user._id, date: today }).lean(),
    BreakLog.find({ user: user._id, startTime: { $gte: today } }).sort({ startTime: 1 }).lean(),
    Leave.find({ user: user._id, startDate: { $gte: yearStart } }).sort({ createdAt: -1 }).lean(),
    getLeavePolicy(),
    Payroll.findOne({ user: user._id }).sort({ month: -1 }).lean(),
    Notification.find({ recipient: user._id }).sort({ createdAt: -1 }).limit(5).lean(),
    Task.find({ assignee: user._id }).sort({ status: 1, dueDate: 1, createdAt: -1 }).limit(25).lean(),
    WorkReport.findOne({ user: user._id, date: reportDateObj }).lean(),
    WorkReport.find({ user: user._id }).sort({ date: -1 }).limit(7).lean(),
  ]);
  const approvedLeaves = leaves.filter((leave) => leave.status === 'Approved');
  const usedByType = approvedLeaves.reduce((map, leave) => {
    const days = Math.floor((new Date(leave.endDate) - new Date(leave.startDate)) / 86400000) + 1;
    map[leave.leaveType] = (map[leave.leaveType] || 0) + days;
    return map;
  }, {});
  const leaveBalances = Object.entries(policy).map(([type, entitlement]) => ({
    type,
    entitlement,
    used: usedByType[type] || 0,
    remaining: entitlement > 0 ? Math.max(0, entitlement - (usedByType[type] || 0)) : null,
  }));
  const totalBreakMinutes = sum(breaks.map((item) => item.actualDuration || (item.endTime ? Math.ceil((new Date(item.endTime) - new Date(item.startTime)) / 60000) : 0)));
  const todayHours = todayAttendance
    ? (todayAttendance.totalHours || (todayAttendance.loginTime ? (now - new Date(todayAttendance.loginTime)) / 3600000 : 0))
    : 0;
  const todayWithFlags = todayAttendance
    ? {
        ...todayAttendance,
        isEarlyCheckout: Boolean(
          todayAttendance.logoutTime &&
            !todayAttendance.isManualOverride &&
            (todayAttendance.isEarlyCheckout || Number(todayAttendance.grossHours || todayAttendance.totalHours || 0) < 7.5)
        ),
      }
    : todayAttendance;
  const getRowHours = (row) => {
    if (todayAttendance && row._id.toString() === todayAttendance._id.toString()) {
      return todayHours;
    }
    return row.totalHours || 0;
  };
  const weekHours = sum(attendanceRows.filter((row) => new Date(row.date) >= weekStart).map(getRowHours));
  const monthHours = sum(attendanceRows.filter((row) => new Date(row.date) >= monthStart).map(getRowHours));
  const yearlyHours = sum(attendanceRows.map(getRowHours));
  const taskList = Array.isArray(allTasks) ? allTasks : [];
  const tasksSummary = {
    total: taskList.length,
    pending: taskList.filter((t) => t.status === 'pending').length,
    inProgress: taskList.filter((t) => t.status === 'in progress').length,
    completed: taskList.filter((t) => t.status === 'completed').length,
  };
  const prioritizedTasks = [
    ...taskList.filter((t) => t.status !== 'completed'),
    ...taskList.filter((t) => t.status === 'completed'),
  ].slice(0, 8);

  return {
    view: 'employee', generatedAt: new Date(), employee,
    attendance: {
      today: todayWithFlags,
      records: attendanceRows.slice(0, 14),
      totalHoursToday: round(todayAttendance?.totalHours || (todayAttendance?.loginTime ? (now - new Date(todayAttendance.loginTime)) / 3600000 : 0), 2),
      totalHoursWeek: round(weekHours, 2),
      totalHoursMonth: round(monthHours, 2),
      totalHoursYear: round(yearlyHours, 2),
      overtimeMonth: round(Math.max(0, monthHours - (attendanceRows.filter((row) => new Date(row.date) >= monthStart).length * 8)), 2),
      breakMinutesToday: totalBreakMinutes,
    },
    leaveBalances,
    leaveSummary: {
      total: sum(Object.values(policy)),
      used: sum(Object.values(usedByType)),
      pending: leaves.filter((leave) => leave.status === 'Pending').length,
      rejected: leaves.filter((leave) => leave.status === 'Rejected').length,
    },
    recentLeaves: leaves.slice(0, 5), payroll, notifications,
    tasks: prioritizedTasks,
    tasksSummary,
    workReport: {
      date: reportIso,
      today: todayWorkReport || null,
      recent: Array.isArray(recentWorkReports) ? recentWorkReports : [],
    },
  };
};

const hrDashboard = async (query = {}, reqUser = null) => {
  const validDate = parseDashboardDate(query.date);
  const today = query.date && isIsoDate(query.date) ? startOfLogicalShiftDay(query.date) : startOfLogicalShiftDay(validDate);
  const month = query.month && isIsoMonth(query.month) ? query.month : isoMonth(validDate);
  const monthStart = startOfMonth(validDate);

  const isRestricted = isRestrictedScopeUser(reqUser);
  const isSelfScoped = isSelfScopedUser(reqUser);
  const userFilter = buildDepartmentUserQuery(reqUser, { deletedAt: null });

  const [scopedUserIds] = await Promise.all([
    isRestricted ? User.find(userFilter).distinct('_id') : null,
  ]);

  const attPresentQuery = { date: today, status: { $in: ['Present', 'Late', 'Half Day'] } };
  const attLateQuery = { date: today, $or: [{ status: 'Late' }, { isLateCheckIn: true }] };
  const leavePendingQuery = { status: 'Pending' };
  const payrollMatch = { month };
  if (isRestricted) {
    attPresentQuery.user = { $in: scopedUserIds };
    attLateQuery.user = { $in: scopedUserIds };
    leavePendingQuery.user = { $in: scopedUserIds };
    payrollMatch.user = { $in: scopedUserIds };
  }

  const interviewScope = isSelfScoped
    ? { convertedUserId: reqUser._id }
    : isRestricted
      ? { department: departmentMatch(reqUser.department) || '__NONE__' }
      : {};
  const scopedDeptArg = toDashboardScopeArg(reqUser);

  const [
    totalEmployees, activeEmployees, newJoiners, lateToday, attendanceToday,
    payroll, distribution, weeklyAttendance, monthlyAttendance, pendingApprovals, upcomingInterviews,
    lateRows, funnel,
  ] = await Promise.all([
    User.countDocuments(userFilter),
    User.countDocuments({ ...userFilter, isActive: true }),
    User.countDocuments({ ...userFilter, createdAt: { $gte: monthStart } }),
    Attendance.countDocuments(attLateQuery),
    Attendance.countDocuments(attPresentQuery),
    Payroll.find(payrollMatch).select('netSalary').lean().then((docs) => [
      { _id: null, net: docs.reduce((acc, d) => acc + Number(d.netSalary || 0), 0), count: docs.length },
    ]),
    getDepartmentDistribution(scopedDeptArg),
    getWeeklyAttendance(scopedDeptArg),
    getMonthlyAttendance(scopedDeptArg),
    Leave.find(leavePendingQuery).populate('user', 'name employeeId department profileImage').sort({ createdAt: 1 }).limit(6).lean(),
    Interview.find({
      ...interviewScope,
      interviewDate: { $gte: startOfDay(validDate) },
      status: { $nin: ['Rejected', 'Joined', 'Completed', 'Left', 'Ineligible', 'Discontinued'] },
    })
      .select('candidateName candidatePost phoneNumber interviewDate interviewTime status branch')
      .sort({ interviewDate: 1 })
      .limit(6)
      .lean(),
    Attendance.find(attLateQuery)
      .populate('user', 'name department employeeId profileImage')
      .sort({ loginTime: 1 })
      .limit(10)
      .lean(),
    getRecruitmentFunnel(scopedDeptArg),
  ]);
  return {
    view: 'hr', generatedAt: new Date(),
    selectedDate: validDate.toISOString().slice(0, 10),
    selectedMonth: month,
    kpis: { totalEmployees, activeEmployees, newJoiners, lateToday, attendanceToday, attendanceRate: percentage(attendanceToday, activeEmployees), payrollCost: payroll[0]?.net || 0 },
    distribution, weeklyAttendance, monthlyAttendance, pendingApprovals, upcomingInterviews, lateArrivals: lateRows, recruitment: funnel,
  };
};

const payrollDashboard = async (query = {}, reqUser = null) => {
  const month = isoMonth();
  const isRestricted = isRestrictedScopeUser(reqUser);
  const match = { month };
  if (isRestricted) {
    const deptUserIds = await getDepartmentScopedUserIds(reqUser);
    match.user = { $in: deptUserIds };
  }
  const [records, trend] = await Promise.all([
    Payroll.find(match).populate('user', 'name employeeId department designation').lean(),
    getPayrollTrend(toDashboardScopeArg(reqUser)),
  ]);
  const gross = sum(records.map((row) => row.baseSalary + sum(Object.values(row.allowances || {}))));
  const deductions = sum(records.map((row) => sum(Object.values(row.deductions || {}))));
  const net = sum(records.map((row) => row.netSalary));
  const statuses = records.reduce((map, row) => {
    map[row.paymentStatus] = (map[row.paymentStatus] || 0) + 1;
    return map;
  }, {});
  const salaryRanges = [
    { min: 0, max: 30000, label: 'Below 30K' },
    { min: 30000, max: 50000, label: '30K–50K' },
    { min: 50000, max: 80000, label: '50K–80K' },
    { min: 80000, max: 120000, label: '80K–120K' },
    { min: 120000, max: Infinity, label: '120K+' },
  ].map((range) => ({ ...range, count: records.filter((row) => row.netSalary >= range.min && row.netSalary < range.max).length }));
  return {
    view: 'payroll', generatedAt: new Date(), month,
    overview: { gross, deductions, net, count: records.length, average: records.length ? round(net / records.length, 2) : 0, highest: records.length ? Math.max(...records.map((row) => row.netSalary)) : 0, statuses },
    salaryRanges, trend,
    pipeline: [
      { id: 'validation', label: 'Data validation', status: records.length ? 'completed' : 'pending' },
      { id: 'attendance', label: 'Attendance calculation', status: records.length ? 'completed' : 'pending' },
      { id: 'salary', label: 'Salary computation', status: records.length ? 'completed' : 'pending' },
      { id: 'deductions', label: 'Deductions processing', status: statuses.processing ? 'running' : (records.length ? 'completed' : 'pending') },
      { id: 'verification', label: 'Final verification', status: statuses.unpaid ? 'pending' : (records.length ? 'completed' : 'pending') },
      { id: 'payment', label: 'Payment generation', status: statuses.paid === records.length && records.length ? 'completed' : 'pending' },
    ],
    recent: records.slice(0, 8),
  };
};

const recruitmentDashboard = async (_query = {}, reqUser = null) => {
  const isRestricted = isRestrictedScopeUser(reqUser);
  const isSelfScoped = isSelfScopedUser(reqUser);
  const interviewScope = isSelfScoped
    ? { convertedUserId: reqUser._id }
    : isRestricted
      ? { department: departmentMatch(reqUser.department) || '__NONE__' }
      : {};
  const [funnel, candidates, upcoming, byPost] = await Promise.all([
    getRecruitmentFunnel(toDashboardScopeArg(reqUser)),
    Interview.find(interviewScope).sort({ entryDate: -1, createdAt: -1 }).limit(8).lean(),
    Interview.find({
      ...interviewScope,
      interviewDate: { $gte: startOfDay() },
      status: { $nin: ['Rejected', 'Joined', 'Completed', 'Left', 'Ineligible', 'Discontinued'] },
    })
      .select('candidateName candidatePost phoneNumber interviewDate interviewTime status branch')
      .sort({ interviewDate: 1 })
      .limit(6)
      .lean(),
    Interview.find(isRestricted ? interviewScope : {}).select('candidatePost status').lean().then((docs) => {
      const map = new Map();
      for (const d of docs) {
        const label = d.candidatePost || 'Unspecified';
        const cur = map.get(label) || { label, applicants: 0, hired: 0 };
        cur.applicants += 1;
        if (d.status === 'Joined') cur.hired += 1;
        map.set(label, cur);
      }
      return Array.from(map.values()).sort((a, b) => b.applicants - a.applicants).slice(0, 8);
    }),
  ]);
  return { view: 'recruitment', generatedAt: new Date(), funnel, candidates, upcoming, byPost };
};

const attendanceDashboard = async (query = {}, reqUser = null) => {
  let today;
  if (query.date && isIsoDate(query.date)) {
    today = startOfLogicalShiftDay(query.date);
  } else {
    const ist = getISTComponents(new Date());
    today = createFromIST(ist.year, ist.month, ist.date, 0, 0, 0, 0);
  }
  const monthStart = startOfMonth(today);
  const now = new Date();

  const isRestricted = isRestrictedScopeUser(reqUser);
  const userFilter = buildDepartmentUserQuery(reqUser, { deletedAt: null, isActive: true });

  const [activeEmployees, scopedUserIds] = await Promise.all([
    User.countDocuments(userFilter),
    isRestricted ? User.find(userFilter).distinct('_id') : null,
  ]);

  const todayQuery = { date: today };
  const monthlyQuery = { date: { $gte: monthStart } };
  const lateQuery = { date: today, $or: [{ status: 'Late' }, { isLateCheckIn: true }] };
  const breakQuery = { startTime: { $gte: today } };

  if (isRestricted) {
    todayQuery.user = { $in: scopedUserIds };
    monthlyQuery.user = { $in: scopedUserIds };
    lateQuery.user = { $in: scopedUserIds };
    breakQuery.user = { $in: scopedUserIds };
  }

  const [todayRows, monthlyRows, weekly, lateEmployees, breaks] = await Promise.all([
    Attendance.find(todayQuery).populate('user', 'name employeeId department profileImage').sort({ loginTime: 1 }).lean(),
    Attendance.find(monthlyQuery).lean(),
    getWeeklyAttendance(toDashboardScopeArg(reqUser)),
    Attendance.find(lateQuery).populate('user', 'name employeeId department profileImage').sort({ loginTime: 1 }).limit(10).lean(),
    BreakLog.find(breakQuery).lean(),
  ]);
  const present = todayRows.filter((row) => ['Present', 'Late', 'Half Day'].includes(row.status)).length;
  const late = todayRows.filter((row) => row.status === 'Late' || row.isLateCheckIn).length;
  const absent = Math.max(0, activeEmployees - present);

  const getRecordHours = (row) => {
    if (row.totalHours) return row.totalHours;
    if (row.loginTime && !row.logoutTime) {
      return (now - new Date(row.loginTime)) / 3600000;
    }
    return 0;
  };
  const avgHours = monthlyRows.length ? round(sum(monthlyRows.map(getRecordHours)) / monthlyRows.length, 2) : 0;

  const processedTodayRows = todayRows.map((row) => {
    if (row.loginTime && !row.logoutTime) {
      const elapsed = (now - new Date(row.loginTime)) / 3600000;
      return {
        ...row,
        totalHours: round(elapsed, 2),
      };
    }
    return row;
  });

  const missingPunches = todayRows.filter((row) => row.loginTime && !row.logoutTime).length;
  const breakMinutes = sum(breaks.map((row) => row.actualDuration));
  return {
    view: 'attendance', generatedAt: new Date(),
    kpis: { activeEmployees, totalEmployees: activeEmployees, present, late, absent, attendanceRate: percentage(present, activeEmployees), pendingRegularizations: missingPunches, averageHours: avgHours, breakMinutes },
    weekly, todayRows: processedTodayRows, lateEmployees,
  };
};

const buildView = async (view, user, query = {}) => {
  switch (view) {
    case 'employee': return employeeDashboard(user, query);
    case 'admin': requireRole(user, ADMIN_ROLES, view); return adminDashboard(query, user);
    case 'hr': requireRole(user, HR_ROLES, view); return hrDashboard(query, user);
    case 'payroll': requireRole(user, ADMIN_ROLES, view); return payrollDashboard(query, user);
    case 'recruitment': requireRole(user, RECRUITMENT_ROLES, view); return recruitmentDashboard(query, user);
    case 'attendance': requireRole(user, HR_ROLES, view); return attendanceDashboard(query, user);
    default: throw new AppError('Unknown dashboard view', 404, 'DASHBOARD_NOT_FOUND');
  }
};

const getDashboardCacheKey = (view, user, query = {}) => {
  const scopeArg = toDashboardScopeArg(user);
  const scopeKey = scopeArg && typeof scopeArg === 'object'
    ? `self:${scopeArg.selfUserId}`
    : (scopeArg ? `dept:${String(scopeArg).trim().toLowerCase()}` : 'all');
  const dateKey = String(query.date || query.month || '').trim();
  const deptKey = String(query.department || '').trim().toLowerCase();
  const roleKey = String(user?.role || '').trim().toLowerCase();
  return `dashboard:v1:${view}:${roleKey}:${scopeKey}:${dateKey}:${deptKey}`;
};

const getDashboard = asyncHandler(async (req, res) => {
  const view = ADMIN_ROLES.has(req.user.role) ? 'admin' : 'employee';
  const cacheKey = getDashboardCacheKey(view, req.user, req.query);
  const payload = await cacheService.withCache(cacheKey, 20, () => buildView(view, req.user, req.query));
  res.json(payload);
});

const getDashboardView = asyncHandler(async (req, res) => {
  const view = String(req.params.view || '').toLowerCase();
  const cacheKey = getDashboardCacheKey(view, req.user, req.query);
  const payload = await cacheService.withCache(cacheKey, 20, () => buildView(view, req.user, req.query));
  res.json(payload);
});

module.exports = { getDashboard, getDashboardView };
