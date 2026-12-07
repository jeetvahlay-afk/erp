const Interview = require('../models/Interview');
const Settings = require('../models/Settings');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const pick = require('../utils/pick');
const { toStoredFile, sendStoredFile } = require('../models/shared/storedFileSchema');
const { writeAuditLog } = require('../services/auditService');
const {
  convertCandidateToProbationEmployee,
  checkTrainingDay8Milestones,
  ensureTraineeUserForCandidate,
  hasCandidateSignedPreJoiningAgreement,
  isTrainingStageOrStatus,
  isProbationOrJoinedStatus,
} = require('../services/trainingMilestoneService');
const { isDepartmentScopedUser, isSelfScopedUser, departmentMatch, isSameDepartment } = require('../utils/departmentScope');

const assertInterviewAccess = (reqUser, interview, errorMessage = 'Access forbidden') => {
  if (isSelfScopedUser(reqUser)) {
    throw new AppError(errorMessage, 403, 'FORBIDDEN');
  }
  if (isDepartmentScopedUser(reqUser) && !isSameDepartment(interview?.department, reqUser.department)) {
    throw new AppError(errorMessage, 403, 'FORBIDDEN');
  }
};

const FIELDS = [
  'entryDate', 'candidateName', 'stage', 'status', 'candidateReference', 'candidateCode', 'reference', 'branch', 'department', 'interviewDate',
  'candidatePost', 'positionAppliedFor', 'interviewTime', 'phoneNumber', 'firstRoundBy', 'secondRoundBy', 'candidateDOB',
  'email', 'replyStatus', 'joiningDateProvided', 'joiningTimeProvided', 'candidateJoinedOn', 'trainingStatus',
  'gender', 'maritalStatus', 'address', 'experience', 'experienceType', 'candidateType', 'course', 'college', 'cvUrl', 'interviewScore',
  'assessmentScore', 'remarks', 'comments', 'salaryStructure', 'incentiveStructure', 'firstMailStatus', 'finalMailStatus',
  'stageNotes', 'convertedUserId', 'probationStartDate', 'probationDurationMonths', 'probation3MonthNotified', 'probation3MonthDecision', 'trainingDurationDays',
];

const normalizePayload = (body) => {
  const payload = pick(body, FIELDS);
  if (payload.candidateName !== undefined) {
    payload.candidateName = validators.requiredString(payload.candidateName, 'candidateName', { max: 120 });
  }
  if (payload.phoneNumber !== undefined) {
    payload.phoneNumber = String(payload.phoneNumber || '').trim();
  }
  if (payload.status !== undefined) {
    const rawStatus = String(payload.status).trim();
    const matched = Interview.statuses.find((s) => s.toLowerCase() === rawStatus.toLowerCase());
    payload.status = matched || validators.enumValue(rawStatus, Interview.statuses, 'status');
    payload.stage = Interview.getStageForStatus(payload.status);
  } else if (payload.stage !== undefined) {
    payload.stage = validators.enumValue(payload.stage, Interview.stages, 'stage');
  }
  if (payload.comments && !payload.remarks) payload.remarks = payload.comments;
  if (payload.remarks && !payload.comments) payload.comments = payload.remarks;
  if (payload.candidateReference && !payload.candidateCode) payload.candidateCode = payload.candidateReference;
  if (payload.candidateCode && !payload.candidateReference) payload.candidateReference = payload.candidateCode;
  if (payload.interviewScore && !payload.assessmentScore) payload.assessmentScore = payload.interviewScore;
  if (payload.assessmentScore && !payload.interviewScore) payload.interviewScore = payload.assessmentScore;
  if (payload.experienceType && !payload.candidateType && ['Fresher', 'Experienced'].includes(payload.experienceType)) {
    payload.candidateType = payload.experienceType;
  }
  if (payload.email !== undefined) {
    const trimmed = String(payload.email || '').trim();
    if (!trimmed) {
      delete payload.email;
    } else {
      payload.email = validators.email(trimmed);
    }
  }
  return payload;
};

const attachConvertedEmployees = async (interviews) => {
  const list = Array.isArray(interviews) ? interviews : [interviews];
  const convertedIds = [...new Set(list.map((item) => item?.convertedUserId).filter(Boolean).map(String))];
  if (!convertedIds.length) return Array.isArray(interviews) ? list : list[0];

  const users = await User.find({ _id: { $in: convertedIds }, deletedAt: null })
    .select('_id employeeId employmentType probationStartDate probationDurationMonths probationTrainingDays probationStatus officialConversionDate')
    .lean();
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const enriched = list.map((item) => {
    if (!item?.convertedUserId) return item;
    const emp = userMap.get(String(item.convertedUserId)) || null;
    if (!emp) return item;
    const inProbation = emp.employmentType === 'Probation' || emp.probationStatus === 'In Probation' || emp.probationStatus === 'Extended';
    return {
      ...item,
      convertedEmployee: {
        ...emp,
        probationTrainingDays: Number(emp.probationTrainingDays ?? (inProbation ? 8 : 0)),
      },
    };
  });

  return Array.isArray(interviews) ? enriched : enriched[0];
};

const getInterviews = asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.stage) query.stage = req.query.stage;
  if (req.query.status) query.status = req.query.status;
  if (req.query.search) query.$text = { $search: String(req.query.search).trim() };
  if (isSelfScopedUser(req.user)) {
    query.convertedUserId = req.user._id;
  } else if (isDepartmentScopedUser(req.user)) {
    const deptRegex = departmentMatch(req.user.department);
    if (deptRegex) query.department = deptRegex;
    else return res.json([]);
  }
  const interviews = await Interview.find(query).sort({ entryDate: -1, createdAt: -1 }).lean();
  res.json(await attachConvertedEmployees(interviews));
});

const getInterviewById = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'interview id');
  const interview = await Interview.findById(req.params.id).lean();
  if (!interview) throw new AppError('Interview not found', 404, 'INTERVIEW_NOT_FOUND');
  if (isSelfScopedUser(req.user)) {
    if (!interview.convertedUserId || String(interview.convertedUserId) !== String(req.user._id)) {
      throw new AppError('You can only view your own candidate record', 403, 'FORBIDDEN');
    }
  } else {
    assertInterviewAccess(req.user, interview, 'You can only view candidates in your department');
  }
  res.json(await attachConvertedEmployees(interview));
});

const createInterview = asyncHandler(async (req, res) => {
  const payload = normalizePayload(req.body);
  if (isSelfScopedUser(req.user)) {
    throw new AppError('Employee-scoped roles cannot create candidate records', 403, 'FORBIDDEN');
  }
  if (isDepartmentScopedUser(req.user)) {
    if (!req.user.department) {
      throw new AppError('Your account does not have an assigned department', 403, 'FORBIDDEN');
    }
    if (req.body.department && !isSameDepartment(req.body.department, req.user.department)) {
      throw new AppError('You can only create candidates in your department', 403, 'FORBIDDEN');
    }
    payload.department = String(req.user.department).trim();
  }
  if (!payload.candidateName || payload.candidateName.trim().length < 2) {
    throw new AppError('Candidate name is required and must be at least 2 characters', 400, 'VALIDATION_ERROR');
  }
  if (!payload.phoneNumber || payload.phoneNumber.replace(/\D/g, '').length < 7) {
    throw new AppError('Phone number is required and must contain valid phone digits', 400, 'VALIDATION_ERROR');
  }
  if (!payload.candidatePost || payload.candidatePost.trim().length < 2) {
    throw new AppError('Candidate post / designation is required', 400, 'VALIDATION_ERROR');
  }
  const comments = (payload.comments || payload.remarks || '').trim();
  if (!comments || comments.length < 5) {
    throw new AppError('Comments / Notes are mandatory and must be at least 5 characters', 400, 'VALIDATION_ERROR');
  }
  if (payload.branch && !['Ahmedabad', 'Vadodara'].includes(payload.branch)) {
    throw new AppError('Branch must be either Ahmedabad or Vadodara', 400, 'VALIDATION_ERROR');
  }
  if (isTrainingStageOrStatus(payload) && !isProbationOrJoinedStatus(payload)) {
    throw new AppError(
      'Candidate must sign the pre-joining agreement before entering 8-day training.',
      400,
      'PRE_JOINING_AGREEMENT_REQUIRED',
    );
  }
  const interview = await Interview.create({ ...payload, createdBy: req.user._id, updatedBy: req.user._id });
  await writeAuditLog(req, 'interview.created', 'Interview', interview._id, { candidateName: interview.candidateName });
  if (String(interview.stage || '').toLowerCase().includes('training')) {
    setImmediate(() => { checkTrainingDay8Milestones().catch(() => {}); });
  }
  res.status(201).json(interview);
});

const SECTION_DEFAULT_STATUS = {
  daily: 'New candidates info',
  assessment: 'Pending',
  interview: '1st Round',
  agreements: 'Selected',
};

const bulkImportInterviews = asyncHandler(async (req, res) => {
  if (isSelfScopedUser(req.user)) {
    throw new AppError('Employee-scoped roles cannot import candidate records', 403, 'FORBIDDEN');
  }
  if (isDepartmentScopedUser(req.user) && !req.user.department) {
    throw new AppError('Your account does not have an assigned department', 403, 'FORBIDDEN');
  }

  const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  validators.ensure(rawRows.length > 0 && rawRows.length <= 500, 'Provide between 1 and 500 candidate rows to import', 'rows');

  const section = String(req.body?.section || 'daily').trim().toLowerCase();
  const fallbackStatus = String(req.body?.defaultStatus || SECTION_DEFAULT_STATUS[section] || 'New candidates info').trim();

  const existingRecords = await Interview.find({}).select('phoneNumber email').lean();
  const existingPhones = new Set();
  const existingEmails = new Set();
  existingRecords.forEach((rec) => {
    const digits = String(rec.phoneNumber || '').replace(/\D/g, '');
    if (digits.length >= 7) existingPhones.add(digits.slice(-10));
    const em = String(rec.email || '').trim().toLowerCase();
    if (em) existingEmails.add(em);
  });

  const docsToInsert = [];
  const errors = [];
  let skippedCount = 0;

  rawRows.forEach((rawRow, idx) => {
    const rowLabel = Number(rawRow?.rowNumber) || idx + 2;
    try {
      const candidateBody = {
        ...rawRow,
        status: rawRow?.status || fallbackStatus,
        candidatePost: rawRow?.candidatePost || 'Candidate',
        comments: rawRow?.comments || rawRow?.remarks || 'Imported via spreadsheet',
      };
      const payload = normalizePayload(candidateBody);

      if (!payload.candidateName || payload.candidateName.trim().length < 2) {
        errors.push({ row: rowLabel, message: 'Candidate name must be at least 2 characters' });
        return;
      }
      const digits = String(payload.phoneNumber || '').replace(/\D/g, '');
      if (digits.length < 7) {
        errors.push({ row: rowLabel, name: payload.candidateName, message: 'Valid phone number is required' });
        return;
      }

      const phoneKey = digits.slice(-10);
      const emailKey = String(payload.email || '').trim().toLowerCase();
      if (existingPhones.has(phoneKey) || (emailKey && existingEmails.has(emailKey))) {
        skippedCount += 1;
        return;
      }

      if (isDepartmentScopedUser(req.user)) {
        if (payload.department && !isSameDepartment(payload.department, req.user.department)) {
          errors.push({ row: rowLabel, name: payload.candidateName, message: 'Outside your department access scope' });
          return;
        }
        payload.department = String(req.user.department).trim();
      } else if (!payload.department) {
        payload.department = 'Technology';
      }

      payload.branch = payload.branch && /vadodara/i.test(payload.branch) ? 'Vadodara' : 'Ahmedabad';
      if (!payload.candidatePost || payload.candidatePost.trim().length < 2) {
        payload.candidatePost = 'Candidate';
      }
      payload.positionAppliedFor = payload.candidatePost;
      if (!payload.comments || payload.comments.trim().length < 5) {
        payload.comments = 'Imported via spreadsheet';
      }
      payload.remarks = payload.comments;

      if (isTrainingStageOrStatus(payload) && !isProbationOrJoinedStatus(payload)) {
        errors.push({
          row: rowLabel,
          name: payload.candidateName,
          message: 'Cannot import directly into Training without a signed pre-joining agreement',
        });
        return;
      }

      ['entryDate', 'interviewDate', 'candidateDOB', 'joiningDateProvided', 'candidateJoinedOn'].forEach((dateField) => {
        if (payload[dateField] !== undefined) {
          const parsed = new Date(payload[dateField]);
          if (Number.isNaN(parsed.getTime())) delete payload[dateField];
          else payload[dateField] = parsed;
        }
      });

      existingPhones.add(phoneKey);
      if (emailKey) existingEmails.add(emailKey);

      docsToInsert.push({
        ...payload,
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
    } catch (err) {
      errors.push({ row: rowLabel, message: err?.message || 'Invalid row data' });
    }
  });

  const inserted = docsToInsert.length > 0 ? await Interview.insertMany(docsToInsert) : [];

  await writeAuditLog(req, 'interview.bulk_imported', 'Interview', undefined, {
    section,
    importedCount: inserted.length,
    skippedCount,
    failedCount: errors.length,
  });

  res.status(201).json({
    importedCount: inserted.length,
    skippedCount,
    failedCount: errors.length,
    errors: errors.slice(0, 20),
    items: inserted,
  });
});

const updateInterview = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'interview id');
  const payload = normalizePayload(req.body);

  const existing = await Interview.findById(req.params.id);
  if (!existing) throw new AppError('Interview not found', 404, 'INTERVIEW_NOT_FOUND');
  assertInterviewAccess(req.user, existing, 'You can only update candidates within your access scope');

  if (payload.cvUrl === '') {
    payload.cvFile = null;
  }

  const nextStage = payload.stage ?? existing.stage;
  const nextStatus = payload.status ?? existing.status;
  const nextTrainingStatus = payload.trainingStatus ?? existing.trainingStatus;
  const targetIsTraining = isTrainingStageOrStatus({
    stage: nextStage,
    status: nextStatus,
    trainingStatus: nextTrainingStatus,
  }) && !isProbationOrJoinedStatus({
    stage: nextStage,
    status: nextStatus,
    trainingStatus: nextTrainingStatus,
  });

  if (targetIsTraining) {
    const alreadyInTrainingOrBeyond = isTrainingStageOrStatus(existing) || isProbationOrJoinedStatus(existing);
    if (!alreadyInTrainingOrBeyond) {
      const hasSigned = await hasCandidateSignedPreJoiningAgreement(existing);
      if (!hasSigned) {
        throw new AppError(
          'Candidate must sign the pre-joining agreement before entering 8-day training.',
          400,
          'PRE_JOINING_AGREEMENT_REQUIRED',
        );
      }
    }
    if (!payload.trainingStartDate && !existing.trainingStartDate) {
      payload.trainingStartDate = new Date();
    }
    if (!existing.convertedUserId && !payload.convertedUserId) {
      const traineeUser = await ensureTraineeUserForCandidate(existing);
      if (traineeUser?._id) {
        payload.convertedUserId = traineeUser._id;
      }
    }
  }

  // If candidate is moved to probation, automatically convert to probation employee
  const targetStatus = String(payload.status || existing.status || '').toLowerCase();
  if (['probation', 'moved to probation'].includes(targetStatus)) {
    payload.trainingStatus = 'Moved to Probation';
    payload.trainingDay8Decision = 'Moved to Probation';
    const probationEmployee = await convertCandidateToProbationEmployee(existing, req.user);
    payload.convertedUserId = probationEmployee._id;
    if (!payload.probationStartDate && !existing.probationStartDate) {
      payload.probationStartDate = new Date();
    }
    payload.probationDurationMonths = 3;
  }

  const interview = await Interview.findByIdAndUpdate(
    req.params.id,
    { $set: { ...payload, updatedBy: req.user._id } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!interview) throw new AppError('Interview not found', 404, 'INTERVIEW_NOT_FOUND');
  await writeAuditLog(req, 'interview.updated', 'Interview', interview._id, { fields: Object.keys(payload) });
  if (String(interview.stage || '').toLowerCase().includes('training') && !interview.trainingDay8Notified) {
    setImmediate(() => { checkTrainingDay8Milestones().catch(() => {}); });
  }
  res.json(interview);
});

const deleteInterview = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'interview id');
  const existing = await Interview.findById(req.params.id).select('candidateName department').lean();
  if (!existing) throw new AppError('Interview not found', 404, 'INTERVIEW_NOT_FOUND');
  assertInterviewAccess(req.user, existing, 'You can only delete candidates within your access scope');
  const interview = await Interview.findByIdAndDelete(req.params.id);
  if (!interview) throw new AppError('Interview not found', 404, 'INTERVIEW_NOT_FOUND');
  await writeAuditLog(req, 'interview.deleted', 'Interview', interview._id, { candidateName: interview.candidateName });
  res.json({ message: 'Interview removed successfully' });
});

const decideProbation = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'candidate id');
  const candidate = await Interview.findById(req.params.id);
  if (!candidate) throw new AppError('Candidate not found', 404, 'CANDIDATE_NOT_FOUND');
  assertInterviewAccess(req.user, candidate, 'You can only decide probation for candidates within your access scope');

  const { decision, extraDays, durationDays, reason, department, candidatePost, role } = req.body;
  validators.ensure(['probation', 'extend', 'ineligible'].includes(decision), 'Valid decision (probation, extend, ineligible) is required', 'decision');

  const cleanReason = String(reason || '').trim().slice(0, 1000);
  let newStatus = candidate.status;
  let newStage = candidate.stage;
  let decisionSummary = '';
  let reassignmentLabel = '';

  if (decision === 'probation') {
    newStatus = 'Moved to Probation';
    newStage = 'Training Candidates';
    candidate.status = newStatus;
    candidate.stage = newStage;
    candidate.trainingStatus = 'Moved to Probation';
    candidate.probationStartDate = new Date();
    candidate.probationDurationMonths = 3;
    candidate.trainingDay8Decision = 'Moved to Probation';

    // Convert candidate into an employee with tag "Probation"
    const probationEmployee = await convertCandidateToProbationEmployee(candidate, req.user);
    candidate.convertedUserId = probationEmployee._id;

    decisionSummary = `${candidate.candidateName} moved to Probation Period and converted to Employee (${probationEmployee.employeeId || probationEmployee.name}) with tag 'Probation'`;
  } else if (decision === 'extend') {
    validators.ensure(cleanReason.length >= 2, 'Please provide a reason for extending training (2nd chance)', 'reason');
    const addDays = Math.min(Math.max(Number(extraDays ?? durationDays) || 4, 1), 60);
    const prevDuration = Number(candidate.trainingDurationDays) || 8;
    const nextDuration = Math.min(prevDuration + addDays, 90);

    const prevDepartment = String(candidate.department || '').trim();
    const nextDepartment = String(department || '').trim().slice(0, 120);
    const deptChanged = Boolean(nextDepartment && nextDepartment !== prevDepartment);

    const prevRole = String(candidate.candidatePost || candidate.positionAppliedFor || '').trim();
    const nextRole = String(candidatePost ?? role ?? '').trim().slice(0, 120);
    const roleChanged = Boolean(nextRole && nextRole !== prevRole);

    if (deptChanged) {
      candidate.department = nextDepartment;
    }
    if (roleChanged) {
      candidate.candidatePost = nextRole;
      candidate.positionAppliedFor = nextRole;
    }

    const changeParts = [];
    if (deptChanged) changeParts.push(`Dept: ${prevDepartment || 'Unassigned'} → ${nextDepartment}`);
    if (roleChanged) changeParts.push(`Role: ${prevRole || 'Unassigned'} → ${nextRole}`);
    reassignmentLabel = changeParts.join(', ');

    newStatus = 'Ongoing';
    newStage = 'Training Candidates';
    candidate.status = newStatus;
    candidate.stage = newStage;
    candidate.trainingStatus = 'Extended Training';
    candidate.trainingDay8Decision = 'Extended Training';
    candidate.trainingDurationDays = nextDuration;
    candidate.trainingDay8Notified = false;
    candidate.trainingDay8NotifiedAt = undefined;
    if (!candidate.trainingStartDate) {
      candidate.trainingStartDate = candidate.candidateJoinedOn || candidate.joiningDateProvided || new Date();
    }

    const existingExtensions = Array.isArray(candidate.trainingExtensions) ? candidate.trainingExtensions : [];
    existingExtensions.push({
      extendedBy: req.user._id,
      extendedByName: req.user.name,
      extendedAt: new Date(),
      extraDays: addDays,
      previousDurationDays: prevDuration,
      newDurationDays: nextDuration,
      ...(deptChanged ? { previousDepartment: prevDepartment, newDepartment: nextDepartment } : {}),
      ...(roleChanged ? { previousRole: prevRole, newRole: nextRole } : {}),
      reason: cleanReason,
    });
    candidate.trainingExtensions = existingExtensions;

    if (candidate.convertedUserId) {
      const userUpdate = { isActive: true };
      if (deptChanged) userUpdate.department = nextDepartment;
      if (roleChanged) userUpdate.designation = nextRole;
      await User.updateOne(
        { _id: candidate.convertedUserId, employmentType: 'Intern', deletedAt: null },
        { $set: userUpdate }
      );
    }

    candidate.comments = `[2nd Chance · Training Extended +${addDays}d to ${nextDuration}d${reassignmentLabel ? ` · ${reassignmentLabel}` : ''}]: ${cleanReason}`;
    candidate.remarks = candidate.comments;

    decisionSummary = `${candidate.candidateName}'s training extended by ${addDays} day(s) (target: ${nextDuration} days) as a 2nd chance${reassignmentLabel ? ` (${reassignmentLabel})` : ''}`;
  } else if (decision === 'ineligible') {
    newStatus = 'Ineligible';
    newStage = 'Training Candidates';
    candidate.status = newStatus;
    candidate.stage = newStage;
    candidate.trainingStatus = 'Ineligible';
    candidate.trainingDay8Decision = 'Ineligible';
    if (cleanReason) {
      candidate.comments = `[Ineligible after training]: ${cleanReason}`;
      candidate.remarks = candidate.comments;
    }
    decisionSummary = `${candidate.candidateName} marked ineligible after training`;
  }

  candidate.updatedBy = req.user._id;
  const existingNotes = candidate.stageNotes && typeof candidate.stageNotes === 'object' ? { ...candidate.stageNotes } : {};
  const noteLabel = decision === 'extend'
    ? `2ND CHANCE (+${Math.min(Math.max(Number(extraDays ?? durationDays) || 4, 1), 60)}d → ${candidate.trainingDurationDays}d total${reassignmentLabel ? ` · ${reassignmentLabel}` : ''})`
    : decision.toUpperCase();
  const noteEntry = `[Training Decision by ${req.user.name} on ${new Date().toISOString().slice(0, 10)}]: ${noteLabel}${cleanReason ? ` - ${cleanReason}` : ''}`;
  existingNotes.training = existingNotes.training ? `${existingNotes.training}\n${noteEntry}` : noteEntry;
  candidate.stageNotes = existingNotes;

  await candidate.save();

  await writeAuditLog(req, 'recruitment.probation_decision', 'RecruitmentManagement', candidate._id, {
    candidateName: candidate.candidateName,
    decision,
    newStatus,
    extraDays: decision === 'extend' ? Number(extraDays ?? durationDays) || 4 : 0,
    trainingDurationDays: candidate.trainingDurationDays || 8,
    reason: cleanReason,
    summary: `${req.user.name} decided training outcome for ${candidate.candidateName}: ${noteLabel}${cleanReason ? ` (${cleanReason})` : ''}`,
  });

  if (decision === 'extend') {
    setImmediate(() => { checkTrainingDay8Milestones().catch(() => {}); });
  }

  res.json({
    candidate,
    message: decisionSummary,
  });
});

const uploadCandidateCv = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    throw new AppError('No CV document uploaded', 400, 'FILE_REQUIRED');
  }
  const candidateId = req.body?.candidateId || req.query?.candidateId;
  validators.objectId(candidateId, 'candidateId');

  const candidate = await Interview.findById(candidateId);
  if (!candidate) throw new AppError('Candidate record not found', 404, 'INTERVIEW_NOT_FOUND');
  assertInterviewAccess(req.user, candidate, 'You can only upload CVs for candidates within your access scope');

  const formatSize = (bytes) => {
    if (!bytes || isNaN(bytes)) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const relativeUrl = `/api/interviews/${candidate._id}/cv`;
  candidate.cvFile = toStoredFile(req.file);
  candidate.cvUrl = relativeUrl;
  candidate.updatedBy = req.user._id;
  await candidate.save();

  res.status(201).json({
    message: 'Candidate CV saved to database successfully',
    cvUrl: relativeUrl,
    fileName: req.file.originalname,
    fileSize: formatSize(req.file.size),
    bytes: req.file.size,
  });
});

const downloadCandidateCv = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'interview id');
  const interview = await Interview.findById(req.params.id)
    .select('+cvFile.data')
    .lean();
  if (!interview) throw new AppError('Candidate record not found', 404, 'INTERVIEW_NOT_FOUND');
  assertInterviewAccess(req.user, interview, 'You can only view candidates within your access scope');

  let fileToSend = interview.cvFile;
  if (!fileToSend?.data) {
    const AssessmentCandidate = require('../models/AssessmentCandidate');
    const fallbackCand = await AssessmentCandidate.findOne({
      $or: [
        { interviewId: interview._id },
        ...(interview.email ? [{ email: String(interview.email).trim().toLowerCase() }] : []),
      ],
    })
      .select('+cvFile.data')
      .sort({ updatedAt: -1 })
      .lean();
    if (fallbackCand?.cvFile?.data) {
      fileToSend = fallbackCand.cvFile;
    }
  }

  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  if (!sendStoredFile(res, fileToSend, { disposition, fallbackName: `${interview.candidateName || 'candidate'}-cv` })) {
    throw new AppError('Candidate CV file is unavailable in database', 404, 'FILE_NOT_FOUND');
  }
});

const getJoiningSchedules = asyncHandler(async (_req, res) => {
  const doc = await Settings.findOne({ type: 'joining-schedules' }).lean();
  res.json(Array.isArray(doc?.config) ? doc.config : []);
});

const saveJoiningSchedules = asyncHandler(async (req, res) => {
  const list = Array.isArray(req.body?.schedules) ? req.body.schedules : [];
  const cleaned = list
    .filter((item) => item && String(item.date || '').trim())
    .slice(0, 50)
    .map((item) => ({
      id: String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      date: String(item.date).trim().slice(0, 20),
      time: String(item.time || '').trim().slice(0, 20),
    }));

  await Settings.findOneAndUpdate(
    { type: 'joining-schedules' },
    { $set: { config: cleaned, updatedBy: req.user._id } },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog(req, 'recruitment.joining_schedules_updated', 'Settings', undefined, { count: cleaned.length });
  res.json(cleaned);
});

module.exports = {
  getInterviews,
  getInterviewById,
  createInterview,
  bulkImportInterviews,
  updateInterview,
  deleteInterview,
  decideProbation,
  uploadCandidateCv,
  downloadCandidateCv,
  getJoiningSchedules,
  saveJoiningSchedules,
};
