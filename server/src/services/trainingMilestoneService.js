const crypto = require('crypto');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const Agreement = require('../models/Agreement');
const AssessmentCandidate = require('../models/AssessmentCandidate');
const User = require('../models/User');
const Role = require('../models/Role');
const Task = require('../models/Task');
const { notifyActiveRoles, dispatchNotifications } = require('./notificationService');
const { SELF_SERVICE_ROUTES, sanitizeRoutes, permissionsForRoutes } = require('../utils/routePermissions');
const { departmentMatch } = require('../utils/departmentScope');
const logger = require('../utils/logger');

const TRAINING_CREDITED_DAYS = 8;

const TRAINING_STATUS_SET = new Set([
  'in training',
  'training candidates',
  'training',
  'all trainees',
  'ongoing',
]);

const DROPPED_STATUS_SET = new Set([
  'rejected',
  'ineligible',
  'left',
  'discontinued',
]);

const PROBATION_OR_JOINED_SET = new Set([
  'probation',
  'moved to probation',
  'completed',
  'joined',
]);

const isTrainingStageOrStatus = ({ stage, status, trainingStatus } = {}) => {
  const stageLower = String(stage || '').trim().toLowerCase();
  const statusLower = String(status || '').trim().toLowerCase();
  const trainingLower = String(trainingStatus || '').trim().toLowerCase();
  return (
    stageLower.includes('training') ||
    TRAINING_STATUS_SET.has(statusLower) ||
    TRAINING_STATUS_SET.has(trainingLower)
  );
};

const isDroppedOrTerminalStatus = ({ status, trainingStatus } = {}) => {
  const statusLower = String(status || '').trim().toLowerCase();
  const trainingLower = String(trainingStatus || '').trim().toLowerCase();
  return DROPPED_STATUS_SET.has(statusLower) || DROPPED_STATUS_SET.has(trainingLower);
};

const isProbationOrJoinedStatus = ({ stage, status, trainingStatus } = {}) => {
  const stageLower = String(stage || '').trim().toLowerCase();
  const statusLower = String(status || '').trim().toLowerCase();
  const trainingLower = String(trainingStatus || '').trim().toLowerCase();
  return (
    stageLower === 'joined candidates' ||
    PROBATION_OR_JOINED_SET.has(statusLower) ||
    PROBATION_OR_JOINED_SET.has(trainingLower)
  );
};

/**
 * Returns a human-readable block reason if a candidate cannot enter 8-day training yet,
 * or null when either a candidate Agreement is signed or Pre-Joining was completed
 * (when no agreements have been issued yet).
 */
const getTrainingEligibilityBlockReason = async (candidate) => {
  if (!candidate?._id) {
    return 'Candidate record not found.';
  }
  const agreements = await Agreement.find({ candidate: candidate._id })
    .select('status candidateHasSigned')
    .lean();
  const hasSignedAgreement = agreements.some(
    (ag) => ag.status === 'signed' || ag.candidateHasSigned === true
  );
  if (hasSignedAgreement) return null;
  if (agreements.length > 0) {
    return 'Cannot move candidate to Training yet: the issued employment agreement has not been signed by the candidate.';
  }
  if (candidate.preJoiningStatus === 'completed') return null;
  if (candidate.preJoiningStatus === 'mail_sent') {
    return 'Cannot move candidate to Training yet: pre-joining mail was sent, but the candidate has not submitted the pre-joining form or signed the agreement.';
  }
  return 'Cannot move candidate to Training yet: the candidate has not submitted the pre-joining form or signed the pre-joining agreement.';
};

/**
 * Verifies whether a candidate has signed their pre-joining agreement.
 */
const hasCandidateSignedPreJoiningAgreement = async (candidate) =>
  (await getTrainingEligibilityBlockReason(candidate)) === null;

const findLinkedAssessmentCandidate = async (candidate) => {
  if (!candidate) return null;
  const orQueries = [];
  if (candidate._id) orQueries.push({ interviewId: candidate._id });
  const code = String(candidate.candidateCode || candidate.candidateReference || '').trim().toUpperCase();
  if (code) orQueries.push({ candidateCode: code });
  const email = String(candidate.email || '').trim().toLowerCase();
  if (email) orQueries.push({ email });
  if (!orQueries.length) return null;
  return AssessmentCandidate.findOne({ $or: orQueries }).sort({ updatedAt: -1 }).lean();
};

const findExistingUserForCandidate = async (candidate) => {
  let user = null;
  if (candidate.convertedUserId) {
    user = await User.findById(candidate.convertedUserId);
  }
  if (!user && candidate.email) {
    user = await User.findOne({ email: candidate.email.trim().toLowerCase(), deletedAt: null });
  }
  if (!user && candidate.phoneNumber) {
    user = await User.findOne({ phone: candidate.phoneNumber.trim(), deletedAt: null });
  }
  return user;
};

const buildCandidateUserPayload = async (candidate, { preferredUsername = '', password = 'Welcome@123' } = {}) => {
  const fullName = String(candidate.candidateName || 'Candidate').trim();
  const nameParts = fullName.split(/\s+/);
  const firstName = nameParts[0] || 'Employee';
  const lastName = nameParts.slice(1).join(' ') || '';

  const sanitizedPreferred = String(preferredUsername || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
  const baseUsername = sanitizedPreferred || fullName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15) || 'emp';
  let username = baseUsername;
  let counter = 1;
  while (await User.exists({ username })) {
    username = `${baseUsername}${counter++}`;
  }

  let email = candidate.email ? candidate.email.trim().toLowerCase() : '';
  if (!email || (await User.exists({ email }))) {
    email = `${username}@erp.local`;
  }

  const defaultRole = 'user';
  const roleDoc = await Role.findOne({ name: defaultRole, isActive: true });
  const rawRoutes = roleDoc?.allowedRoutes?.length ? roleDoc.allowedRoutes : SELF_SERVICE_ROUTES;
  const allowedRoutes = sanitizeRoutes(rawRoutes);
  const permissions = roleDoc?.permissions?.length
    ? roleDoc.permissions
    : permissionsForRoutes(allowedRoutes);

  return {
    name: fullName,
    firstName,
    lastName,
    username,
    email,
    password,
    role: defaultRole,
    phone: candidate.phoneNumber || '',
    department: candidate.department || candidate.branch || 'Operations',
    allowedRoutes,
    permissions: [...new Set(permissions)],
    isActive: true,
  };
};

/**
 * Ensures a Trainee User account exists for a candidate during the 8-day training period.
 * Uses employmentType: 'Intern' and probationStatus: 'None' so attendance and dashboards
 * treat them as an active Trainee without prematurely starting 3-month probation.
 */
const ensureTraineeUserForCandidate = async (candidate, assessmentCandidate = null) => {
  const trainingStart = candidate.trainingStartDate || candidate.candidateJoinedOn || new Date();
  let user = await findExistingUserForCandidate(candidate);

  if (user) {
    if (!user.probationCandidateId) {
      user.probationCandidateId = candidate._id;
    }
    if (!user.designation && candidate.candidatePost) {
      user.designation = candidate.candidatePost;
    }
    if (!user.department && (candidate.department || candidate.branch)) {
      user.department = candidate.department || candidate.branch;
    }
    await user.save({ validateBeforeSave: false });
    return user;
  }

  const linkedAssessment = assessmentCandidate || (await findLinkedAssessmentCandidate(candidate));
  const preferredUsername = linkedAssessment?.candidateCode || candidate.candidateCode || '';
  const randomPass = `${crypto.randomBytes(12).toString('base64url')}A1!`;
  const basePayload = await buildCandidateUserPayload(candidate, {
    preferredUsername,
    password: randomPass,
  });

  user = await User.create({
    ...basePayload,
    designation: candidate.candidatePost || 'Trainee',
    joiningDate: trainingStart,
    employmentType: 'Intern',
    probationStatus: 'None',
    probationTrainingDays: 0,
    probationCandidateId: candidate._id,
  });

  return user;
};

/**
 * Converts a candidate into an active Employee with employmentType: 'Probation'.
 * Sets probation period for 3 months with probationStartDate and counts the 8-day training period.
 */
const convertCandidateToProbationEmployee = async (candidate, performedByUser) => {
  const probationStart = candidate.probationStartDate || new Date();
  let user = await findExistingUserForCandidate(candidate);

  if (user) {
    user.employmentType = 'Probation';
    user.probationStartDate = probationStart;
    user.probationDurationMonths = 3;
    user.probationTrainingDays = TRAINING_CREDITED_DAYS;
    user.probationStatus = 'In Probation';
    user.probation3MonthNotified = false;
    user.probationCandidateId = candidate._id;
    if (!user.designation || user.designation === 'Trainee') {
      user.designation = candidate.candidatePost || 'Probation Trainee';
    }
    if (!user.department && (candidate.department || candidate.branch)) {
      user.department = candidate.department || candidate.branch;
    }
    await user.save({ validateBeforeSave: false });
    return user;
  }

  const basePayload = await buildCandidateUserPayload(candidate, { password: 'Welcome@123' });

  user = await User.create({
    ...basePayload,
    designation: candidate.candidatePost || 'Probation Trainee',
    joiningDate: probationStart,
    employmentType: 'Probation',
    probationStartDate: probationStart,
    probationDurationMonths: 3,
    probationTrainingDays: TRAINING_CREDITED_DAYS,
    probationStatus: 'In Probation',
    probation3MonthNotified: false,
    probationCandidateId: candidate._id,
  });

  return user;
};

const findMilestoneRecipients = async (department, reportingManagerId = null) => {
  const deptMatcher = department ? departmentMatch(department) : null;
  const deptScopedRoles = await Role.find({ dataScope: 'department', isActive: true }).distinct('name');
  const hrFilter = deptMatcher
    ? { role: 'hr', $or: [{ dataScope: { $ne: 'department' } }, { department: deptMatcher }] }
    : { role: 'hr' };

  const users = await User.find({
    deletedAt: null,
    isActive: true,
    $or: [
      hrFilter,
      { role: /human\s*resources?/i },
      { designation: /general\s*manager/i },
      { role: /general\s*manager/i },
      ...(deptMatcher
        ? [
            { role: 'manager', department: deptMatcher },
            { department: deptMatcher, dataScope: 'department' },
            ...(deptScopedRoles.length ? [{ department: deptMatcher, role: { $in: deptScopedRoles } }] : []),
          ]
        : []),
    ],
  }).select('_id role').lean();

  const ids = [...new Set([
    ...users.map((u) => String(u._id)),
    ...(reportingManagerId ? [String(reportingManagerId)] : []),
  ])];
  return ids;
};

const findHrDepartmentRecipients = async () => {
  const users = await User.find({
    deletedAt: null,
    isActive: true,
    $or: [
      { role: 'hr' },
      { role: /human\s*resources?/i },
      { department: /\b(hr|human\s*resources?)\b/i },
    ],
  }).select('_id').lean();

  return [...new Set(users.map((u) => String(u._id)))];
};

const createMilestoneTasks = async ({ assigneeIds, assignedById, title, description, dueDate }) => {
  const uniqueIds = [...new Set((assigneeIds || []).filter(Boolean).map(String))];
  if (!uniqueIds.length || !assignedById) return;
  await Promise.all(
    uniqueIds.map((assignee) =>
      Task.create({
        title: title.slice(0, 180),
        description: description.slice(0, 3000),
        assignee,
        assignedBy: assignedById,
        isManagementTask: true,
        status: 'pending',
        priority: 'high',
        dueDate: dueDate || new Date(),
      }).catch((err) => {
        logger.warn('Failed to create milestone task', { assignee, error: err.message });
      })
    )
  );
};

/**
 * Checks all active candidates in the training period.
 * If 8 days have elapsed from the start of training (or on the 8th day),
 * generates an actionable notification and task for HR, department head/manager, and Admin:
 * "The trainee has successfully completed 8 days of training. Would you like to start their probation period?"
 */
const checkTrainingDay8Milestones = async () => {
  try {
    const now = new Date();
    const trainees = await RecruitmentManagement.find({
      $or: [
        { stage: 'Training Candidates' },
        { status: { $in: ['Ongoing', 'ongoing', 'In Training', 'Training', 'All Trainees'] } },
        { trainingStatus: { $in: ['Ongoing', 'ongoing', 'In Training', 'Training'] } },
      ],
      trainingDay8Notified: { $ne: true },
      status: {
        $nin: [
          'Completed',
          'completed',
          'Moved to Probation',
          'moved to probation',
          'Probation',
          'probation',
          'Left',
          'left',
          'Ineligible',
          'ineligible',
          'Discontinued',
          'discontinued',
          'Rejected',
          'rejected',
        ],
      },
    });

    for (const candidate of trainees) {
      const startDate =
        candidate.trainingStartDate ||
        candidate.candidateJoinedOn ||
        candidate.joiningDateProvided ||
        candidate.entryDate ||
        candidate.createdAt;
      if (!startDate) continue;

      const diffMs = now.getTime() - new Date(startDate).getTime();
      const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
      const targetDays = Number(candidate.trainingDurationDays) || TRAINING_CREDITED_DAYS;
      const isExtended = targetDays > TRAINING_CREDITED_DAYS;

      // Check if candidate has reached or completed their training period (default 8 days, or extended days)
      if (diffDays >= targetDays) {
        const candidateName = candidate.candidateName || 'Trainee';
        const notificationTitle = `Training Milestone: ${candidateName} (${targetDays} Days Completed)`;
        const notificationMessage = isExtended
          ? `The trainee has completed ${targetDays} days of extended training. Would you like to start their probation period?`
          : 'The trainee has successfully completed 8 days of training. Would you like to start their probation period?';
        const link = `/interview/${candidate._id}?action=probation-decision`;
        const metadata = {
          category: 'training_probation_check',
          candidateId: candidate._id,
          candidateName,
          department: candidate.department || '',
          daysInTraining: diffDays,
          trainingDurationDays: targetDays,
          trainingStartDate: startDate,
          actionRequired: true,
        };

        await notifyActiveRoles(['admin', 'super admin'], {
          title: notificationTitle,
          message: `${candidateName}: ${notificationMessage}`,
          type: 'action',
          link,
          metadata,
        });

        const taskAssignees = await findMilestoneRecipients(candidate.department);
        if (taskAssignees.length) {
          await dispatchNotifications({
            recipients: taskAssignees,
            title: notificationTitle,
            message: `${candidateName}: ${notificationMessage}`,
            type: 'action',
            link,
            metadata,
          });
        }

        await createMilestoneTasks({
          assigneeIds: taskAssignees,
          assignedById: taskAssignees[0] || candidate.createdBy,
          title: `Review ${targetDays}-Day Training: ${candidateName}`,
          description: `${candidateName} — ${notificationMessage} Review at: ${link}`,
          dueDate: now,
        });

        candidate.trainingStartDate = startDate;
        candidate.trainingDurationDays = targetDays;
        candidate.trainingDay8Notified = true;
        candidate.trainingDay8NotifiedAt = now;
        await candidate.save();

        logger.info(`8-day training notification dispatched for ${candidateName} (ID: ${candidate._id})`);
      }
    }
  } catch (error) {
    logger.error('Failed to execute training milestone check', { error: error.message });
  }
};

/**
 * Checks all active employees in the probation period (employmentType: 'Probation').
 * When 3 months have elapsed from probationStartDate (diffDays >= 90),
 * generates an actionable notification for the reporting manager, HR and Admin:
 * "this {employeeName} candidate completed 3 months of the probation period do you want to convert him/her into the official employee or not"
 */
const checkProbation3MonthMilestones = async () => {
  try {
    const now = new Date();
    const probationEmployees = await User.find({
      deletedAt: null,
      isActive: true,
      employmentType: 'Probation',
      probation3MonthNotified: { $ne: true },
    }).populate('reportingManager', 'name email role');

    for (const emp of probationEmployees) {
      const startDate = emp.probationStartDate || emp.joiningDate || emp.createdAt;
      if (!startDate) continue;

      const diffMs = now.getTime() - new Date(startDate).getTime();
      const trainingDays = Number(emp.probationTrainingDays ?? (emp.probationCandidateId ? TRAINING_CREDITED_DAYS : 0));
      const diffDays = Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000))) + trainingDays;
      const requiredMonths = emp.probationDurationMonths || 3;
      const requiredDays = requiredMonths * 30; // standard 3-month cycle (90 days)

      if (diffDays >= requiredDays) {
        const empName = emp.name || 'Employee';
        const notificationTitle = `Probation Milestone: ${empName} (3 Months Completed)`;
        const notificationMessage = `this ${empName} candidate completed 3 months of the probation period do you want to convert him/her into the official employee or not`;

        // 1. Notify Admins & Super Admins
        await notifyActiveRoles(['admin', 'super admin'], {
          title: notificationTitle,
          message: notificationMessage,
          type: 'action',
          link: `/employee/${emp._id}?action=official-conversion`,
          metadata: {
            category: 'probation_official_check',
            userId: emp._id,
            employeeName: empName,
            daysInProbation: diffDays,
            probationStartDate: startDate,
            actionRequired: true,
          },
        });

        // 2. Notify HR (Human Resources dept), General Manager, Dept Manager & Reporting Manager
        const taskAssignees = await findMilestoneRecipients(emp.department, emp.reportingManager?._id);
        if (taskAssignees.length) {
          await dispatchNotifications({
            recipients: taskAssignees,
            title: notificationTitle,
            message: notificationMessage,
            type: 'action',
            link: `/employee/${emp._id}?action=official-conversion`,
            metadata: {
              category: 'probation_official_check',
              userId: emp._id,
              employeeName: empName,
              daysInProbation: diffDays,
              probationStartDate: startDate,
              actionRequired: true,
            },
          });
        }

        // 3. Create management tasks for HR (Human Resources dept), General Manager & Managers
        await createMilestoneTasks({
          assigneeIds: taskAssignees,
          assignedById: emp._id,
          title: `Review 90-Day Probation: ${empName}`,
          description: `${notificationMessage} Review at: /employee/${emp._id}?action=official-conversion`,
          dueDate: now,
        });

        emp.probation3MonthNotified = true;
        emp.probation3MonthNotifiedAt = now;
        await emp.save({ validateBeforeSave: false });

        if (emp.probationCandidateId) {
          await RecruitmentManagement.findByIdAndUpdate(emp.probationCandidateId, {
            $set: {
              probation3MonthNotified: true,
              probation3MonthNotifiedAt: now,
            },
          });
        }

        logger.info(`3-month probation notification dispatched for ${empName} (ID: ${emp._id})`);
      }
    }
  } catch (error) {
    logger.error('Failed to execute probation milestone check', { error: error.message });
  }
};

/**
 * Checks all active non-intern employees who have completed 6 months (180 days)
 * since joining, and creates an HR task to send their performance, review, and paid leave report.
 */
const checkSixMonthReportMilestones = async () => {
  try {
    const now = new Date();
    const employees = await User.find({
      deletedAt: null,
      isActive: true,
      employmentType: { $ne: 'Intern' },
      sixMonthReportNotified: { $ne: true },
    });

    if (!employees.length) return;
    const hrAssignees = await findHrDepartmentRecipients();

    for (const emp of employees) {
      const startDate = emp.joiningDate || emp.probationStartDate || emp.createdAt;
      if (!startDate) continue;

      const diffDays = Math.floor((now.getTime() - new Date(startDate).getTime()) / (24 * 60 * 60 * 1000));
      if (diffDays < 180) continue;

      const empName = emp.name || 'Employee';
      if (hrAssignees.length) {
        await createMilestoneTasks({
          assigneeIds: hrAssignees,
          assignedById: emp._id,
          title: `Send 6-Month Performance, Review & Paid Leave Report: ${empName}`,
          description: `${empName} has completed 6 months after joining. Please prepare and send their performance report, review report, and paid leave report. Employee profile: /employee/${emp._id}`,
          dueDate: now,
        });
      }

      emp.sixMonthReportNotified = true;
      emp.sixMonthReportNotifiedAt = now;
      await emp.save({ validateBeforeSave: false });

      logger.info(`6-month HR report task dispatched for ${empName} (ID: ${emp._id})`);
    }
  } catch (error) {
    logger.error('Failed to execute 6-month report milestone check', { error: error.message });
  }
};

module.exports = {
  checkTrainingDay8Milestones,
  checkProbation3MonthMilestones,
  checkSixMonthReportMilestones,
  convertCandidateToProbationEmployee,
  ensureTraineeUserForCandidate,
  getTrainingEligibilityBlockReason,
  hasCandidateSignedPreJoiningAgreement,
  findLinkedAssessmentCandidate,
  isTrainingStageOrStatus,
  isDroppedOrTerminalStatus,
  isProbationOrJoinedStatus,
};
