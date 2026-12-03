const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const BreakLog = require('../models/BreakLog');
const User = require('../models/User');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { startOfLogicalShiftDay, logicalShiftWindow, getISTComponents, createFromIST } = require('../utils/date');
const { writeAuditLog } = require('../services/auditService');
const { dispatchNotifications } = require('../services/notificationService');
const { convertCandidateToProbationEmployee } = require('../services/trainingMilestoneService');
const {
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  isSameDepartment,
  buildDepartmentUserQuery,
  getDepartmentScopedUserIds,
  isTargetUserInDepartmentScope,
} = require('../utils/departmentScope');

const EARLY_CHECKOUT_MIN_HOURS = 7.5;

const isRecordEarlyCheckout = (record) => {
  if (!record?.loginTime || !record?.logoutTime || record?.isManualOverride) return false;
  if (typeof record.isEarlyCheckout === 'boolean' && record.isEarlyCheckout) return true;
  const workedHours = Number(record.grossHours || record.totalHours || 0);
  return workedHours < EARLY_CHECKOUT_MIN_HOURS;
};

const resolveShiftDetails = async (user, date = new Date()) => {
  let shift = null;
  const shiftSettings = await Settings.findOne({ type: 'shifts' }).lean();
  const shifts = shiftSettings?.config || [];
  if (user?.shift) {
    shift = shifts.find(
      (s) =>
        String(s.id) === String(user.shift) ||
        String(s._id) === String(user.shift) ||
        String(s.shiftName || s.name || '').toLowerCase() === String(user.shift).trim().toLowerCase()
    );
  }

  // Employees without an assigned shift are treated as Flexible Shift (no fixed start time / no late penalty)
  const isFlexible = !shift;
  if (isFlexible) {
    shift = {
      id: 'flexible',
      shiftName: 'Flexible Shift',
      startTime: null,
      endTime: null,
      gracePeriod: 0,
      isFlexible: true,
    };
  }

  const isNight = Boolean(
    shift?.isNightShift ||
    (shift?.startTime && shift?.endTime && shift.endTime <= shift.startTime)
  );

  const istNow = getISTComponents(date);
  let logicalDate;

  if (isNight && shift?.startTime && shift?.endTime) {
    const [sh] = shift.startTime.split(':').map(Number);
    const [eh] = shift.endTime.split(':').map(Number);
    // For night shifts spanning midnight:
    // If current time is early morning before shift end + 4 hours (e.g. 00:00 to 10:00 AM),
    // the shift belongs to the previous day when it started.
    const morningCutoff = Math.min(13, eh + 4);
    if (istNow.hours < morningCutoff) {
      const yesterday = createFromIST(istNow.year, istNow.month, istNow.date - 1);
      const istYesterday = getISTComponents(yesterday);
      logicalDate = createFromIST(istYesterday.year, istYesterday.month, istYesterday.date, 0, 0, 0, 0);
    } else {
      logicalDate = createFromIST(istNow.year, istNow.month, istNow.date, 0, 0, 0, 0);
    }
  } else if (!isFlexible && shift?.startTime && shift?.endTime) {
    // Fixed daytime shifts belong to their own IST calendar date (never roll morning check-ins back to yesterday)
    logicalDate = createFromIST(istNow.year, istNow.month, istNow.date, 0, 0, 0, 0);
  } else {
    logicalDate = startOfLogicalShiftDay(date);
  }

  const istLogical = getISTComponents(logicalDate);
  let shiftStart = null;
  let shiftEnd = null;

  if (shift && shift.startTime && shift.endTime) {
    const [sh, sm] = shift.startTime.split(':').map(Number);
    const [eh, em] = shift.endTime.split(':').map(Number);
    shiftStart = createFromIST(istLogical.year, istLogical.month, istLogical.date, sh, sm, 0, 0);
    shiftEnd = createFromIST(istLogical.year, istLogical.month, istLogical.date, eh, em, 0, 0);
    if (isNight) {
      shiftEnd = new Date(shiftEnd.getTime() + 24 * 60 * 60 * 1000);
    }
  }

  return {
    shift,
    isFlexible,
    isNight,
    logicalDate,
    shiftStart,
    shiftEnd,
  };
};

const getConsecutiveLateStreak = async (userId, beforeDate) => {
  const recentRecords = await Attendance.find({
    user: userId,
    date: { $lt: beforeDate },
  })
    .sort({ date: -1 })
    .limit(15)
    .select('status isLateCheckIn isLatePenalty')
    .lean();

  let streak = 0;
  for (const row of recentRecords) {
    if (row.isLateCheckIn || row.status === 'Late' || row.isLatePenalty) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
};

const autoResolveMissingPunches = async (req = { ip: '127.0.0.1', userAgent: 'scheduler-worker' }) => {
  try {
    const now = new Date();
    const todayLogical = startOfLogicalShiftDay(now);
    if (!todayLogical) return;

    // Find all attendance records with loginTime but no logoutTime
    const openRecords = await Attendance.find({
      logoutTime: null,
      loginTime: { $ne: null },
    }).populate('user');

    if (!openRecords.length) return;

    const shiftSettings = await Settings.findOne({ type: 'shifts' }).lean();
    const shifts = shiftSettings?.config || [];
    const shiftsMap = new Map(shifts.map((s) => [s.id, s]));

    for (const record of openRecords) {
      const isPastDay = record.date < todayLogical;
      const userShiftId = record.user?.shift;
      const shift = userShiftId ? shiftsMap.get(userShiftId) : null;
      const isNight = Boolean(shift?.isNightShift || (shift?.startTime && shift?.endTime && shift.endTime <= shift.startTime));

      let scheduledEnd = null;
      if (shift && shift.endTime) {
        const [eh, em] = shift.endTime.split(':').map(Number);
        const istLogical = getISTComponents(record.date);
        scheduledEnd = createFromIST(istLogical.year, istLogical.month, istLogical.date, eh, em, 0, 0);
        if (isNight) {
          scheduledEnd = new Date(scheduledEnd.getTime() + 24 * 60 * 60 * 1000);
        }
      } else if (record.loginTime) {
        scheduledEnd = new Date(record.loginTime.getTime() + 9 * 60 * 60 * 1000);
      }

      const effectiveEnd = record.extendedUntil || scheduledEnd;
      // Auto-checkout threshold is 25 minutes after effective shift end (15 min prompt + 10 min timeout)
      const autoCheckoutThreshold = effectiveEnd ? new Date(effectiveEnd.getTime() + 25 * 60 * 1000) : null;

      // Auto-checkout if previous day, or if past today's auto-checkout threshold
      if (isPastDay || (autoCheckoutThreshold && now >= autoCheckoutThreshold)) {
        record.logoutTime = now;
        record.autoPunchedOut = true;
        await record.save();

        await writeAuditLog(req, 'attendance.auto_punch_out', 'Attendance', record._id, {
          totalHours: record.totalHours,
          userId: record.user?._id,
          userEmail: record.user?.email,
          reason: isPastDay ? 'missing_previous_day_punch' : 'overtime_unanswered_timeout',
        });
      }
    }
  } catch (error) {
    console.error('Failed to auto-resolve missing punches:', error);
  }
};

const populateActiveHours = async (records) => {
  if (!records || !records.length) return records;

  records.forEach((record) => {
    if (record.loginTime && record.logoutTime) {
      record.isEarlyCheckout = isRecordEarlyCheckout(record);
    }
  });

  const todayLogical = startOfLogicalShiftDay(new Date()).getTime();
  const activeRecords = records.filter(r => r.loginTime && !r.logoutTime && r.date && new Date(r.date).getTime() === todayLogical);
  if (!activeRecords.length) return records;

  const userIds = activeRecords.map(r => r.user?._id || r.user);
  const { start, end } = logicalShiftWindow(new Date());

  const breaks = await BreakLog.find({
    user: { $in: userIds },
    startTime: { $gte: start, $lte: end }
  }).lean();

  const breaksByUser = breaks.reduce((map, item) => {
    const key = String(item.user);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
    return map;
  }, new Map());

  const now = new Date();
  activeRecords.forEach((record) => {
    const userBreaks = breaksByUser.get(String(record.user?._id || record.user)) || [];
    const grossMs = Math.max(0, now - new Date(record.loginTime));
    const breakMs = userBreaks.reduce((total, item) => total + Math.max(0, (item.endTime ? new Date(item.endTime) : now) - new Date(item.startTime)), 0);
    const grossWorkingHours = Math.max(0, grossMs - breakMs) / 3600000;
    record.grossHours = grossWorkingHours;
    const penalty = record.isLatePenalty ? (record.penaltyDeductionHours || 4.5) : 0;
    record.totalHours = Math.max(0, grossWorkingHours - penalty);
  });

  return records;
};

const getMyAttendance = asyncHandler(async (req, res) => {
  const query = { user: req.user._id };
  if (req.query.from || req.query.to) {
    query.date = {};
    if (req.query.from) query.date.$gte = new Date(req.query.from);
    if (req.query.to) query.date.$lte = new Date(req.query.to);
  }
  if (req.query.status) query.status = validators.enumValue(req.query.status, ['Present', 'Absent', 'Late', 'Half Day'], 'status');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
  const [items, total] = await Promise.all([
    Attendance.find(query).sort({ date: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Attendance.countDocuments(query),
  ]);
  const populatedItems = await populateActiveHours(items);
  res.json({ items: populatedItems, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const getAllAttendance = asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.from || req.query.to) {
    query.date = {};
    if (req.query.from) query.date.$gte = new Date(req.query.from);
    if (req.query.to) query.date.$lte = new Date(req.query.to);
  }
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
  const records = await Attendance.find(query)
    .populate('user', 'name email employeeId role department shift profileImage')
    .sort({ date: -1, loginTime: -1 })
    .lean();
  const populatedRecords = await populateActiveHours(records);
  res.json(populatedRecords);
});

const getLiveAttendance = asyncHandler(async (req, res) => {
  const now = new Date();
  const logicalDate = startOfLogicalShiftDay(now);
  const window = logicalShiftWindow(now);
  const userFilter = buildDepartmentUserQuery(req.user, { deletedAt: null, isActive: true });
  const [employees, attendance, breaks] = await Promise.all([
    User.find(userFilter).select('name email employeeId department designation profileImage shift').sort({ name: 1 }).lean(),
    Attendance.find({ date: logicalDate }).lean(),
    BreakLog.find({ startTime: { $gte: window.start, $lte: window.end } }).sort({ startTime: 1 }).lean(),
  ]);
  const attendanceByUser = new Map(attendance.map((record) => [String(record.user), record]));
  const breaksByUser = breaks.reduce((map, item) => { const key = String(item.user); if (!map.has(key)) map.set(key, []); map.get(key).push(item); return map; }, new Map());
  const rows = employees.map((employee) => {
    const record = attendanceByUser.get(String(employee._id));
    const userBreaks = breaksByUser.get(String(employee._id)) || [];
    const activeBreak = userBreaks.find((item) => item.status === 'Ongoing') || null;
    const grossMilliseconds = record?.loginTime ? Math.max(0, (record.logoutTime ? new Date(record.logoutTime) : now) - new Date(record.loginTime)) : 0;
    const breakMilliseconds = userBreaks.reduce((total, item) => total + Math.max(0, (item.endTime ? new Date(item.endTime) : now) - new Date(item.startTime)), 0);
    const workingMilliseconds = Math.max(0, grossMilliseconds - breakMilliseconds);
    const workState = activeBreak ? 'On Break' : record?.loginTime && !record.logoutTime ? 'Working' : record?.logoutTime ? 'Punched Out' : 'Not Punched In';
    return { employee, attendance: record || null, activeBreak, breakCount: userBreaks.length, breakMilliseconds, workingMilliseconds, grossMilliseconds, workState };
  });
  res.json({ generatedAt: now, rows });
});

const punchInOut = asyncHandler(async (req, res) => {
  await autoResolveMissingPunches(req);
  const action = req.body.action || 'auto';
  const lateReason = req.body.lateReason ? String(req.body.lateReason).trim() : '';
  const earlyCheckoutReason = req.body.earlyCheckoutReason ? String(req.body.earlyCheckoutReason).trim() : '';
  validators.enumValue(action, ['in', 'out', 'auto'], 'action');
  const shiftDetails = await resolveShiftDetails(req.user);
  const logicalDate = shiftDetails.logicalDate;
  let record = await Attendance.findOne({ user: req.user._id, date: logicalDate });

  const resolvedAction = action === 'auto' ? (!record?.loginTime ? 'in' : (!record.logoutTime ? 'out' : 'out')) : action;

  let isLateCheckIn = false;
  let lateMinutes = 0;
  let isLatePenalty = false;
  let penaltyDeductionHours = 0;
  let lateCountInMonth = 0;

  if (resolvedAction === 'in') {
    if (record?.logoutTime) {
      throw new AppError('Shift has already ended for today. You cannot punch in again for this shift.', 400, 'SHIFT_ALREADY_COMPLETED');
    }
    if (record?.loginTime) {
      record = await record.populate('user', 'name email employeeId role');
      return res.json({ message: 'Already punched in for this shift', record });
    }

    const now = new Date();
    let status = 'Present';

    if (shiftDetails.shiftStart && !shiftDetails.isFlexible) {
      // Late if login is after assigned shift start + configured grace period (defaults to 15 mins)
      const graceMinutes = Number(shiftDetails.shift?.gracePeriod ?? 15);
      const lateThreshold = new Date(shiftDetails.shiftStart.getTime() + graceMinutes * 60 * 1000);
      if (now > lateThreshold) {
        status = 'Late';
        isLateCheckIn = true;
        lateMinutes = Math.max(0, Math.round((now.getTime() - shiftDetails.shiftStart.getTime()) / 60000));
      }
    }

    if (isLateCheckIn) {
      if (!lateReason || lateReason.length < 5) {
        throw new AppError('A valid explanation is required for late check-in. Please submit your reason.', 400, 'LATE_REASON_REQUIRED');
      }

      const consecutivePreviousLates = await getConsecutiveLateStreak(req.user._id, logicalDate);
      lateCountInMonth = consecutivePreviousLates + 1;

      // Only Half Day rule: 3 consecutive late days against assigned shift time
      if (lateCountInMonth > 0 && lateCountInMonth % 3 === 0) {
        isLatePenalty = true;
        penaltyDeductionHours = 4.5;
        status = 'Half Day';
      }
    }

    const updatePayload = {
      loginTime: now,
      status,
      isLateCheckIn,
      lateMinutes,
      isLatePenalty,
      penaltyDeductionHours,
      lateCountInMonth,
    };
    if (isLateCheckIn && lateReason) {
      updatePayload.lateReason = lateReason;
      updatePayload.lateReasonSubmittedAt = now;
    }

    try {
      record = await Attendance.findOneAndUpdate(
        { user: req.user._id, date: logicalDate },
        { $set: updatePayload },
        { returnDocument: 'after', upsert: true, runValidators: true },
      );
    } catch (error) {
      if (error.code === 11000) {
        record = await Attendance.findOneAndUpdate(
          { user: req.user._id, date: logicalDate },
          { $set: updatePayload },
          { returnDocument: 'after', runValidators: true },
        );
      } else {
        throw error;
      }
    }
    await writeAuditLog(req, 'attendance.punch_in', 'Attendance', record._id, {
      isLateCheckIn,
      isLatePenalty,
      lateMinutes,
      penaltyDeductionHours,
      lateCountInMonth,
      lateReason: record.lateReason || undefined,
      status: record.status,
    });
  } else {
    if (!record?.loginTime) throw new AppError('You must punch in before punching out', 409, 'NOT_PUNCHED_IN');
    if (record.logoutTime) return res.json({ message: 'Already punched out for this shift', record });
    const ongoingBreak = await BreakLog.findOne({ user: req.user._id, status: 'Ongoing' });
    if (ongoingBreak) {
      throw new AppError('You cannot check out while on a break. Please end your break (break out) first.', 400, 'ACTIVE_BREAK_EXISTS');
    }
    record.logoutTime = new Date();

    const { start, end } = logicalShiftWindow(record.logoutTime);
    const userBreaks = await BreakLog.find({
      user: req.user._id,
      startTime: { $gte: start, $lte: end },
    }).lean();
    const breakMs = userBreaks.reduce((total, item) => total + Math.max(0, (item.endTime ? new Date(item.endTime).getTime() : record.logoutTime.getTime()) - new Date(item.startTime).getTime()), 0);
    const grossMs = Math.max(0, record.logoutTime.getTime() - record.loginTime.getTime());
    const netWorkingMs = Math.max(0, grossMs - breakMs);
    const grossHours = netWorkingMs / 3600000;
    record.grossHours = grossHours;
    const penalty = record.isLatePenalty ? (record.penaltyDeductionHours || 4.5) : 0;
    record.totalHours = Math.max(0, grossHours - penalty);
    record.isEarlyCheckout = !record.isManualOverride && grossHours < EARLY_CHECKOUT_MIN_HOURS;

    if (record.isEarlyCheckout) {
      if (!earlyCheckoutReason || earlyCheckoutReason.length < 5) {
        throw new AppError(
          'A valid explanation is required for early check-out (under 7.5 working hours). Please submit your reason.',
          400,
          'EARLY_CHECKOUT_REASON_REQUIRED'
        );
      }
      record.earlyCheckoutReason = earlyCheckoutReason;
      record.earlyCheckoutReasonSubmittedAt = record.logoutTime;
    }

    if (record.isLatePenalty) {
      record.status = 'Half Day';
    } else if (record.isLateCheckIn) {
      record.status = 'Late';
    } else {
      record.status = 'Present';
    }
    await record.save();
    await writeAuditLog(req, 'attendance.punch_out', 'Attendance', record._id, {
      totalHours: record.totalHours,
      grossHours: record.grossHours,
      isEarlyCheckout: record.isEarlyCheckout,
      earlyCheckoutReason: record.earlyCheckoutReason || undefined,
      isLatePenalty: record.isLatePenalty,
      status: record.status,
    });
  }

  record = await record.populate('user', 'name email employeeId role');
  const recordObj = record.toObject();
  const populated = await populateActiveHours([recordObj]);

  let notificationTitle = resolvedAction === 'in' ? 'Attendance: Punched In' : 'Attendance: Punched Out';
  let notificationMessage = `${req.user.name}, your ${resolvedAction === 'in' ? 'arrival' : 'departure'} was recorded successfully.`;
  let notificationType = 'success';

  if (resolvedAction === 'in') {
    if (record.isLatePenalty) {
      notificationTitle = 'Attendance: Half Day Deduction Applied';
      notificationMessage = `${req.user.name}, this is your ${record.lateCountInMonth || 3}rd consecutive late check-in. 3 consecutive late days results in a Half Day (4.5 hours deducted).`;
      notificationType = 'danger';
    } else if (record.isLateCheckIn) {
      notificationTitle = 'Attendance: Late Check-In Recorded';
      notificationMessage = `${req.user.name}, your check-in was recorded as Late (${record.lateMinutes || 0} mins late after grace period). Consecutive late day #${record.lateCountInMonth || 1} — 3 consecutive late days results in a Half Day.`;
      notificationType = 'warning';
    }
  }

  await dispatchNotifications({
    recipients: req.user._id,
    title: notificationTitle,
    message: notificationMessage,
    type: notificationType,
    link: '/attendance',
    createdBy: req.user._id,
    metadata: {
      attendanceId: record._id,
      action: resolvedAction,
      isLateCheckIn: record.isLateCheckIn,
      isLatePenalty: record.isLatePenalty,
      lateMinutes: record.lateMinutes,
      penaltyDeductionHours: record.penaltyDeductionHours,
      lateCountInMonth: record.lateCountInMonth,
      lateReason: record.lateReason || undefined,
      isEarlyCheckout: Boolean(record.isEarlyCheckout),
      earlyCheckoutReason: record.earlyCheckoutReason || undefined,
    },
  });

  if (resolvedAction === 'in' && record.isLateCheckIn && record.lateReason) {
    await dispatchNotifications({
      roles: ['admin', 'super admin', 'hr'],
      title: `Late Check-In: ${req.user.name}`,
      message: `${req.user.name} checked in ${record.lateMinutes || 0}m late. Reason: "${record.lateReason}".`,
      type: 'warning',
      link: '/attendance',
      createdBy: req.user._id,
      metadata: {
        attendanceId: record._id,
        userId: req.user._id,
        userName: req.user.name,
        lateMinutes: record.lateMinutes,
        lateReason: record.lateReason,
      },
    });
  }

  if (resolvedAction === 'out' && record.isEarlyCheckout && record.earlyCheckoutReason) {
    await dispatchNotifications({
      roles: ['admin', 'super admin', 'hr'],
      title: `Early Check-Out: ${req.user.name}`,
      message: `${req.user.name} checked out early (${Number(record.grossHours || 0).toFixed(2)}h worked). Reason: "${record.earlyCheckoutReason}".`,
      type: 'warning',
      link: '/attendance',
      createdBy: req.user._id,
      metadata: {
        attendanceId: record._id,
        userId: req.user._id,
        userName: req.user.name,
        grossHours: record.grossHours,
        earlyCheckoutReason: record.earlyCheckoutReason,
      },
    });
  }

  return res.json({
    message: resolvedAction === 'in'
      ? (record.isLatePenalty ? 'Punched in (3rd Consecutive Late: Half Day applied)' : record.isLateCheckIn ? 'Punched in (Late Check-in)' : 'Punch in recorded')
      : (record.isEarlyCheckout ? 'Early check out recorded (under 7.5 hours)' : 'Punch out recorded'),
    record: populated[0]
  });
});

const getShiftStatus = asyncHandler(async (req, res) => {
  const shiftDetails = await resolveShiftDetails(req.user);
  let record = await Attendance.findOne({ user: req.user._id, date: shiftDetails.logicalDate });

  const now = new Date();
  const loginTime = record?.loginTime || null;
  const logoutTime = record?.logoutTime || null;
  const isPunchedIn = Boolean(loginTime && !logoutTime);
  const isShiftCompleted = Boolean(loginTime && logoutTime);

  let scheduledEndTime = shiftDetails.shiftEnd;
  if (!scheduledEndTime && loginTime) {
    scheduledEndTime = new Date(loginTime.getTime() + 9 * 60 * 60 * 1000);
  } else if (!scheduledEndTime) {
    const istLogical = getISTComponents(shiftDetails.logicalDate);
    scheduledEndTime = createFromIST(istLogical.year, istLogical.month, istLogical.date, 18, 0, 0, 0);
  }

  const effectiveEnd = record?.extendedUntil || scheduledEndTime;
  const promptTime = new Date(effectiveEnd.getTime() + 15 * 60 * 1000); // 15 min after shift end
  const autoCheckoutTime = new Date(promptTime.getTime() + 10 * 60 * 1000); // 10 min after prompt (25 min total)

  if (isPunchedIn && now >= autoCheckoutTime) {
    record.logoutTime = now;
    record.autoPunchedOut = true;
    const diffHours = Math.max(0, (record.logoutTime.getTime() - record.loginTime.getTime()) / 3600000);
    record.grossHours = diffHours;
    record.totalHours = diffHours;
    record.isEarlyCheckout = !record.isManualOverride && diffHours < EARLY_CHECKOUT_MIN_HOURS;
    await record.save();

    await writeAuditLog(req, 'attendance.auto_punch_out', 'Attendance', record._id, {
      reason: 'overtime_unanswered_timeout',
      totalHours: record.totalHours,
      isEarlyCheckout: record.isEarlyCheckout,
      status: record.status,
    });

    await dispatchNotifications({
      recipients: req.user._id,
      title: 'Attendance: Automatically Checked Out',
      message: 'Your shift was automatically ended because no response was received within 10 minutes of shift end.',
      type: 'warning',
      link: '/attendance',
      createdBy: req.user._id,
    });

    return res.json({
      hasRecord: true,
      isPunchedIn: false,
      isShiftCompleted: true,
      isEarlyCheckout: isRecordEarlyCheckout(record),
      totalHours: diffHours,
      status: record.status,
      loginTime: record.loginTime,
      logoutTime: record.logoutTime,
      scheduledStartTime: shiftDetails.shiftStart,
      scheduledEndTime: effectiveEnd,
      baseShiftEndTime: scheduledEndTime,
      extendedUntil: record.extendedUntil || null,
      overtimeExtensions: record.overtimeExtensions || 0,
      autoPunchedOut: true,
      promptTime,
      autoCheckoutTime,
      shouldPrompt: false,
      secondsRemaining: 0,
      shiftName: shiftDetails.shift?.shiftName || 'Standard Shift',
      isNightShift: shiftDetails.isNight,
    });
  }

  const shouldPrompt = Boolean(isPunchedIn && now >= promptTime && now < autoCheckoutTime);
  const secondsRemaining = shouldPrompt ? Math.max(0, Math.floor((autoCheckoutTime.getTime() - now.getTime()) / 1000)) : 0;
  const totalHours = record ? (record.totalHours || (logoutTime && loginTime ? Math.max(0, (new Date(logoutTime).getTime() - new Date(loginTime).getTime()) / 3600000) : 0)) : 0;
  const isEarlyCheckout = Boolean(isShiftCompleted && isRecordEarlyCheckout(record));

  const graceMinutes = Number(shiftDetails.shift?.gracePeriod ?? 15);
  let isLatePending = false;
  let pendingLateMinutes = 0;
  let projectedLateCount = 0;

  if (!loginTime && !isShiftCompleted && shiftDetails.shiftStart && !shiftDetails.isFlexible) {
    const lateThreshold = new Date(shiftDetails.shiftStart.getTime() + graceMinutes * 60 * 1000);
    if (now > lateThreshold) {
      isLatePending = true;
      pendingLateMinutes = Math.max(0, Math.round((now.getTime() - shiftDetails.shiftStart.getTime()) / 60000));
      const consecutivePreviousLates = await getConsecutiveLateStreak(req.user._id, shiftDetails.logicalDate);
      projectedLateCount = consecutivePreviousLates + 1;
    }
  }

  return res.json({
    hasRecord: Boolean(record),
    isPunchedIn,
    isShiftCompleted,
    isEarlyCheckout,
    earlyCheckoutReason: record?.earlyCheckoutReason || null,
    earlyCheckoutMinHours: EARLY_CHECKOUT_MIN_HOURS,
    totalHours,
    grossHours: record?.grossHours || totalHours,
    status: record?.status || null,
    isLateCheckIn: Boolean(record?.isLateCheckIn),
    lateReason: record?.lateReason || null,
    isLatePenalty: Boolean(record?.isLatePenalty),
    penaltyDeductionHours: record?.penaltyDeductionHours || 0,
    lateCountInMonth: record?.lateCountInMonth || 0,
    loginTime,
    logoutTime,
    scheduledStartTime: shiftDetails.shiftStart,
    scheduledEndTime: effectiveEnd,
    baseShiftEndTime: scheduledEndTime,
    extendedUntil: record?.extendedUntil || null,
    overtimeExtensions: record?.overtimeExtensions || 0,
    autoPunchedOut: Boolean(record?.autoPunchedOut),
    promptTime,
    autoCheckoutTime,
    shouldPrompt,
    secondsRemaining,
    shiftName: shiftDetails.shift?.shiftName || 'Flexible Shift',
    isFlexibleShift: Boolean(shiftDetails.isFlexible),
    isNightShift: shiftDetails.isNight,
    graceMinutes,
    isLatePending,
    pendingLateMinutes,
    projectedLateCount,
  });
});

const extendShift = asyncHandler(async (req, res) => {
  const shiftDetails = await resolveShiftDetails(req.user);
  const record = await Attendance.findOne({ user: req.user._id, date: shiftDetails.logicalDate });
  if (!record || !record.loginTime || record.logoutTime) {
    throw new AppError('No active shift to extend', 400, 'NO_ACTIVE_SHIFT');
  }

  const base = record.extendedUntil || shiftDetails.shiftEnd || new Date(record.loginTime.getTime() + 9 * 60 * 60 * 1000);
  record.extendedUntil = new Date(base.getTime() + 60 * 60 * 1000);
  record.overtimeExtensions = (record.overtimeExtensions || 0) + 1;
  await record.save();

  await writeAuditLog(req, 'attendance.extend_shift', 'Attendance', record._id, {
    extendedUntil: record.extendedUntil,
    extensionsCount: record.overtimeExtensions,
  });

  await dispatchNotifications({
    recipients: req.user._id,
    title: 'Shift Extended',
    message: `Your shift has been extended by 1 hour (until ${new Date(record.extendedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).`,
    type: 'info',
    link: '/attendance',
    createdBy: req.user._id,
  });

  return res.json({
    message: 'Shift extended by 1 hour',
    extendedUntil: record.extendedUntil,
    overtimeExtensions: record.overtimeExtensions,
  });
});

const updateAttendanceRecord = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'attendance id');
  let record = await Attendance.findById(req.params.id);

  if (!record) {
    // Fallback: check if :id is a User ID
    const targetUserDoc = await User.findById(req.params.id);
    if (targetUserDoc) {
      if (!isTargetUserInDepartmentScope(req.user, targetUserDoc)) {
        throw new AppError('You can only update attendance for employees in your department', 403, 'FORBIDDEN');
      }
      const targetDate = req.body.date ? startOfLogicalShiftDay(req.body.date) : startOfLogicalShiftDay(new Date());
      record = await Attendance.findOne({ user: targetUserDoc._id, date: targetDate });
      if (!record) {
        record = new Attendance({
          user: targetUserDoc._id,
          date: targetDate,
        });
      }
    } else {
      // Check if :id is a Trainee Candidate
      const candidate = await RecruitmentManagement.findById(req.params.id);
      if (candidate) {
        if (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && !isSameDepartment(candidate.department, req.user.department))) {
          throw new AppError('You can only update attendance for trainees within your access scope', 403, 'FORBIDDEN');
        }
        let traineeUser = candidate.convertedUserId ? await User.findById(candidate.convertedUserId) : null;
        if (!traineeUser && candidate.email) {
          traineeUser = await User.findOne({ email: candidate.email.trim().toLowerCase(), deletedAt: null });
        }
        if (!traineeUser) {
          traineeUser = await convertCandidateToProbationEmployee(candidate, req.user);
        }
        if (traineeUser) {
          const targetDate = req.body.date ? startOfLogicalShiftDay(req.body.date) : startOfLogicalShiftDay(new Date());
          record = await Attendance.findOne({ user: traineeUser._id, date: targetDate });
          if (!record) {
            record = new Attendance({
              user: traineeUser._id,
              date: targetDate,
            });
          }
        }
      }
    }
  }

  if (isRestrictedScopeUser(req.user) && record?.user) {
    const recordUser = await User.findById(record.user).select('department role');
    if (!isTargetUserInDepartmentScope(req.user, recordUser)) {
      throw new AppError('You can only update attendance for employees within your access scope', 403, 'FORBIDDEN');
    }
  }

  if (!record) throw new AppError('Attendance record not found', 404, 'ATTENDANCE_NOT_FOUND');

  const previousStatus = record.status || 'None';

  if (req.body.status !== undefined) {
    record.status = validators.enumValue(req.body.status, ['Present', 'Absent', 'Late', 'Half Day'], 'status');
    record.isManualOverride = true;
  }
  if (req.body.isLateCheckIn !== undefined) record.isLateCheckIn = Boolean(req.body.isLateCheckIn);
  if (req.body.isLatePenalty !== undefined) record.isLatePenalty = Boolean(req.body.isLatePenalty);
  if (req.body.penaltyDeductionHours !== undefined) record.penaltyDeductionHours = Number(req.body.penaltyDeductionHours);
  if (req.body.reason !== undefined) record.manualOverrideReason = String(req.body.reason).trim();
  record.updatedBy = req.user._id;

  if (req.body.loginTime !== undefined) {
    const loginTime = req.body.loginTime ? new Date(req.body.loginTime) : null;
    validators.ensure(!loginTime || !Number.isNaN(loginTime.getTime()), 'Valid loginTime is required', 'loginTime');
    record.loginTime = loginTime;
  }
  if (req.body.logoutTime !== undefined) {
    const logoutTime = req.body.logoutTime ? new Date(req.body.logoutTime) : null;
    validators.ensure(!logoutTime || !Number.isNaN(logoutTime.getTime()), 'Valid logoutTime is required', 'logoutTime');
    record.logoutTime = logoutTime;
  }

  // Recalculate hours if check-in / check-out are set or default sensible hours for status
  if (record.loginTime && record.logoutTime) {
    const diffHours = Math.max(0, (record.logoutTime.getTime() - record.loginTime.getTime()) / 3600000);
    record.grossHours = Math.round(diffHours * 100) / 100;
    record.totalHours = Math.max(0, Math.round((diffHours - 0.5) * 100) / 100);
  } else if (record.status === 'Present' && (!record.totalHours || record.totalHours === 0)) {
    record.grossHours = 9;
    record.totalHours = 8.5;
  } else if (record.status === 'Late' && (!record.totalHours || record.totalHours === 0)) {
    record.grossHours = 7.75;
    record.totalHours = 7.5;
    record.isLateCheckIn = true;
  }

  if (record.status === 'Absent' && !req.body.loginTime && !req.body.logoutTime) {
    record.loginTime = null;
    record.logoutTime = null;
    record.totalHours = 0;
    record.grossHours = 0;
  }
  if (record.loginTime && record.logoutTime && record.logoutTime < record.loginTime) {
    throw new AppError('Logout time must be after login time', 400, 'INVALID_TIME_RANGE');
  }
  await record.save();

  const targetUser = await User.findById(record.user).select('name employeeId email department').lean();
  const dateStr = record.date ? new Date(record.date).toISOString().slice(0, 10) : '';
  const reasonText = record.manualOverrideReason || (req.body.reason ? String(req.body.reason).trim() : 'Manual update by admin');
  const changeSummary = `${req.user.name || 'Admin'} updated attendance for ${targetUser?.name || 'Staff'} (${targetUser?.employeeId || '—'}) on ${dateStr}: Status changed from "${previousStatus}" to "${record.status}"${req.body.reason ? ` — Note: ${reasonText}` : ''}`;

  await writeAuditLog(
    req,
    'attendance.manual_update',
    'Attendance',
    record._id,
    {
      targetUserId: record.user,
      targetUserName: targetUser?.name || 'Staff',
      targetUserEmail: targetUser?.email || '',
      targetUserEmployeeId: targetUser?.employeeId || '',
      date: dateStr,
      previousStatus,
      newStatus: record.status,
      loginTime: record.loginTime,
      logoutTime: record.logoutTime,
      totalHours: record.totalHours,
      reason: reasonText,
      summary: changeSummary,
    },
    {
      actorName: req.user.name,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      targetUserName: targetUser?.name || 'Staff',
      targetUserEmployeeId: targetUser?.employeeId || '',
      summary: changeSummary,
    }
  );

  const recordObj = record.toObject();
  const populated = await populateActiveHours([recordObj]);
  res.json({
    ...populated[0],
    summary: changeSummary,
  });
});

const manualUpdateAttendance = asyncHandler(async (req, res) => {
  const { userId, employeeId, date, status, loginTime, logoutTime, reason } = req.body;
  const userIdentifier = userId || employeeId;
  validators.ensure(userIdentifier, 'Employee userId or employeeId is required', 'userId');
  validators.ensure(date, 'Date is required', 'date');

  let targetUser = null;
  if (mongoose.isValidObjectId(userIdentifier)) {
    targetUser = await User.findById(userIdentifier);
  }
  if (!targetUser) {
    targetUser = await User.findOne({ employeeId: userIdentifier, deletedAt: null });
  }
  if (!targetUser) {
    targetUser = await User.findOne({
      $or: [
        { employeeId: new RegExp(`^${userIdentifier}$`, 'i') },
        { email: String(userIdentifier).toLowerCase() },
      ],
      deletedAt: null,
    });
  }

  // Trainee candidates from RecruitmentManagement
  if (!targetUser && mongoose.isValidObjectId(userIdentifier)) {
    const candidate = await RecruitmentManagement.findById(userIdentifier);
    if (candidate) {
      if (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && !isSameDepartment(candidate.department, req.user.department))) {
        throw new AppError('You can only update attendance for trainees within your access scope', 403, 'FORBIDDEN');
      }
      if (candidate.convertedUserId) {
        targetUser = await User.findById(candidate.convertedUserId);
      }
      if (!targetUser && candidate.email) {
        targetUser = await User.findOne({ email: candidate.email.trim().toLowerCase(), deletedAt: null });
      }
      if (!targetUser && candidate.phoneNumber) {
        targetUser = await User.findOne({ phone: candidate.phoneNumber.trim(), deletedAt: null });
      }
      if (!targetUser) {
        targetUser = await convertCandidateToProbationEmployee(candidate, req.user);
      }
    }
  }

  if (!targetUser) throw new AppError('Employee not found', 404, 'USER_NOT_FOUND');

  if (!isTargetUserInDepartmentScope(req.user, targetUser)) {
    throw new AppError('You can only update attendance for employees in your department', 403, 'FORBIDDEN');
  }

  const logicalDate = startOfLogicalShiftDay(date);
  validators.ensure(logicalDate && !Number.isNaN(logicalDate.getTime()), 'Valid date is required', 'date');

  let normalizedStatus = String(status || 'Present').trim();
  const sLower = normalizedStatus.toLowerCase();
  if (sLower === 'present' || sLower === 'p') normalizedStatus = 'Present';
  else if (sLower === 'absent' || sLower === 'a') normalizedStatus = 'Absent';
  else if (sLower === 'late' || sLower === 'l') normalizedStatus = 'Late';
  else if (sLower.includes('half') || sLower === 'hd') normalizedStatus = 'Half Day';
  else if (['off', 'weekend off', 'wo', 'scheduled'].includes(sLower)) normalizedStatus = 'Present';
  else normalizedStatus = 'Present';

  const validStatus = validators.enumValue(normalizedStatus, ['Present', 'Absent', 'Late', 'Half Day'], 'status');

  let record = await Attendance.findOne({ user: targetUser._id, date: logicalDate });
  const isNew = !record;
  const previousStatus = record ? record.status : 'None (No Record)';

  if (!record) {
    record = new Attendance({
      user: targetUser._id,
      date: logicalDate,
    });
  }

  record.status = validStatus;
  record.isManualOverride = true;
  record.manualOverrideReason = reason ? String(reason).trim() : 'Manual attendance update by admin';
  record.updatedBy = req.user._id;

  const validDateOrNull = (val) => {
    if (!val) return null;
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  };

  if (loginTime !== undefined) {
    record.loginTime = validDateOrNull(loginTime);
  }
  if (logoutTime !== undefined) {
    record.logoutTime = validDateOrNull(logoutTime);
  }

  // Populate sensible defaults for check-in / check-out times and hours if none supplied
  const istComponents = getISTComponents(logicalDate);
  if (validStatus === 'Present') {
    if (!record.loginTime && istComponents) {
      record.loginTime = createFromIST(istComponents.year, istComponents.month, istComponents.date, 9, 30, 0, 0);
    }
    if (!record.logoutTime && istComponents) {
      record.logoutTime = createFromIST(istComponents.year, istComponents.month, istComponents.date, 18, 30, 0, 0);
    }
    record.grossHours = 9;
    record.totalHours = 8.5;
  } else if (validStatus === 'Late') {
    if (!record.loginTime && istComponents) {
      record.loginTime = createFromIST(istComponents.year, istComponents.month, istComponents.date, 10, 45, 0, 0);
    }
    if (!record.logoutTime && istComponents) {
      record.logoutTime = createFromIST(istComponents.year, istComponents.month, istComponents.date, 18, 30, 0, 0);
    }
    record.grossHours = 7.75;
    record.totalHours = 7.5;
    record.isLateCheckIn = true;
  } else if (validStatus === 'Absent') {
    record.loginTime = null;
    record.logoutTime = null;
    record.totalHours = 0;
    record.grossHours = 0;
  }

  if (record.loginTime && record.logoutTime && record.logoutTime < record.loginTime) {
    throw new AppError('Logout time must be after login time', 400, 'INVALID_TIME_RANGE');
  }

  await record.save();

  const dateStr = logicalDate.toISOString().slice(0, 10);
  const reasonText = record.manualOverrideReason;
  const changeSummary = `${req.user.name || 'Admin'} updated attendance for ${targetUser.name} (${targetUser.employeeId || 'Staff'}) on ${dateStr}: Status set from "${previousStatus}" to "${record.status}"${reason ? ` — Note: ${reasonText}` : ''}`;

  await writeAuditLog(
    req,
    'attendance.manual_update',
    'Attendance',
    record._id,
    {
      targetUserId: targetUser._id,
      targetUserName: targetUser.name,
      targetUserEmail: targetUser.email,
      targetUserEmployeeId: targetUser.employeeId,
      date: dateStr,
      previousStatus,
      newStatus: record.status,
      loginTime: record.loginTime,
      logoutTime: record.logoutTime,
      totalHours: record.totalHours,
      reason: reasonText,
      summary: changeSummary,
    },
    {
      actorName: req.user.name,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      targetUserName: targetUser.name,
      targetUserEmployeeId: targetUser.employeeId,
      summary: changeSummary,
      actionType: isNew ? 'CREATE_OVERRIDE' : 'UPDATE_OVERRIDE',
    }
  );

  const populated = await populateActiveHours([record.toObject()]);
  res.json({
    ...populated[0],
    summary: changeSummary,
  });
});

const getUserAttendance = asyncHandler(async (req, res) => {
  let targetUserId = req.params.userId;
  let targetUserDoc = null;
  if (!mongoose.isValidObjectId(targetUserId)) {
    targetUserDoc = await User.findOne({ employeeId: targetUserId, deletedAt: null }).select('_id department role');
    if (targetUserDoc) {
      targetUserId = targetUserDoc._id;
    } else {
      return res.json([]);
    }
  } else if (isRestrictedScopeUser(req.user)) {
    targetUserDoc = await User.findById(targetUserId).select('department role');
  }

  if (isRestrictedScopeUser(req.user)) {
    if (!isTargetUserInDepartmentScope(req.user, targetUserDoc)) {
      return res.json([]);
    }
  }

  const records = await Attendance.find({ user: targetUserId }).sort({ date: -1 }).lean();
  const populatedRecords = await populateActiveHours(records);
  res.json(populatedRecords);
});

module.exports = {
  getAllAttendance,
  getLiveAttendance,
  punchInOut,
  getUserAttendance,
  getMyAttendance,
  updateAttendanceRecord,
  manualUpdateAttendance,
  autoResolveMissingPunches,
  getShiftStatus,
  extendShift,
  resolveShiftDetails,
};
