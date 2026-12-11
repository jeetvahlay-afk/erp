const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const Agreement = require('../models/Agreement');
const RecruitmentManagement = require('../models/RecruitmentManagement');
const AssessmentCandidate = require('../models/AssessmentCandidate');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { sendStoredFile } = require('../models/shared/storedFileSchema');
const { writeAuditLog } = require('../services/auditService');
const {
  resolvePreJoiningUrl,
  resolveAgreementSigningUrl,
} = require('../utils/publicUrl');
const { dispatchNotifications, dispatchToActiveRoles } = require('../services/notificationService');
const { addEmailJob } = require('../queues/emailQueue');
const {
  sendAgreementDispatchEmail,
  sendAgreementPackDispatchEmail,
  sendAgreementSignedConfirmationToRecipient,
  sendAgreementSignedAlertToHR,
  sendPreJoiningDispatchEmail,
  sendPreJoiningWelcomeEmail,
} = require('../services/agreementMailService');
const {
  ensureTraineeUserForCandidate,
  isTrainingStageOrStatus,
  isDroppedOrTerminalStatus,
  isProbationOrJoinedStatus,
} = require('../services/trainingMilestoneService');
const {
  isDepartmentScopedUser,
  isSelfScopedUser,
  departmentMatch,
  isSameDepartment,
  isTargetUserInDepartmentScope,
} = require('../utils/departmentScope');
const { getReportingManagerScope } = require('../services/reportingPolicyService');

const buildReportingScopeClause = (scope) => {
  if (!scope?.isReportingManagerScoped) return null;
  const orTargets = [];
  if (scope.assignedTraineeUserIds.length) {
    orTargets.push({ employee: { $in: scope.assignedTraineeUserIds } });
  }
  if (scope.assignedTraineeCandidateIds.length) {
    orTargets.push({ candidate: { $in: scope.assignedTraineeCandidateIds } });
  }
  if (!orTargets.length || !scope.allowedTemplateIds.length) {
    return { _id: null };
  }
  return {
    $and: [{ $or: orTargets }, { templateId: { $in: scope.allowedTemplateIds } }],
  };
};

const assertTargetInReportingScope = (scope, { employeeId, candidateId, templateId } = {}) => {
  if (!scope?.isReportingManagerScoped) return;
  const empMatch = employeeId && scope.assignedTraineeUserIds.includes(String(employeeId));
  const candMatch = candidateId && scope.assignedTraineeCandidateIds.includes(String(candidateId));
  if (!empMatch && !candMatch) {
    throw new AppError('You can only access agreements for trainees assigned to you', 403, 'FORBIDDEN');
  }
  if (templateId && !scope.allowedTemplateIds.includes(String(templateId))) {
    throw new AppError(
      `Your reporting manager policy only permits access to the first ${scope.agreementLimit} agreements`,
      403,
      'AGREEMENT_LIMIT_EXCEEDED'
    );
  }
};

const agreementDepartmentFilter = (reqUser) => {
  if (isSelfScopedUser(reqUser)) {
    return reqUser?._id ? { employee: reqUser._id } : { _id: null };
  }
  if (!isDepartmentScopedUser(reqUser)) return {};
  const deptRegex = departmentMatch(reqUser.department);
  if (!deptRegex) return { _id: null };
  return {
    $or: [
      { department: deptRegex },
      { 'fields.department': deptRegex },
    ],
  };
};

const assertAgreementInDepartmentScope = (reqUser, agreement) => {
  if (isSelfScopedUser(reqUser)) {
    const empId = agreement?.employee?._id || agreement?.employee;
    if (!empId || String(empId) !== String(reqUser._id)) {
      throw new AppError('You can only access your own agreements', 403, 'FORBIDDEN');
    }
    return;
  }
  if (!isDepartmentScopedUser(reqUser)) return;
  const dept = agreement?.department || agreement?.fields?.department || agreement?.employee?.department;
  if (!isSameDepartment(dept, reqUser.department)) {
    throw new AppError('You can only access agreements for your assigned department', 403, 'FORBIDDEN');
  }
};

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PREJOINING_DOC_FIELDS = new Set(['aadhaarFrontDoc', 'aadhaarBackDoc', 'panDoc', 'previousCompanyDoc', 'resumeDoc']);

const stripAgreementBinaryFields = (ag) => {
  const obj = ag && typeof ag.toObject === 'function' ? ag.toObject() : { ...(ag || {}) };
  if (Array.isArray(obj.uploadedDocuments)) {
    obj.uploadedDocuments = obj.uploadedDocuments.map((doc) => {
      const clean = doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...(doc || {}) };
      delete clean.data;
      return clean;
    });
  }
  return obj;
};

const getAllAgreements = asyncHandler(async (req, res) => {
  const { candidateId, employeeId, recipientType, status, templateId, search } = req.query;
  const query = {};
  const andClauses = [];

  if (candidateId) {
    if (mongoose.isValidObjectId(candidateId)) {
      const candidateRecord = await RecruitmentManagement.findById(candidateId).lean();
      const matchConditions = [
        { candidate: new mongoose.Types.ObjectId(candidateId) },
        { candidateId: candidateId },
        { 'fields.candidateId': candidateId },
      ];
      if (candidateRecord) {
        if (candidateRecord.email) {
          matchConditions.push({
            candidateEmail: new RegExp(`^${escapeRegex(candidateRecord.email.trim())}$`, 'i'),
          });
        }
        if (candidateRecord.convertedUserId) {
          matchConditions.push({
            employee: new mongoose.Types.ObjectId(candidateRecord.convertedUserId),
          });
        }
        if (candidateRecord.candidateName) {
          matchConditions.push({
            candidateName: new RegExp(`^${escapeRegex(candidateRecord.candidateName.trim())}$`, 'i'),
          });
        }
      }
      andClauses.push({ $or: matchConditions });
    } else {
      return res.json([]);
    }
  }

  if (employeeId) {
    if (mongoose.isValidObjectId(employeeId)) {
      const empRecord = await User.findById(employeeId).lean();
      const matchConditions = [
        { employee: new mongoose.Types.ObjectId(employeeId) },
        { employeeId: employeeId },
        { 'fields.employeeId': employeeId },
      ];
      if (empRecord) {
        if (empRecord.email) {
          matchConditions.push({
            candidateEmail: new RegExp(`^${escapeRegex(empRecord.email.trim())}$`, 'i'),
          });
        }
        if (empRecord.name) {
          matchConditions.push({
            candidateName: new RegExp(`^${escapeRegex(empRecord.name.trim())}$`, 'i'),
          });
        }
        const linkedCand = await RecruitmentManagement.findOne({
          $or: [
            { convertedUserId: empRecord._id },
            { email: new RegExp(`^${escapeRegex(empRecord.email.trim())}$`, 'i') },
          ],
        }).lean();
        if (linkedCand) {
          matchConditions.push({
            candidate: new mongoose.Types.ObjectId(linkedCand._id),
          });
        }
      }
      andClauses.push({ $or: matchConditions });
    } else {
      return res.json([]);
    }
  }

  if (status) {
    query.status = status;
  }

  if (templateId) {
    query.templateId = templateId;
  }

  const reportingScope = await getReportingManagerScope(req.user);
  if (reportingScope.isReportingManagerScoped) {
    const reportingClause = buildReportingScopeClause(reportingScope);
    if (reportingClause) andClauses.push(reportingClause);
  } else if (isDepartmentScopedUser(req.user) || isSelfScopedUser(req.user)) {
    andClauses.push(agreementDepartmentFilter(req.user));
  }

  if (search) {
    const s = escapeRegex(search.trim());
    andClauses.push({
      $or: [
        { candidateName: new RegExp(s, 'i') },
        { candidateEmail: new RegExp(s, 'i') },
        { documentTitle: new RegExp(s, 'i') },
        { templateName: new RegExp(s, 'i') },
      ],
    });
  }

  if (andClauses.length > 0) {
    query.$and = andClauses;
  }

  const agreements = await Agreement.find(query)
    .populate('candidate', 'candidateName email phoneNumber candidatePost branch stage status')
    .populate('employee', 'name email employeeId department designation branch')
    .sort({ createdAt: -1 })
    .lean();

  res.json(agreements);
});

const getAgreementById = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'agreementId');
  const agreement = await Agreement.findById(req.params.id)
    .populate('candidate', 'candidateName email phoneNumber candidatePost branch stage status')
    .populate('employee', 'name email employeeId department designation branch')
    .lean();

  if (!agreement) {
    throw new AppError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  const reportingScope = await getReportingManagerScope(req.user);
  if (reportingScope.isReportingManagerScoped) {
    assertTargetInReportingScope(reportingScope, {
      employeeId: agreement.employee?._id || agreement.employee,
      candidateId: agreement.candidate?._id || agreement.candidate,
      templateId: agreement.templateId,
    });
  } else {
    assertAgreementInDepartmentScope(req.user, agreement);
  }

  res.json(agreement);
});

const getPublicAgreement = asyncHandler(async (req, res) => {
  const identifier = String(req.params.id || '').trim();
  let agreement = null;

  if (validators.isObjectId(identifier)) {
    agreement = await Agreement.findById(identifier).lean();
  }

  if (!agreement) {
    agreement = await Agreement.findOne({ signingToken: identifier }).lean();
  }

  if (!agreement) {
    throw new AppError('Agreement not found or link has expired', 404, 'AGREEMENT_NOT_FOUND');
  }

  let packSteps = [];
  if (agreement.packGroupId) {
    const siblings = await Agreement.find({ packGroupId: agreement.packGroupId })
      .sort({ packOrder: 1, createdAt: 1 })
      .select('_id signingToken templateId documentTitle templateName packOrder status candidateHasSigned signedAt')
      .lean();
    packSteps = siblings.map((s) => ({
      _id: s._id,
      signingToken: s.signingToken,
      templateId: s.templateId,
      documentTitle: s.documentTitle || s.templateName || s.templateId,
      packOrder: s.packOrder || 0,
      status: s.status,
      candidateHasSigned: Boolean(s.candidateHasSigned),
      signedAt: s.signedAt || null,
    }));
  }

  res.json({
    _id: agreement._id,
    candidateName: agreement.candidateName,
    candidateEmail: agreement.candidateEmail,
    jobTitle: agreement.jobTitle,
    department: agreement.department,
    officeLocation: agreement.officeLocation,
    companyName: agreement.companyName,
    templateId: agreement.templateId,
    templateName: agreement.templateName,
    documentTitle: agreement.documentTitle,
    documentContent: agreement.documentContent,
    fields: agreement.fields,
    uploadedDocuments: agreement.uploadedDocuments || [],
    status: agreement.status,
    candidateHasSigned: agreement.candidateHasSigned,
    candidateSignatureImage: agreement.candidateSignatureImage,
    signedAt: agreement.signedAt,
    questionAnswers: agreement.questionAnswers || {},
    managerSignatureImage: agreement.managerSignatureImage,
    managerName: agreement.managerName,
    assignedAt: agreement.assignedAt,
    packGroupId: agreement.packGroupId || '',
    packOrder: agreement.packOrder || 0,
    packSteps,
  });
});

const createOrUpdateAgreement = asyncHandler(async (req, res) => {
  const {
    candidateId,
    employeeId,
    recipientType = employeeId ? 'employee' : 'candidate',
    candidateName,
    candidateEmail,
    candidatePhone,
    jobTitle,
    department,
    officeLocation,
    companyName,
    templateId,
    templateName,
    documentTitle,
    templateContent,
    documentContent,
    fields,
    uploadedDocuments,
    status = 'pending',
    managerSignatureImage,
    managerName,
    resetSigning = false,
  } = req.body;

  // Check if updating an existing agreement by ID directly (e.g. PUT /api/agreements/:id)
  let agreement = null;
  if (req.params.id && validators.isObjectId(req.params.id)) {
    agreement = await Agreement.findById(req.params.id).select('+uploadedDocuments.data');
  }

  const effectiveTemplateId = templateId || agreement?.templateId;
  validators.ensure(effectiveTemplateId, 'Template ID is required', 'templateId');
  validators.ensure(
    candidateName || candidateId || employeeId || agreement,
    'Recipient information is required',
    'candidateName'
  );

  let resolvedCandidate = null;
  const effectiveCandId = candidateId || agreement?.candidate;
  if (effectiveCandId && validators.isObjectId(effectiveCandId)) {
    resolvedCandidate = await RecruitmentManagement.findById(effectiveCandId);
  }

  let resolvedEmployee = null;
  const effectiveEmpId = employeeId || agreement?.employee;
  if (effectiveEmpId && validators.isObjectId(effectiveEmpId)) {
    resolvedEmployee = await User.findById(effectiveEmpId);
  }

  const cleanName =
    candidateName ||
    agreement?.candidateName ||
    resolvedCandidate?.candidateName ||
    resolvedEmployee?.name ||
    'Recipient';

  const cleanEmail = (
    candidateEmail ||
    agreement?.candidateEmail ||
    resolvedCandidate?.email ||
    resolvedEmployee?.email ||
    ''
  ).trim().toLowerCase();

  const cleanPhone =
    candidatePhone ||
    agreement?.candidatePhone ||
    resolvedCandidate?.phoneNumber ||
    resolvedEmployee?.phone ||
    '';

  const cleanJob =
    jobTitle ||
    agreement?.jobTitle ||
    resolvedCandidate?.candidatePost ||
    resolvedCandidate?.positionAppliedFor ||
    resolvedEmployee?.designation ||
    'Associate';

  const cleanDept =
    department ||
    agreement?.department ||
    resolvedCandidate?.department ||
    resolvedEmployee?.department ||
    (isDepartmentScopedUser(req.user) ? req.user.department : 'General');

  const reportingScope = await getReportingManagerScope(req.user);
  if (reportingScope.isReportingManagerScoped) {
    assertTargetInReportingScope(reportingScope, {
      employeeId: resolvedEmployee?._id || agreement?.employee,
      candidateId: resolvedCandidate?._id || agreement?.candidate,
      templateId: effectiveTemplateId,
    });
  } else {
    if (isSelfScopedUser(req.user)) {
      throw new AppError('Employee-scoped roles cannot modify company agreements', 403, 'FORBIDDEN');
    }
    if (isDepartmentScopedUser(req.user)) {
      if (resolvedEmployee && !isTargetUserInDepartmentScope(req.user, resolvedEmployee)) {
        throw new AppError('You can only manage agreements for employees in your department', 403, 'FORBIDDEN');
      }
      if (resolvedCandidate && resolvedCandidate.department && !isSameDepartment(resolvedCandidate.department, req.user.department)) {
        throw new AppError('You can only manage agreements for candidates in your department', 403, 'FORBIDDEN');
      }
      if (!isSameDepartment(cleanDept, req.user.department)) {
        throw new AppError('You can only manage agreements in your assigned department', 403, 'FORBIDDEN');
      }
    }
  }

  const cleanLoc =
    officeLocation ||
    agreement?.officeLocation ||
    resolvedCandidate?.branch ||
    resolvedEmployee?.branch ||
    'Ahmedabad';

  // If not found by req.params.id, query by candidate or employee + templateId
  if (!agreement) {
    if (resolvedCandidate) {
      agreement = await Agreement.findOne({
        candidate: resolvedCandidate._id,
        templateId: effectiveTemplateId,
      }).select('+uploadedDocuments.data');
    } else if (resolvedEmployee) {
      agreement = await Agreement.findOne({
        employee: resolvedEmployee._id,
        templateId: effectiveTemplateId,
      }).select('+uploadedDocuments.data');
    }
  }

  const signingToken = agreement?.signingToken || crypto.randomUUID();

  if (agreement) {
    if (effectiveTemplateId) agreement.templateId = effectiveTemplateId;
    agreement.candidateName = cleanName;
    agreement.candidateEmail = cleanEmail;
    agreement.candidatePhone = cleanPhone;
    agreement.jobTitle = cleanJob;
    agreement.department = cleanDept;
    agreement.officeLocation = cleanLoc;
    agreement.companyName = companyName || agreement.companyName || 'Vahlay Consulting Inc.';
    agreement.templateName = templateName || agreement.templateName || effectiveTemplateId;
    agreement.documentTitle = documentTitle || agreement.documentTitle || agreement.templateName;
    if (templateContent !== undefined) agreement.templateContent = templateContent;
    if (documentContent !== undefined) agreement.documentContent = documentContent;
    if (fields) agreement.fields = fields;
    agreement.recipientType = recipientType;
    if (uploadedDocuments !== undefined) {
      const existingDataById = new Map(
        (agreement.uploadedDocuments || [])
          .filter((d) => d && d.id && d.data)
          .map((d) => [String(d.id), d.data])
      );
      agreement.uploadedDocuments = (Array.isArray(uploadedDocuments) ? uploadedDocuments : []).map((doc) => {
        const clean = { ...(doc || {}) };
        delete clean.pendingFile;
        if (!clean.data && clean.id && existingDataById.has(String(clean.id))) {
          clean.data = existingDataById.get(String(clean.id));
        }
        return clean;
      });
    }

    if (resetSigning || req.body.resetStatus === 'pending') {
      agreement.status = 'pending';
      agreement.candidateHasSigned = false;
      agreement.signedAt = null;
      agreement.signedIp = '';
      agreement.signedUserAgent = '';
      agreement.candidateSignatureImage = '';
      agreement.questionAnswers = {};
    } else if (
      agreement.status === 'signed' ||
      agreement.candidateHasSigned ||
      (agreement.signedAt && agreement.candidateSignatureImage)
    ) {
      // PRESERVE SIGNED STATUS: Do not accidentally downgrade an executed agreement to pending on edit/save!
      agreement.status = 'signed';
      agreement.candidateHasSigned = true;
    } else if (status) {
      agreement.status = status;
    }

    if (managerSignatureImage !== undefined) agreement.managerSignatureImage = managerSignatureImage;
    if (managerName !== undefined) agreement.managerName = managerName;
    if (!agreement.candidate && effectiveCandId && validators.isObjectId(effectiveCandId)) {
      agreement.candidate = effectiveCandId;
    }
    if (!agreement.employee && effectiveEmpId && validators.isObjectId(effectiveEmpId)) {
      agreement.employee = effectiveEmpId;
    }
    agreement.updatedBy = req.user?._id;
    await agreement.save();
  } else {
    agreement = await Agreement.create({
      candidate: resolvedCandidate?._id || (effectiveCandId && validators.isObjectId(effectiveCandId) ? effectiveCandId : null),
      employee: resolvedEmployee?._id || (effectiveEmpId && validators.isObjectId(effectiveEmpId) ? effectiveEmpId : null),
      recipientType,
      candidateName: cleanName,
      candidateEmail: cleanEmail,
      candidatePhone: cleanPhone,
      jobTitle: cleanJob,
      department: cleanDept,
      officeLocation: cleanLoc,
      companyName: companyName || 'Vahlay Consulting Inc.',
      templateId: effectiveTemplateId,
      templateName: templateName || effectiveTemplateId,
      documentTitle: documentTitle || templateName || effectiveTemplateId,
      templateContent: templateContent || '',
      documentContent: documentContent || '',
      fields: fields || {},
      uploadedDocuments: (Array.isArray(uploadedDocuments) ? uploadedDocuments : []).map((doc) => {
        const clean = { ...(doc || {}) };
        delete clean.pendingFile;
        return clean;
      }),
      status: status || 'pending',
      signingToken,
      managerSignatureImage: managerSignatureImage || '',
      managerName: managerName || 'Harshad Prajapati (HR/Manger)',
      createdBy: req.user?._id,
      updatedBy: req.user?._id,
      assignedAt: new Date(),
    });
  }

  await writeAuditLog(req, 'agreement.saved', 'Agreement', agreement._id, {
    templateId,
    status: agreement.status,
    candidateName: cleanName,
  });

  const signingUrl = resolveAgreementSigningUrl(req, agreement._id);

  let emailSent = false;
  let emailError = '';

  // SEND WAY: Dispatches official agreement notification to candidate/employee email via SMTP
  if (agreement.status === 'pending' && cleanEmail) {
    try {
      const mailResult = await sendAgreementDispatchEmail({
        agreement,
        signingUrl,
      });

      if (mailResult.ok) {
        emailSent = true;
        agreement.emailDelivery = {
          sent: true,
          sentAt: new Date(),
          messageId: mailResult.messageId,
          error: '',
        };
        await agreement.save();
      } else {
        emailError = mailResult.error || 'Failed to dispatch email';
        agreement.emailDelivery = {
          sent: false,
          error: emailError,
        };
        await agreement.save();
      }
    } catch (mailErr) {
      emailError = mailErr.message || 'SMTP exception';
      agreement.emailDelivery = {
        sent: false,
        error: emailError,
      };
      await agreement.save();
    }
  }

  res.status(200).json({
    message: agreement.status === 'draft' ? 'Agreement draft saved' : 'Agreement dispatched for candidate signature',
    agreement: stripAgreementBinaryFields(agreement),
    signingUrl,
    emailSent,
    emailError,
  });
});

const createAndDispatchAgreementPack = asyncHandler(async (req, res) => {
  const {
    candidateId,
    employeeId,
    recipientType = employeeId ? 'employee' : 'candidate',
    candidateName,
    candidateEmail,
    candidatePhone,
    jobTitle,
    department,
    officeLocation,
    companyName,
    managerSignatureImage,
    managerName,
    steps = [],
  } = req.body;

  validators.ensure(Array.isArray(steps) && steps.length === 3, 'Pack must include 3 agreement steps (offer, nda, salary)', 'steps');
  validators.ensure(candidateName || candidateId || employeeId, 'Recipient information is required', 'candidateName');

  let resolvedCandidate = null;
  if (candidateId && validators.isObjectId(candidateId)) {
    resolvedCandidate = await RecruitmentManagement.findById(candidateId);
  }
  let resolvedEmployee = null;
  if (employeeId && validators.isObjectId(employeeId)) {
    resolvedEmployee = await User.findById(employeeId);
  }

  const cleanName = candidateName || resolvedCandidate?.candidateName || resolvedEmployee?.name || 'Recipient';
  const cleanEmail = (candidateEmail || resolvedCandidate?.email || resolvedEmployee?.email || '').trim().toLowerCase();
  const cleanPhone = candidatePhone || resolvedCandidate?.phoneNumber || resolvedEmployee?.phone || '';
  const cleanJob = jobTitle || resolvedCandidate?.candidatePost || resolvedCandidate?.positionAppliedFor || resolvedEmployee?.designation || 'Associate';
  const cleanDept = department || resolvedCandidate?.department || resolvedEmployee?.department || (isDepartmentScopedUser(req.user) ? req.user.department : 'General');
  const cleanLoc = officeLocation || resolvedCandidate?.branch || resolvedEmployee?.branch || 'Ahmedabad';

  const reportingScope = await getReportingManagerScope(req.user);
  for (const step of steps) {
    const stepTemplateId = String(step?.templateId || '').trim();
    validators.ensure(stepTemplateId, 'Each pack step requires a templateId', 'steps');
    if (reportingScope.isReportingManagerScoped) {
      assertTargetInReportingScope(reportingScope, {
        employeeId: resolvedEmployee?._id,
        candidateId: resolvedCandidate?._id,
        templateId: stepTemplateId,
      });
    } else {
      if (isSelfScopedUser(req.user)) {
        throw new AppError('Employee-scoped roles cannot modify company agreements', 403, 'FORBIDDEN');
      }
      if (isDepartmentScopedUser(req.user)) {
        if (resolvedEmployee && !isTargetUserInDepartmentScope(req.user, resolvedEmployee)) {
          throw new AppError('You can only manage agreements for employees in your department', 403, 'FORBIDDEN');
        }
        if (resolvedCandidate && resolvedCandidate.department && !isSameDepartment(resolvedCandidate.department, req.user.department)) {
          throw new AppError('You can only manage agreements for candidates in your department', 403, 'FORBIDDEN');
        }
        if (!isSameDepartment(cleanDept, req.user.department)) {
          throw new AppError('You can only manage agreements in your assigned department', 403, 'FORBIDDEN');
        }
      }
    }
  }

  const packGroupId = `pack_${crypto.randomUUID()}`;
  const savedAgreements = [];

  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx];
    const stepTemplateId = String(step.templateId).trim();
    let ag = null;
    if (resolvedCandidate) {
      ag = await Agreement.findOne({ candidate: resolvedCandidate._id, templateId: stepTemplateId });
    } else if (resolvedEmployee) {
      ag = await Agreement.findOne({ employee: resolvedEmployee._id, templateId: stepTemplateId });
    }

    const signingToken = ag?.signingToken || crypto.randomUUID();
    if (ag) {
      ag.candidateName = cleanName;
      ag.candidateEmail = cleanEmail;
      ag.candidatePhone = cleanPhone;
      ag.jobTitle = cleanJob;
      ag.department = cleanDept;
      ag.officeLocation = cleanLoc;
      ag.companyName = companyName || 'Vahlay Consulting Inc.';
      ag.templateName = step.templateName || stepTemplateId;
      ag.documentTitle = step.documentTitle || step.templateName || stepTemplateId;
      ag.templateContent = step.templateContent || ag.templateContent || '';
      ag.documentContent = step.documentContent || ag.documentContent || '';
      ag.fields = step.fields || {};
      ag.managerName = managerName || 'Harshad Prajapati (HR/Manger)';
      ag.managerSignatureImage = managerSignatureImage || ag.managerSignatureImage || '';
      ag.packGroupId = packGroupId;
      ag.packOrder = idx + 1;
      ag.updatedBy = req.user?._id;
      if (!ag.candidateHasSigned) {
        ag.status = 'pending';
      }
      await ag.save();
    } else {
      ag = await Agreement.create({
        candidate: resolvedCandidate?._id || null,
        employee: resolvedEmployee?._id || null,
        recipientType: resolvedEmployee ? 'employee' : recipientType,
        candidateName: cleanName,
        candidateEmail: cleanEmail,
        candidatePhone: cleanPhone,
        jobTitle: cleanJob,
        department: cleanDept,
        officeLocation: cleanLoc,
        companyName: companyName || 'Vahlay Consulting Inc.',
        templateId: stepTemplateId,
        templateName: step.templateName || stepTemplateId,
        documentTitle: step.documentTitle || step.templateName || stepTemplateId,
        templateContent: step.templateContent || '',
        documentContent: step.documentContent || '',
        fields: step.fields || {},
        status: 'pending',
        signingToken,
        packGroupId,
        packOrder: idx + 1,
        managerName: managerName || 'Harshad Prajapati (HR/Manger)',
        managerSignatureImage: managerSignatureImage || '',
        createdBy: req.user?._id,
        updatedBy: req.user?._id,
        assignedAt: new Date(),
      });
    }
    savedAgreements.push(ag);
  }

  const firstPending = savedAgreements.find((a) => !a.candidateHasSigned && a.status !== 'signed') || savedAgreements[0];
  const signingUrl = resolveAgreementSigningUrl(req, firstPending._id);

  let emailSent = false;
  let emailError = '';
  if (cleanEmail) {
    try {
      const mailResult = await sendAgreementPackDispatchEmail({
        agreements: savedAgreements,
        signingUrl,
      });
      emailSent = Boolean(mailResult?.ok);
      emailError = mailResult?.ok ? '' : mailResult?.error || 'Failed to dispatch pack email';
      for (const ag of savedAgreements) {
        ag.emailDelivery = {
          sent: emailSent,
          sentAt: emailSent ? new Date() : undefined,
          messageId: mailResult?.messageId || '',
          error: emailError,
        };
        await ag.save();
      }
    } catch (mailErr) {
      emailError = mailErr.message || 'SMTP exception';
    }
  }

  await writeAuditLog(req, 'agreement_pack.dispatched', 'Agreement', firstPending._id, {
    packGroupId,
    candidateName: cleanName,
    steps: savedAgreements.map((a) => a.templateId),
  });

  res.status(200).json({
    message: '3-Level Onboarding Agreement Pack dispatched in one email',
    packGroupId,
    agreements: savedAgreements.map(stripAgreementBinaryFields),
    signingUrl,
    emailSent,
    emailError,
  });
});

const signAgreement = asyncHandler(async (req, res) => {
  const identifier = String(req.params.id || '').trim();
  const { candidateSignatureImage, questionAnswers, termsAccepted } = req.body;

  validators.ensure(candidateSignatureImage, 'Signature is required to sign agreement', 'candidateSignatureImage');
  validators.ensure(termsAccepted, 'You must accept the terms to complete signing', 'termsAccepted');

  let agreement = null;
  if (validators.isObjectId(identifier)) {
    agreement = await Agreement.findById(identifier);
  }
  if (!agreement) {
    agreement = await Agreement.findOne({ signingToken: identifier });
  }

  if (!agreement) {
    throw new AppError('Agreement not found or invalid link', 404, 'AGREEMENT_NOT_FOUND');
  }

  if (agreement.status === 'signed' || agreement.candidateHasSigned) {
    throw new AppError('This agreement has already been signed and legally verified.', 400, 'AGREEMENT_ALREADY_SIGNED');
  }

  agreement.candidateSignatureImage = candidateSignatureImage;
  agreement.questionAnswers = questionAnswers || {};
  agreement.candidateHasSigned = true;
  agreement.status = 'signed';
  agreement.signedAt = new Date();
  agreement.signedIp = req.ip || req.headers['x-forwarded-for'] || '';
  agreement.signedUserAgent = req.headers['user-agent'] || '';
  await agreement.save();

  // If linked to candidate in RecruitmentManagement, record milestone note and enter 8-day training
  let enteredTraining = false;
  if (agreement.candidate) {
    try {
      const candidateRecord = await RecruitmentManagement.findById(agreement.candidate);
      if (candidateRecord) {
        if (!candidateRecord.stageNotes) candidateRecord.stageNotes = {};
        candidateRecord.stageNotes[`agreement_${agreement.templateId}`] = {
          title: agreement.documentTitle,
          signedAt: agreement.signedAt,
          verified: true,
        };
        candidateRecord.markModified('stageNotes');

        if (
          !isTrainingStageOrStatus(candidateRecord) &&
          !isProbationOrJoinedStatus(candidateRecord) &&
          !isDroppedOrTerminalStatus(candidateRecord)
        ) {
          candidateRecord.stage = 'Training Candidates';
          candidateRecord.status = 'In Training';
          candidateRecord.trainingStatus = 'Ongoing';
          if (!candidateRecord.trainingStartDate) {
            candidateRecord.trainingStartDate = new Date();
          }
          const traineeUser = await ensureTraineeUserForCandidate(candidateRecord);
          if (traineeUser?._id) {
            candidateRecord.convertedUserId = traineeUser._id;
          }
          enteredTraining = true;
        }

        await candidateRecord.save();
      }
    } catch (candErr) {
      console.warn('Could not update candidate stageNotes on agreement sign:', candErr);
    }
  }

  // RECEIVE WAY: Dispatches confirmation copy to recipient and alert to HR via BullMQ / SMTP
  try {
    const job1 = await addEmailJob('send-agreement-email', { type: 'signed_recipient', payload: { agreement } });
    const job2 = await addEmailJob('send-agreement-email', { type: 'signed_hr', payload: { agreement } });

    if (!job1 || !job2) {
      const [recipRes, hrRes] = await Promise.all([
        sendAgreementSignedConfirmationToRecipient({ agreement }),
        sendAgreementSignedAlertToHR({ agreement }),
      ]);

      agreement.signedConfirmationDelivery = {
        sentToRecipient: recipRes?.ok || false,
        sentToRecipientAt: recipRes?.ok ? new Date() : null,
        sentToAdmin: hrRes?.ok || false,
        sentToAdminAt: hrRes?.ok ? new Date() : null,
      };
      await agreement.save();
    }
  } catch (mailErr) {
    console.warn('Could not send agreement sign confirmation emails:', mailErr.message);
  }

  await dispatchToActiveRoles(['admin', 'super admin', 'hr'], {
    title: `Agreement Signed: ${agreement.candidateName}`,
    message: `${agreement.candidateName} has digitally signed "${agreement.documentTitle}".`,
    type: 'success',
    link: `/manage-interviews`,
    metadata: { agreementId: agreement._id, templateId: agreement.templateId },
  });

  let nextAgreement = null;
  if (agreement.packGroupId) {
    const nextAg = await Agreement.findOne({
      packGroupId: agreement.packGroupId,
      packOrder: { $gt: agreement.packOrder || 0 },
      candidateHasSigned: { $ne: true },
      status: { $ne: 'signed' },
    })
      .sort({ packOrder: 1 })
      .select('_id signingToken templateId documentTitle templateName packOrder')
      .lean();
    if (nextAg) {
      nextAgreement = {
        _id: nextAg._id,
        signingToken: nextAg.signingToken,
        templateId: nextAg.templateId,
        documentTitle: nextAg.documentTitle || nextAg.templateName || nextAg.templateId,
        packOrder: nextAg.packOrder,
      };
    }
  }

  res.json({
    message: enteredTraining
      ? 'Agreement signed and verified successfully. Your 8-day training has started and ERP access is now active.'
      : 'Agreement signed and verified successfully',
    enteredTraining,
    nextAgreement,
    agreement: {
      _id: agreement._id,
      status: agreement.status,
      signedAt: agreement.signedAt,
      candidateHasSigned: agreement.candidateHasSigned,
      candidateName: agreement.candidateName,
      documentTitle: agreement.documentTitle,
    },
  });
});

const resendAgreementEmail = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'agreementId');
  const agreement = await Agreement.findById(req.params.id);

  if (!agreement) {
    throw new AppError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  const reportingScope = await getReportingManagerScope(req.user);
  if (reportingScope.isReportingManagerScoped) {
    assertTargetInReportingScope(reportingScope, {
      employeeId: agreement.employee?._id || agreement.employee,
      candidateId: agreement.candidate?._id || agreement.candidate,
      templateId: agreement.templateId,
    });
  } else {
    assertAgreementInDepartmentScope(req.user, agreement);
  }

  const cleanEmail = String(agreement.candidateEmail || '').trim();
  if (!cleanEmail) {
    throw new AppError('Candidate email address is missing for this agreement.', 400, 'EMAIL_REQUIRED');
  }

  const signingUrl = resolveAgreementSigningUrl(req, agreement._id);

  const mailResult = await sendAgreementDispatchEmail({
    agreement,
    signingUrl,
  });

  if (mailResult.ok) {
    agreement.emailDelivery = {
      sent: true,
      sentAt: new Date(),
      messageId: mailResult.messageId,
      error: '',
    };
    await agreement.save();

    await writeAuditLog(req, 'agreement.email_resent', 'Agreement', agreement._id, {
      recipientEmail: agreement.candidateEmail,
      messageId: mailResult.messageId,
    });

    res.json({
      message: `Agreement email resent successfully via SMTP to ${agreement.candidateEmail}`,
      agreement,
      emailSent: true,
    });
  } else {
    agreement.emailDelivery = {
      sent: false,
      error: mailResult.error || 'Failed to resend email',
    };
    await agreement.save();

    throw new AppError(`SMTP delivery failed: ${mailResult.error || 'Unknown error'}`, 502, 'SMTP_DELIVERY_FAILED');
  }
});

const deleteAgreement = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'agreementId');
  const agreement = await Agreement.findById(req.params.id);

  if (!agreement) {
    throw new AppError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  const reportingScope = await getReportingManagerScope(req.user);
  if (reportingScope.isReportingManagerScoped) {
    assertTargetInReportingScope(reportingScope, {
      employeeId: agreement.employee?._id || agreement.employee,
      candidateId: agreement.candidate?._id || agreement.candidate,
      templateId: agreement.templateId,
    });
  } else {
    assertAgreementInDepartmentScope(req.user, agreement);
  }

  await agreement.deleteOne();

  await writeAuditLog(req, 'agreement.deleted', 'Agreement', req.params.id, {
    templateId: agreement.templateId,
    candidateName: agreement.candidateName,
  });

  res.json({ message: 'Agreement deleted successfully' });
});

const uploadAgreementDoc = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    throw new AppError('No file uploaded', 400, 'FILE_REQUIRED');
  }

  const formatSize = (bytes) => {
    if (!bytes || isNaN(bytes)) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  // Pre-joining portal upload: saves directly onto RecruitmentManagement.preJoiningData[fieldName]
  if (req.preJoiningAuth?.sub) {
    const candidateId = validators.objectId(req.preJoiningAuth.sub, 'candidateId');
    const fieldName = String(req.body?.fieldName || req.query?.fieldName || '').trim();
    if (!PREJOINING_DOC_FIELDS.has(fieldName)) {
      throw new AppError('Valid pre-joining document fieldName is required', 400, 'INVALID_FIELD_NAME');
    }

    const fileUrl = `/api/agreements/pre-joining/doc/${candidateId}/${fieldName}`;
    const storedSubDoc = {
      fileName: req.file.originalname,
      fileUrl,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      data: req.file.buffer,
      uploadedAt: new Date(),
    };

    const updated = await RecruitmentManagement.findByIdAndUpdate(
      candidateId,
      { $set: { [`preJoiningData.${fieldName}`]: storedSubDoc } },
      { returnDocument: 'after' }
    );
    if (!updated) {
      throw new AppError('Candidate record not found', 404, 'CANDIDATE_NOT_FOUND');
    }

    return res.status(201).json({
      id: fieldName,
      name: req.file.originalname,
      fileName: req.file.originalname,
      title: req.file.originalname,
      mimeType: req.file.mimetype,
      size: formatSize(req.file.size),
      bytes: req.file.size,
      fileSize: req.file.size,
      fileUrl,
      url: fileUrl,
      downloadUrl: fileUrl,
      uploadedAt: storedSubDoc.uploadedAt.toISOString(),
    });
  }

  // Agreement Studio upload: saves directly onto Agreement.uploadedDocuments
  const agreementId = req.body?.agreementId || req.query?.agreementId;
  validators.objectId(agreementId, 'agreementId');
  const agreement = await Agreement.findById(agreementId);
  if (!agreement) {
    throw new AppError('Agreement record not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  assertAgreementInDepartmentScope(req.user, agreement);

  const docId = crypto.randomUUID();
  const docPublicUrl = `/api/agreements/public/${agreement._id}/documents/${docId}`;
  const docEntry = {
    id: docId,
    name: req.file.originalname,
    fileName: req.file.originalname,
    title: req.file.originalname,
    size: formatSize(req.file.size),
    bytes: req.file.size,
    fileSize: req.file.size,
    mimeType: req.file.mimetype,
    url: docPublicUrl,
    fileUrl: docPublicUrl,
    downloadUrl: docPublicUrl,
    data: req.file.buffer,
    uploadedAt: new Date(),
  };

  agreement.uploadedDocuments = [...(agreement.uploadedDocuments || []), docEntry];
  agreement.updatedBy = req.user?._id;
  await agreement.save();

  res.status(201).json({
    id: docId,
    name: docEntry.name,
    fileName: docEntry.fileName,
    title: docEntry.title,
    mimeType: docEntry.mimeType,
    size: docEntry.size,
    bytes: docEntry.bytes,
    fileSize: docEntry.fileSize,
    fileUrl: docEntry.fileUrl,
    url: docEntry.url,
    downloadUrl: docEntry.downloadUrl,
    uploadedAt: docEntry.uploadedAt.toISOString(),
  });
});

const findAndSendAgreementDoc = async (agreementQuery, docId, res) => {
  const agreement = await Agreement.findOne(agreementQuery).select('+uploadedDocuments.data').lean();
  if (!agreement) {
    throw new AppError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  }
  const doc = (agreement.uploadedDocuments || []).find((d) => String(d.id || d._id) === String(docId));
  if (!doc || !doc.data) {
    throw new AppError('Attached document not found in database', 404, 'DOCUMENT_NOT_FOUND');
  }
  if (!sendStoredFile(res, { data: doc.data, mimeType: doc.mimeType, originalName: doc.fileName || doc.name }, { fallbackName: 'agreement-document' })) {
    throw new AppError('Attached document data is unavailable', 404, 'FILE_NOT_FOUND');
  }
};

const downloadAgreementDoc = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'agreementId');
  const scopeMeta = await Agreement.findById(req.params.id)
    .populate('employee', 'department')
    .select('department fields employee')
    .lean();
  if (!scopeMeta) throw new AppError('Agreement not found', 404, 'AGREEMENT_NOT_FOUND');
  assertAgreementInDepartmentScope(req.user, scopeMeta);
  await findAndSendAgreementDoc({ _id: req.params.id }, req.params.docId, res);
});

const downloadPublicAgreementDoc = asyncHandler(async (req, res) => {
  const identifier = String(req.params.id || '').trim();
  const query = validators.isObjectId(identifier) ? { _id: identifier } : { signingToken: identifier };
  await findAndSendAgreementDoc(query, req.params.docId, res);
});

const downloadPreJoiningDoc = asyncHandler(async (req, res, next) => {
  const { candidateId, fieldName } = req.params;
  validators.objectId(candidateId, 'candidateId');
  if (!PREJOINING_DOC_FIELDS.has(fieldName)) {
    throw new AppError('Invalid document field name', 400, 'INVALID_FIELD_NAME');
  }

  let authorized = false;
  const authHeader = String(req.headers?.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = String(req.query?.token || '').trim();
  if (bearerToken || queryToken) {
    try {
      const payload = verifyPreJoiningToken(req, candidateId);
      if (payload?.sub) authorized = true;
    } catch {
      // Fall through to standard ERP user session verification
    }
  }

  if (!authorized) {
    const { protect, authorizeAccess } = require('../middleware/authMiddleware');
    await new Promise((resolve, reject) => {
      protect(req, res, (err) => (err ? reject(err) : resolve()));
    });
    await new Promise((resolve, reject) => {
      authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.read'] })(
        req,
        res,
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  const candidate = await RecruitmentManagement.findById(candidateId)
    .select(`+preJoiningData.${fieldName}.data`)
    .lean();
  if (!candidate) {
    throw new AppError('Candidate record not found', 404, 'CANDIDATE_NOT_FOUND');
  }
  if (req.user && (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && candidate.department && !isSameDepartment(candidate.department, req.user.department)))) {
    throw new AppError('You do not have permission to view this candidate document', 403, 'FORBIDDEN');
  }

  const doc = candidate.preJoiningData?.[fieldName];
  if (!doc || !doc.data) {
    throw new AppError('Pre-joining document not found in database', 404, 'DOCUMENT_NOT_FOUND');
  }
  if (!sendStoredFile(res, { data: doc.data, mimeType: doc.mimeType, originalName: doc.fileName }, { fallbackName: fieldName })) {
    throw new AppError('Pre-joining document data is unavailable', 404, 'FILE_NOT_FOUND');
  }
  if (next) return undefined;
});

const getAgreementStats = asyncHandler(async (req, res) => {
  const reportingScope = await getReportingManagerScope(req.user);
  const scopeFilter = reportingScope.isReportingManagerScoped
    ? buildReportingScopeClause(reportingScope)
    : agreementDepartmentFilter(req.user);
  const [total, signed, pending, draft] = await Promise.all([
    Agreement.countDocuments(scopeFilter),
    Agreement.countDocuments({ ...scopeFilter, status: 'signed' }),
    Agreement.countDocuments({ ...scopeFilter, status: 'pending' }),
    Agreement.countDocuments({ ...scopeFilter, status: 'draft' }),
  ]);

  res.json({
    total,
    signed,
    pending,
    draft,
  });
});

const buildPreJoiningCandidatePayload = (candidate) => ({
  _id: candidate._id,
  candidateName: candidate.candidateName,
  email: candidate.email,
  phoneNumber: candidate.phoneNumber,
  candidatePost: candidate.candidatePost || candidate.positionAppliedFor || 'Associate',
  branch: candidate.branch || 'Ahmedabad',
  department: candidate.department || 'Operations',
  gender: candidate.gender,
  maritalStatus: candidate.maritalStatus,
  candidateDOB: candidate.candidateDOB,
  address: candidate.address,
  currentLocation: candidate.currentLocation,
  course: candidate.course,
  college: candidate.college,
  candidateType: candidate.candidateType,
  experience: candidate.experience,
  preJoiningStatus: candidate.preJoiningStatus || 'pending',
  preJoiningCompletedAt: candidate.preJoiningCompletedAt,
  preJoiningData: candidate.preJoiningData || {},
});

const verifyPreJoiningToken = (req, expectedCandidateId = null) => {
  const authHeader = String(req.headers?.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearerToken || String(req.body?.preJoiningToken || req.query?.token || '').trim();
  if (!token) {
    throw new AppError('Please sign in with your assessment ID and password to access the pre-joining form.', 401, 'PRE_JOINING_AUTH_REQUIRED');
  }
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (!payload || payload.purpose !== 'pre-joining' || !payload.sub) {
      throw new AppError('Invalid pre-joining session. Please sign in again.', 401, 'PRE_JOINING_AUTH_REQUIRED');
    }
    if (expectedCandidateId && String(payload.sub) !== String(expectedCandidateId)) {
      throw new AppError('Your assessment credentials do not match this pre-joining link.', 403, 'PRE_JOINING_FORBIDDEN');
    }
    return payload;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Your pre-joining session has expired. Please sign in again with your assessment credentials.', 401, 'PRE_JOINING_AUTH_REQUIRED');
  }
};

const requirePreJoiningAuth = (req, _res, next) => {
  req.preJoiningAuth = verifyPreJoiningToken(req);
  next();
};

const loginPublicPreJoining = asyncHandler(async (req, res) => {
  const rawIdentifier = String(req.body?.identifier || req.body?.email || '').trim();
  const password = String(req.body?.password || '').trim();
  const candidateId = req.body?.candidateId ? String(req.body.candidateId).trim() : '';

  if (!rawIdentifier || !password) {
    throw new AppError('Please enter both your Assessment ID / Email and Password.', 400, 'CREDENTIALS_REQUIRED');
  }

  const orQueries = [
    { email: rawIdentifier.toLowerCase() },
    { candidateCode: rawIdentifier.toUpperCase() },
  ];
  const digits = rawIdentifier.replace(/\D/g, '');
  if (digits.length >= 7) {
    orQueries.push({ mobileNumber: new RegExp(`${digits}$`) });
  }

  const matchingCandidates = await AssessmentCandidate.find({ $or: orQueries }).sort({ updatedAt: -1 });
  if (!matchingCandidates.length) {
    throw new AppError('Invalid Assessment ID/Email or Password.', 401, 'INVALID_CREDENTIALS');
  }

  let assessmentCandidate = null;
  for (const cand of matchingCandidates) {
    if (!cand.password) continue;
    const ok = await bcrypt.compare(password, cand.password).catch(() => false);
    if (ok) {
      assessmentCandidate = cand;
      break;
    }
  }
  if (!assessmentCandidate) {
    throw new AppError('Invalid Assessment ID/Email or Password.', 401, 'INVALID_CREDENTIALS');
  }

  let recruitmentCandidate = null;
  if (candidateId) {
    validators.objectId(candidateId, 'candidateId');
    recruitmentCandidate = await RecruitmentManagement.findById(candidateId).lean();
    if (!recruitmentCandidate) {
      throw new AppError('Pre-joining record not found or link has expired.', 404, 'CANDIDATE_NOT_FOUND');
    }
    const matchesInterview = assessmentCandidate.interviewId && String(assessmentCandidate.interviewId) === String(recruitmentCandidate._id);
    const matchesEmail = assessmentCandidate.email && recruitmentCandidate.email && assessmentCandidate.email.toLowerCase() === recruitmentCandidate.email.toLowerCase();
    const matchesCode = assessmentCandidate.candidateCode && recruitmentCandidate.candidateCode && assessmentCandidate.candidateCode.toUpperCase() === recruitmentCandidate.candidateCode.toUpperCase();
    if (!matchesInterview && !matchesEmail && !matchesCode) {
      throw new AppError('These assessment credentials do not match this pre-joining invitation.', 403, 'PRE_JOINING_FORBIDDEN');
    }
  } else {
    const recOr = [];
    if (assessmentCandidate.interviewId) recOr.push({ _id: assessmentCandidate.interviewId });
    if (assessmentCandidate.email) recOr.push({ email: new RegExp(`^${escapeRegex(assessmentCandidate.email)}$`, 'i') });
    if (assessmentCandidate.candidateCode) recOr.push({ candidateCode: assessmentCandidate.candidateCode });
    if (recOr.length) {
      recruitmentCandidate = await RecruitmentManagement.findOne({ $or: recOr }).sort({ updatedAt: -1 }).lean();
    }
    if (!recruitmentCandidate) {
      throw new AppError('No pre-joining invitation found for your assessment account yet.', 404, 'CANDIDATE_NOT_FOUND');
    }
  }

  const token = jwt.sign(
    {
      sub: String(recruitmentCandidate._id),
      assessmentId: String(assessmentCandidate._id),
      purpose: 'pre-joining',
    },
    env.jwtSecret,
    { expiresIn: '4h' },
  );

  res.json({
    token,
    candidate: buildPreJoiningCandidatePayload(recruitmentCandidate),
  });
});

const getPublicPreJoiningCandidate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  validators.objectId(id, 'candidateId');
  verifyPreJoiningToken(req, id);
  const candidate = await RecruitmentManagement.findById(id).lean();

  if (!candidate) {
    throw new AppError('Candidate record not found or link has expired', 404, 'CANDIDATE_NOT_FOUND');
  }

  res.json(buildPreJoiningCandidatePayload(candidate));
});

const sanitizeUploadedDoc = (doc, existingDoc = null) => {
  if (!doc || typeof doc !== 'object') return null;
  const fileUrl = String(doc.fileUrl || '').trim();
  const fileName = String(doc.fileName || '').trim();
  if (!fileUrl && !fileName) return null;
  const existingData = existingDoc?.data || null;
  return {
    fileName,
    fileUrl,
    mimeType: String(doc.mimeType || existingDoc?.mimeType || '').trim(),
    fileSize: Number.isFinite(Number(doc.fileSize)) ? Number(doc.fileSize) : (existingDoc?.fileSize || 0),
    ...(existingData ? { data: existingData } : {}),
    uploadedAt: doc.uploadedAt ? new Date(doc.uploadedAt) : (existingDoc?.uploadedAt || new Date()),
  };
};

const submitPublicPreJoiningForm = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const authPayload = verifyPreJoiningToken(req, id || null);
  const resolvedCandidateId = id || authPayload.sub;
  const {
    firstName,
    lastName,
    candidateName,
    email,
    phoneNumber,
    candidateDOB,
    panNumber,
    currentAddress,
    sameAsCurrent,
    permanentAddress,
    citizenship,
    religion,
    bloodGroup,
    hasMedicalCondition,
    medicalConditionDetails,
    requiresEmergencyTreatment,
    emergencyTreatmentDetails,
    emergencyContactName,
    emergencyContactRelation,
    emergencyContactPhone,
    positionApplyingFor,
    preferredJoiningDate,
    branch,
    isFirstJob,
    preferredShift,
    workUnderPressure,
    experienceInUsCanada,
    whyInterested,
    fresherTermsChecked,
    experiencedTermsChecked,
    noPreviousDoc,
    previousCompanyDoc,
    typeOfExit,
    lastWorkingDate,
    reasonForExit,
    aadhaarFrontDoc,
    aadhaarBackDoc,
    panDoc,
    resumeDoc,
    termsAccepted,
    policiesAccepted,
    acceptedPoliciesCount,
    acceptedPolicyIds,
  } = req.body;

  const docDataSelect = '+preJoiningData.aadhaarFrontDoc.data +preJoiningData.aadhaarBackDoc.data +preJoiningData.panDoc.data +preJoiningData.previousCompanyDoc.data +preJoiningData.resumeDoc.data';
  let candidate = null;
  if (resolvedCandidateId) {
    validators.objectId(resolvedCandidateId, 'candidateId');
    candidate = await RecruitmentManagement.findById(resolvedCandidateId).select(docDataSelect);
    if (!candidate) {
      throw new AppError('Candidate record not found', 404, 'CANDIDATE_NOT_FOUND');
    }
  } else {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new AppError('A valid email address is required to submit the pre-joining form', 400, 'EMAIL_REQUIRED');
    }
    const fallbackName = [firstName, lastName].filter(Boolean).join(' ').trim() || String(candidateName || '').trim();
    if (!fallbackName) {
      throw new AppError('Candidate full name is required', 400, 'NAME_REQUIRED');
    }

    candidate = await RecruitmentManagement.findOne({ email: cleanEmail }).select(docDataSelect);
    if (!candidate) {
      candidate = new RecruitmentManagement({
        candidateName: fallbackName,
        email: cleanEmail,
        phoneNumber: String(phoneNumber || '').trim(),
        status: 'Selected',
        stage: 'Interview Candidate Updates',
      });
    }
  }

  const existingPre = candidate.preJoiningData || {};

  const resolvedName =
    [firstName, lastName].filter(Boolean).join(' ').trim() ||
    String(candidateName || '').trim() ||
    candidate.candidateName;
  const resolvedEmail = String(email || candidate.email || '').trim().toLowerCase();
  const resolvedPhone = String(phoneNumber || candidate.phoneNumber || '').trim();
  const resolvedBranch = String(branch || candidate.branch || 'Ahmedabad').trim();
  const resolvedPosition = String(
    positionApplyingFor || candidate.candidatePost || candidate.positionAppliedFor || 'Associate'
  ).trim();
  const resolvedPolicyIds = Array.isArray(acceptedPolicyIds)
    ? acceptedPolicyIds.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 12)
    : [];
  const resolvedPolicyCount =
    resolvedPolicyIds.length > 0
      ? resolvedPolicyIds.length
      : Number(acceptedPoliciesCount || (policiesAccepted ? 12 : 0));

  const cleanPanNumber = String(panNumber || existingPre.panNumber || '').trim().toUpperCase();
  if (cleanPanNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPanNumber)) {
    throw new AppError(
      'Please enter a valid 10-character PAN Card number (e.g. ABCDE1234F)',
      400,
      'INVALID_PAN_NUMBER'
    );
  }

  const cleanMedicalDetails =
    hasMedicalCondition === 'Yes' ? String(medicalConditionDetails || '').trim() : '';
  const cleanEmergencyDetails =
    requiresEmergencyTreatment === 'Yes' ? String(emergencyTreatmentDetails || '').trim() : '';
  if (hasMedicalCondition === 'Yes' && !cleanMedicalDetails) {
    throw new AppError(
      'Please mention the medical condition or disease',
      400,
      'MEDICAL_CONDITION_DETAILS_REQUIRED'
    );
  }
  if (requiresEmergencyTreatment === 'Yes' && !cleanEmergencyDetails) {
    throw new AppError(
      'Please provide details for emergency medical treatment or special care',
      400,
      'EMERGENCY_TREATMENT_DETAILS_REQUIRED'
    );
  }

  candidate.preJoiningData = {
    firstName: String(firstName || '').trim(),
    lastName: String(lastName || '').trim(),
    candidateName: resolvedName,
    email: resolvedEmail,
    phoneNumber: resolvedPhone,
    candidateDOB: String(candidateDOB || '').trim(),
    panNumber: cleanPanNumber,
    currentAddress: String(currentAddress || candidate.address || '').trim(),
    sameAsCurrent: Boolean(sameAsCurrent),
    permanentAddress: String(permanentAddress || currentAddress || candidate.address || '').trim(),
    citizenship: String(citizenship || 'India').trim(),
    religion: String(religion || '').trim(),
    bloodGroup: String(bloodGroup || '').trim(),
    hasMedicalCondition: hasMedicalCondition === 'Yes' ? 'Yes' : 'No',
    medicalConditionDetails: cleanMedicalDetails,
    requiresEmergencyTreatment: requiresEmergencyTreatment === 'Yes' ? 'Yes' : 'No',
    emergencyTreatmentDetails: cleanEmergencyDetails,
    emergencyContactName: String(emergencyContactName || '').trim(),
    emergencyContactRelation: String(emergencyContactRelation || '').trim(),
    emergencyContactPhone: String(emergencyContactPhone || '').trim(),
    positionApplyingFor: resolvedPosition,
    preferredJoiningDate: String(preferredJoiningDate || '').trim(),
    branch: resolvedBranch,
    isFirstJob: isFirstJob === 'Yes' ? 'Yes' : 'No',
    preferredShift: String(preferredShift || 'Day Shift').trim(),
    workUnderPressure: workUnderPressure === 'No' ? 'No' : 'Yes',
    experienceInUsCanada: experienceInUsCanada === 'Yes' ? 'Yes' : 'No',
    whyInterested: String(whyInterested || '').trim(),
    fresherTermsChecked: fresherTermsChecked && typeof fresherTermsChecked === 'object' ? fresherTermsChecked : {},
    experiencedTermsChecked: experiencedTermsChecked && typeof experiencedTermsChecked === 'object' ? experiencedTermsChecked : {},
    noPreviousDoc: Boolean(noPreviousDoc),
    previousCompanyDoc: noPreviousDoc ? null : sanitizeUploadedDoc(previousCompanyDoc, existingPre.previousCompanyDoc),
    typeOfExit: String(typeOfExit || '').trim(),
    lastWorkingDate: String(lastWorkingDate || '').trim(),
    reasonForExit: String(reasonForExit || '').trim(),
    aadhaarFrontDoc: sanitizeUploadedDoc(aadhaarFrontDoc, existingPre.aadhaarFrontDoc),
    aadhaarBackDoc: sanitizeUploadedDoc(aadhaarBackDoc, existingPre.aadhaarBackDoc),
    panDoc: sanitizeUploadedDoc(panDoc, existingPre.panDoc),
    resumeDoc: sanitizeUploadedDoc(resumeDoc, existingPre.resumeDoc),
    termsAccepted: Boolean(termsAccepted),
    policiesAccepted: Boolean(policiesAccepted) || resolvedPolicyCount >= 12,
    acceptedPoliciesCount: resolvedPolicyCount,
    acceptedPolicyIds: resolvedPolicyIds,
    submittedAt: new Date(),
  };

  candidate.preJoiningStatus = 'completed';
  candidate.preJoiningCompletedAt = new Date();

  // Synchronize core fields on candidate record
  if (resolvedName) candidate.candidateName = resolvedName;
  if (resolvedEmail) candidate.email = resolvedEmail;
  if (currentAddress) candidate.address = String(currentAddress).trim();
  if (resolvedPhone) candidate.phoneNumber = resolvedPhone;
  if (candidateDOB) {
    const parsedDob = new Date(candidateDOB);
    if (!Number.isNaN(parsedDob.getTime())) candidate.candidateDOB = parsedDob;
  }
  if (resolvedBranch) candidate.branch = resolvedBranch;
  if (resolvedPosition) {
    candidate.candidatePost = resolvedPosition;
    candidate.positionAppliedFor = resolvedPosition;
  }
  if (preferredJoiningDate) {
    const parsedJoin = new Date(preferredJoiningDate);
    if (!Number.isNaN(parsedJoin.getTime())) candidate.joiningDateProvided = parsedJoin;
  }
  if (isFirstJob) {
    candidate.candidateType = isFirstJob === 'Yes' ? 'Fresher' : 'Experienced';
  }

  await candidate.save();

  // Send automatic onboarding welcome & confirmation email to the candidate (non-blocking)
  sendPreJoiningWelcomeEmail({
    candidate,
    formUrl: resolvePreJoiningUrl(candidate._id),
  }).catch(() => {});

  // Notify HR of completed pre-joining dossier
  dispatchToActiveRoles(['admin', 'super admin', 'hr', 'recruiter'], {
    title: 'Candidate Pre-Joining Form Submitted',
    body: `${candidate.candidateName} has completed their pre-joining onboarding dossier.`,
    type: 'recruitment',
    link: `/manage-interviews?section=agreements&tab=pre-joining`,
  }).catch(() => {});

  res.json({
    message: 'Pre-joining dossier submitted successfully',
    candidate: {
      _id: candidate._id,
      candidateName: candidate.candidateName,
      email: candidate.email,
      branch: candidate.branch,
      positionApplyingFor: candidate.candidatePost || candidate.positionAppliedFor,
      preJoiningStatus: candidate.preJoiningStatus,
      preJoiningCompletedAt: candidate.preJoiningCompletedAt,
      acceptedPoliciesCount: candidate.preJoiningData?.acceptedPoliciesCount || 12,
    },
  });
});

const sendPreJoiningEmailHandler = asyncHandler(async (req, res) => {
  const { candidateId } = req.params;
  validators.objectId(candidateId, 'candidateId');
  const candidate = await RecruitmentManagement.findById(candidateId);

  if (!candidate) {
    throw new AppError('Candidate not found', 404, 'CANDIDATE_NOT_FOUND');
  }
  if (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && !isSameDepartment(candidate.department, req.user.department))) {
    throw new AppError('You do not have permission to send pre-joining emails for this candidate', 403, 'FORBIDDEN');
  }

  const cleanEmail = String(candidate.email || '').trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new AppError('Candidate email address is missing or invalid.', 400, 'EMAIL_REQUIRED');
  }

  const formUrl = resolvePreJoiningUrl(req, candidate._id);

  const mailResult = await sendPreJoiningDispatchEmail({
    candidate,
    formUrl,
  });

  if (mailResult.ok) {
    candidate.preJoiningStatus = candidate.preJoiningStatus === 'completed' ? 'completed' : 'mail_sent';
    candidate.preJoiningSentAt = new Date();
    await candidate.save();

    await writeAuditLog(req, 'candidate.pre_joining_email_sent', 'RecruitmentManagement', candidate._id, {
      recipientEmail: candidate.email,
      messageId: mailResult.messageId,
    });

    res.json({
      message: `Pre-joining email sent successfully via SMTP to ${candidate.email}`,
      candidateId: candidate._id,
      preJoiningStatus: candidate.preJoiningStatus,
      preJoiningSentAt: candidate.preJoiningSentAt,
      emailSent: true,
    });
  } else {
    throw new AppError(`SMTP delivery failed: ${mailResult.error || 'Unknown error'}`, 502, 'SMTP_DELIVERY_FAILED');
  }
});

module.exports = {
  getAllAgreements,
  getAgreementById,
  getPublicAgreement,
  createOrUpdateAgreement,
  createAndDispatchAgreementPack,
  signAgreement,
  resendAgreementEmail,
  deleteAgreement,
  uploadAgreementDoc,
  downloadAgreementDoc,
  downloadPublicAgreementDoc,
  downloadPreJoiningDoc,
  getAgreementStats,
  loginPublicPreJoining,
  requirePreJoiningAuth,
  getPublicPreJoiningCandidate,
  submitPublicPreJoiningForm,
  sendPreJoiningEmailHandler,
};
