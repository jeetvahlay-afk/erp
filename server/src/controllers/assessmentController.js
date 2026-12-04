const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const env = require('../config/env');
const AssessmentCandidate = require('../models/AssessmentCandidate');
const Interview = require('../models/Interview');
const assessmentData = require('../data/assessmentQuestions.json');
const AppError = require('../utils/AppError');
const { toStoredFile } = require('../models/shared/storedFileSchema');
const { sendSystemEmail } = require('../services/mailService');
const { writeAuditLog } = require('../services/auditService');
const logger = require('../utils/logger');

const signCandidateToken = (candidate) => jwt.sign(
  {
    type: 'assessment_candidate',
    candidateId: String(candidate._id),
    candidateCode: String(candidate.candidateCode || '').toUpperCase(),
    email: candidate.email,
  },
  env.jwtSecret,
  {
    expiresIn: '6h',
    issuer: 'teamhub-erp',
    audience: 'teamhub-assessment',
  },
);

const requireCandidateAuth = (req, _res, next) => {
  try {
    const authorization = req.get('authorization') || '';
    const [scheme, bearerToken] = authorization.split(' ');
    if (scheme !== 'Bearer' || !bearerToken) {
      return next(new AppError('Candidate authentication is required. Please sign in at the Assessment Desk.', 401, 'CANDIDATE_AUTH_REQUIRED'));
    }
    const decoded = jwt.verify(bearerToken, env.jwtSecret, {
      issuer: 'teamhub-erp',
      audience: 'teamhub-assessment',
    });
    const requestedCode = String(req.params.candidateCode || '').trim().toUpperCase();
    if (
      decoded?.type !== 'assessment_candidate' ||
      (requestedCode && String(decoded.candidateCode || '').toUpperCase() !== requestedCode)
    ) {
      return next(new AppError('You do not have permission to access this assessment session.', 403, 'FORBIDDEN'));
    }
    req.assessmentCandidate = decoded;
    return next();
  } catch (_err) {
    return next(new AppError('Your assessment session has expired. Please sign in again.', 401, 'INVALID_CANDIDATE_TOKEN'));
  }
};

const POSITION_TITLES = {
  digital_marketing: 'Digital Marketing Executive',
  content_creator: 'Content Creator',
  video_editor: 'Video Editor',
  data_analyst: 'Data Analyst',
  business_development_associate: 'Business Development Associate',
  customer_support_associate: 'Customer Support Associate',
  frontend_developer: 'Frontend Developer',
  it_sales_executive: 'IT Sales Executive',
  fullstack_developer: 'Fullstack Developer',
  backend_developer: 'Backend Developer',
  graphic_designer: 'Graphic Designer',
};

const getOtpEmailHtml = (fullName, candidateCode, otp, driveLocation, position) => {
  const formattedRole = POSITION_TITLES[position] || (position ? position.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Technical Role');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Assessment Verification - Vahlay Consulting</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        <!-- Main Email Container -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 540px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          
          <!-- Header Banner -->
          <tr>
            <td style="padding: 28px 32px 20px 32px; border-bottom: 1px solid #f1f5f9; text-align: left;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <h2 style="margin: 0; font-size: 18px; font-weight: 700; color: #0f172a; letter-spacing: -0.2px;">
                      VAHLAY CONSULTING
                    </h2>
                    <p style="margin: 3px 0 0 0; font-size: 12px; color: #64748b; font-weight: 500;">
                      Candidate Assessment Portal
                    </p>
                  </td>
                  <td align="right">
                    <span style="font-size: 11px; font-weight: 600; color: #475569; background-color: #f1f5f9; padding: 4px 10px; border-radius: 6px; border: 1px solid #e2e8f0;">
                      ${driveLocation || 'Ahmedabad'}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 28px 32px 24px 32px;">
              
              <!-- Greeting -->
              <p style="margin: 0 0 12px 0; font-size: 15px; font-weight: 600; color: #0f172a;">
                Dear ${fullName || 'Candidate'},
              </p>
              
              <p style="margin: 0 0 20px 0; font-size: 13.5px; line-height: 1.6; color: #475569;">
                Thank you for applying for the <strong style="color: #0f172a;">${formattedRole}</strong> position at Vahlay Consulting. Please use the verification code below to verify your email address and continue to your assessment desk.
              </p>

              <!-- OTP Verification Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 24px; text-align: center;">
                <tr>
                  <td style="padding: 24px 20px;">
                    <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b; margin-bottom: 8px;">
                      Verification Code
                    </div>
                    
                    <!-- Digits -->
                    <div style="font-family: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 34px; font-weight: 700; letter-spacing: 6px; color: #0f172a; margin: 0 0 10px 0; user-select: all; -webkit-user-select: all;">
                      ${otp}
                    </div>

                    <!-- Expiry Note -->
                    <div style="font-size: 12px; color: #64748b; margin-bottom: 0;">
                      Code valid for 15 minutes &bull; Single-use verification
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Important Rules -->
              <div style="border-left: 3px solid #2563eb; padding-left: 12px; margin-bottom: 24px;">
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748b;">
                  <strong>Important:</strong> Never share this code with anyone. Make sure to complete the assessment in one sitting on a desktop or laptop for the best experience.
                </p>
              </div>

              <p style="margin: 0; font-size: 13px; color: #64748b; line-height: 1.6;">
                Best regards,<br>
                <strong style="color: #0f172a;">Vahlay Consulting Recruitment Team</strong>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; border-top: 1px solid #f1f5f9; padding: 20px 32px; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 600; color: #475569;">
                Vahlay Consulting &bull; Recruitment Drive
              </p>
              <p style="margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.4;">
                This is an automated system email generated for your candidate recruitment application.<br>
                &copy; 2026 Vahlay Consulting. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;
};

// Helper: Generate a cryptographically secure 6-digit numeric OTP
const generateSecureOtp = () => crypto.randomInt(100000, 1000000).toString();

/**
 * Normalizes phone numbers to standard 10-digit comparable format
 */
const normalizePhone = (phone) => {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

/**
 * Finds candidate in RecruitmentManagement / Interview by verifying BOTH email AND mobileNumber
 */
const findMatchingDailyCandidate = async (email, mobileNumber) => {
  if (!email || !mobileNumber) return null;
  const normalizedEmail = String(email).trim().toLowerCase();
  const phone10 = normalizePhone(mobileNumber);
  if (!normalizedEmail || !phone10) return null;

  // 1. Search by email first
  const candidatesByEmail = await Interview.find({ email: normalizedEmail }).sort({ updatedAt: -1 });
  for (const c of candidatesByEmail) {
    const cPhone10 = normalizePhone(c.phoneNumber || c.mobileNumber);
    if (cPhone10 === phone10) {
      return c;
    }
  }

  // 2. Fallback search by phone number ending in the 10 digits
  const phoneRegex = new RegExp(phone10 + '$');
  const candidatesByPhone = await Interview.find({ phoneNumber: phoneRegex }).sort({ updatedAt: -1 });
  for (const c of candidatesByPhone) {
    if (String(c.email || '').trim().toLowerCase() === normalizedEmail) {
      return c;
    }
  }

  return null;
};

const getDepartmentForPosition = (posValue) => {
  if (['business_development_associate', 'customer_support_associate'].includes(posValue)) {
    return 'Business Development & Support';
  }
  if (['digital_marketing', 'content_creator', 'video_editor', 'graphic_designer'].includes(posValue)) {
    return 'Marketing & Creative';
  }
  if (['frontend_developer', 'backend_developer', 'fullstack_developer'].includes(posValue)) {
    return 'Technology';
  }
  if (posValue === 'data_analyst') {
    return 'Analytics & Data';
  }
  if (posValue === 'it_sales_executive') {
    return 'IT Sales';
  }
  return 'General';
};

// Synchronize candidate record into Recruitment Management
const syncCandidateToRecruitment = async (candidate) => {
  if (!candidate) return null;
  try {
    const postTitle = POSITION_TITLES[candidate.positionAppliedFor] || candidate.positionAppliedFor;
    const resolvedDept = candidate.department || getDepartmentForPosition(candidate.positionAppliedFor);

    let status = candidate.colorCategory || 'Pending';
    if (candidate.status === 'Running' && (!candidate.colorCategory || candidate.colorCategory === 'Pending')) {
      status = 'Running';
    } else if (candidate.status === 'Completed') {
      status = candidate.colorCategory || 'Red';
    } else if (candidate.status === 'Pending') {
      status = 'Pending';
    }

    const targetQuestions = candidate.totalQuestions || 30;
    const scoreStr = candidate.status === 'Completed'
      ? `${candidate.score}/${targetQuestions} · ${candidate.colorCategory || 'Red'}`
      : (candidate.status === 'Running' ? 'Running...' : 'Pending');

    const auditText = candidate.status === 'Completed'
      ? `Assessment Evaluated: Score ${scoreStr}. Tab switches: ${candidate.tabSwitchCount || 0}. Completed at ${candidate.completedAt ? new Date(candidate.completedAt).toLocaleTimeString() : new Date().toLocaleTimeString()}.`
      : (candidate.status === 'Running'
        ? `Assessment Started at ${candidate.startedAt ? new Date(candidate.startedAt).toLocaleTimeString() : new Date().toLocaleTimeString()}. Candidate Code: ${candidate.candidateCode}. Status: Running.`
        : `Registered at ${candidate.driveLocation || 'Ahmedabad'} portal. Candidate Code: ${candidate.candidateCode}. Department: ${resolvedDept}. Status: Pending.`);

    // If candidate does not have interviewId, verify and link to existing Daily Candidate by email + phone
    if (!candidate.interviewId) {
      const dailyMatch = await findMatchingDailyCandidate(candidate.email, candidate.mobileNumber);
      if (dailyMatch) {
        candidate.interviewId = dailyMatch._id;
        await AssessmentCandidate.updateOne({ _id: candidate._id }, { interviewId: dailyMatch._id });
      }
    }

    const filter = candidate.interviewId
      ? { _id: candidate.interviewId }
      : {
          $or: [
            { candidateReference: candidate.candidateCode },
            { candidateCode: candidate.candidateCode },
            { email: candidate.email },
          ],
        };

    let cvFile = candidate.cvFile && candidate.cvFile.data ? candidate.cvFile : null;
    if (!cvFile && candidate._id && candidate.cvUrl) {
      const q = AssessmentCandidate.findById(candidate._id);
      const withCv = typeof q?.select === 'function' ? await q.select('+cvFile.data').lean() : await q;
      if (withCv?.cvFile?.data) cvFile = withCv.cvFile;
    }

    const updateDoc = {
      candidateName: candidate.fullName.trim(),
      email: candidate.email.trim().toLowerCase(),
      phoneNumber: (candidate.mobileNumber || '').trim(),
      candidatePost: postTitle,
      candidateReference: candidate.candidateCode,
      candidateCode: candidate.candidateCode,
      branch: (candidate.driveLocation || 'Ahmedabad').trim(),
      department: resolvedDept,
      stage: 'Assessment Update',
      status,
      interviewDate: candidate.startedAt || candidate.createdAt || new Date(),
      interviewTime: '10:00 AM',
      experience: candidate.totalExperience || (candidate.course ? `Course: ${candidate.course} (${candidate.college || 'N/A'})` : '') || 'Fresher',
      experienceType: candidate.candidateType || 'Fresher',
      cvUrl: candidate.cvUrl || '',
      ...(cvFile ? { cvFile } : {}),
      address: candidate.currentLocation || '',
      interviewScore: scoreStr,
      assessmentScore: scoreStr,
      score: candidate.score || 0,
      totalQuestions: targetQuestions,
      percentage: candidate.percentage || 0,
      colorCategory: candidate.colorCategory || 'Pending',
      tabSwitchCount: candidate.tabSwitchCount || 0,
      startedAt: candidate.startedAt,
      completedAt: candidate.completedAt,
      assessmentKey: candidate.assessmentKey,
      comments: auditText,
      remarks: auditText,
      'stageNotes.assessment': auditText,
    };

    const interviewDoc = await Interview.findOneAndUpdate(
      filter,
      { $set: updateDoc },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    if (interviewDoc && cvFile) {
      const dbCvUrl = `/api/interviews/${interviewDoc._id}/cv`;
      if (interviewDoc.cvUrl !== dbCvUrl) {
        await Interview.updateOne({ _id: interviewDoc._id }, { $set: { cvUrl: dbCvUrl } });
        interviewDoc.cvUrl = dbCvUrl;
      }
      if (candidate.cvUrl !== dbCvUrl) {
        candidate.cvUrl = dbCvUrl;
        await AssessmentCandidate.updateOne({ _id: candidate._id }, { $set: { cvUrl: dbCvUrl } });
      }
    }

    if (interviewDoc && (!candidate.interviewId || String(candidate.interviewId) !== String(interviewDoc._id))) {
      candidate.interviewId = interviewDoc._id;
      await AssessmentCandidate.updateOne({ _id: candidate._id }, { interviewId: interviewDoc._id });
    }

    return interviewDoc;
  } catch (err) {
    logger.error('Error syncing candidate to Recruitment Management: ' + err.message);
    return null;
  }
};

// 1. Get Assessment Form Metadata (options, positions, drive locations)
const getMetadata = async (_req, res, next) => {
  try {
    const { assessmentForm, assessments = {} } = assessmentData;
    const posField = assessmentForm?.step2_positionDetails?.fields?.find(
      (f) => f.fieldName === 'positionAppliedFor'
    );

    const rawPositions = posField?.options || [];
    const mapping = assessmentForm?.step2_positionDetails?.positionToAssessmentKey || {};

    const posMap = new Map();
    rawPositions.forEach((p) => {
      posMap.set(p.value, {
        value: p.value,
        label: p.label,
        department: getDepartmentForPosition(p.value),
      });
    });

    Object.keys(mapping).forEach((val) => {
      if (!posMap.has(val)) {
        posMap.set(val, {
          value: val,
          label: POSITION_TITLES[val] || val.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          department: getDepartmentForPosition(val),
        });
      }
    });

    Object.keys(assessments).forEach((key) => {
      if (!posMap.has(key) && key !== 'business_development_customer_support') {
        posMap.set(key, {
          value: key,
          label: POSITION_TITLES[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          department: getDepartmentForPosition(key),
        });
      }
    });

    const positions = Array.from(posMap.values());
    const uniqueDepts = Array.from(new Set(positions.map((p) => p.department)));
    const departmentList = uniqueDepts;

    const departmentDetails = departmentList.map((deptName) => ({
      name: deptName,
      positions: positions.filter((p) => p.department === deptName),
    }));

    return res.status(200).json({
      success: true,
      data: {
        formConfig: assessmentForm,
        driveLocations: ['Ahmedabad', 'Vadodara'],
        departments: departmentList,
        departmentDetails,
        positions,
        scoring: {
          marksPerQuestion: 1,
          passingPercentage: 50,
          categories: {
            Green: { minPercentage: 75, label: 'Qualified' },
            Yellow: { minPercentage: 50, label: 'Average' },
            Red: { minPercentage: 0, label: 'Below Criteria' },
          },
        },
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 1b. Verify & Lookup candidate in Daily Candidate Update by Email + Mobile Number
const lookupDailyCandidate = async (req, res, next) => {
  try {
    const { email, mobileNumber } = req.body;
    if (!email || !mobileNumber) {
      return res.status(200).json({
        success: true,
        found: false,
        message: 'Email and mobile number are required to verify existing candidate record.',
      });
    }

    const dailyCandidate = await findMatchingDailyCandidate(email, mobileNumber);
    if (!dailyCandidate) {
      return res.status(200).json({
        success: true,
        found: false,
        message: 'No matching Daily Candidate record found with this email and mobile number.',
      });
    }

    // Map candidatePost to positionAppliedFor
    let positionValue = '';
    if (dailyCandidate.positionAppliedFor) {
      positionValue = dailyCandidate.positionAppliedFor;
    } else if (dailyCandidate.candidatePost) {
      const postLower = dailyCandidate.candidatePost.trim().toLowerCase();
      const foundKey = Object.keys(POSITION_TITLES).find(
        (k) => POSITION_TITLES[k].toLowerCase() === postLower || k.toLowerCase() === postLower
      );
      positionValue = foundKey || dailyCandidate.candidatePost;
    }

    const resolvedDept = dailyCandidate.department || getDepartmentForPosition(positionValue);

    return res.status(200).json({
      success: true,
      found: true,
      message: 'Candidate verified from Daily Candidate Update! Existing details retrieved.',
      candidate: {
        _id: dailyCandidate._id,
        fullName: dailyCandidate.candidateName,
        email: dailyCandidate.email,
        mobileNumber: dailyCandidate.phoneNumber,
        driveLocation: dailyCandidate.branch || 'Ahmedabad',
        department: resolvedDept,
        positionAppliedFor: positionValue,
        candidatePost: dailyCandidate.candidatePost,
        candidateType: dailyCandidate.candidateType || dailyCandidate.experienceType || 'Fresher',
        totalExperience: dailyCandidate.totalExperience || dailyCandidate.experience || '',
        religion: dailyCandidate.religion || '',
        gender: dailyCandidate.gender || '',
        maritalStatus: dailyCandidate.maritalStatus || '',
        course: dailyCandidate.course || '',
        college: dailyCandidate.college || '',
        currentLocation: dailyCandidate.currentLocation || dailyCandidate.address || '',
        cvUrl: dailyCandidate.cvUrl || '',
        candidateCode: dailyCandidate.candidateCode || dailyCandidate.candidateReference || '',
        stage: dailyCandidate.stage,
        status: dailyCandidate.status,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 2. Candidate Registration
const registerCandidate = async (req, res, next) => {
  try {
    let {
      fullName,
      email,
      password,
      mobileNumber,
      countryCode = '+91',
      religion,
      driveLocation = 'Ahmedabad',
      department = 'Technology',
      positionAppliedFor,
      candidateType = 'Fresher',
      course,
      college,
      totalExperience,
      currentLocation,
    } = req.body;

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return next(new AppError('Full name is required and must be at least 2 characters.', 400));
    }

    if (!/^[a-zA-Z\s.'-]+$/.test(fullName.trim())) {
      return next(new AppError('Full name must contain letters and spaces only.', 400));
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
      return next(new AppError('Please enter a valid email address (e.g. name@gmail.com).', 400));
    }

    if (!password || password.length < 10) {
      return next(new AppError('Password must be at least 10 characters long.', 400));
    }

    const cleanDigits = String(mobileNumber || '').replace(/\D/g, '');
    if (!cleanDigits || cleanDigits.length < 7 || cleanDigits.length > 15) {
      return next(new AppError('Please provide a valid mobile number (7 to 15 digits).', 400));
    }

    const normCountry = String(countryCode || '+91').trim();
    if (normCountry === '+91' && cleanDigits.length === 10 && !/^[6-9]/.test(cleanDigits)) {
      return next(new AppError('Indian mobile number must start with 6, 7, 8, or 9.', 400));
    }

    if (!department) {
      return next(new AppError('Please select a department.', 400));
    }

    if (!positionAppliedFor) {
      return next(new AppError('Please select the position applied for.', 400));
    }

    const validDriveLocations = ['Ahmedabad', 'Vadodara'];
    if (!driveLocation || !validDriveLocations.includes(driveLocation)) {
      driveLocation = 'Ahmedabad';
    }

    if (req.file) {
      const allowedExts = ['.pdf', '.doc', '.docx', '.txt', '.rtf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.tif', '.tiff', '.avif', '.heic'];
      const fileExt = path.extname(req.file.originalname || '').toLowerCase();
      if (!allowedExts.includes(fileExt)) {
        return next(new AppError('Invalid file format for CV. Allowed: PDF, DOC, DOCX, TXT, RTF, and standard images.', 400));
      }
      if (req.file.size > 30 * 1024 * 1024) {
        return next(new AppError('CV file size exceeds the 30 MB limit.', 400));
      }
    }

    // Verify if candidate data already exists in Daily Candidate Update by matching BOTH mobile number AND email
    const dailyCandidate = await findMatchingDailyCandidate(normalizedEmail, mobileNumber);
    if (dailyCandidate) {
      logger.info(`Matched existing Daily Candidate for ${normalizedEmail} (ID: ${dailyCandidate._id})`);
      // Pull missing/complementary fields from Daily Candidate record
      if (!religion && dailyCandidate.religion) religion = dailyCandidate.religion;
      if (!course && dailyCandidate.course) course = dailyCandidate.course;
      if (!college && dailyCandidate.college) college = dailyCandidate.college;
      if (!totalExperience && (dailyCandidate.totalExperience || dailyCandidate.experience)) {
        totalExperience = dailyCandidate.totalExperience || dailyCandidate.experience;
      }
      if (!currentLocation && (dailyCandidate.currentLocation || dailyCandidate.address)) {
        currentLocation = dailyCandidate.currentLocation || dailyCandidate.address;
      }
      if (!candidateType && (dailyCandidate.candidateType || dailyCandidate.experienceType)) {
        candidateType = dailyCandidate.candidateType || dailyCandidate.experienceType;
      }
      if (!department && dailyCandidate.department) {
        department = dailyCandidate.department;
      }
      if (!driveLocation && dailyCandidate.branch) {
        driveLocation = dailyCandidate.branch;
      }
    }

    // Determine assessmentKey and validate config BEFORE checking candidate record
    const mapping = assessmentData.assessmentForm?.step2_positionDetails?.positionToAssessmentKey || {};
    let assessmentKey = mapping[positionAppliedFor] || positionAppliedFor;
    if (!assessmentData.assessments[assessmentKey]) {
      const matchedKey = Object.keys(POSITION_TITLES).find(
        (k) => POSITION_TITLES[k].toLowerCase() === String(positionAppliedFor).trim().toLowerCase()
      );
      if (matchedKey) {
        assessmentKey = mapping[matchedKey] || matchedKey;
      }
    }
    const assessmentConfig = assessmentData.assessments[assessmentKey];

    if (!assessmentConfig) {
      return next(new AppError(`No assessment questionnaire found for role: ${positionAppliedFor}`, 400));
    }

    // Check if candidate already registered with this email in AssessmentCandidate
    let candidate = await AssessmentCandidate.findOne({ email: normalizedEmail });
    if (candidate) {
      if (candidate.status === 'Completed') {
        return next(new AppError('You have already completed the assessment. Registration and assessment can only be done once.', 400));
      }
      if (candidate.isEmailVerified) {
        return next(new AppError('This email address is already registered and verified. Please sign in to the Assessment Desk.', 400));
      }
      if (dailyCandidate && !candidate.interviewId) {
        candidate.interviewId = dailyCandidate._id;
      }
      // Refresh OTP and dispatch email so candidate always receives their code
      const newOtp = generateSecureOtp();
      candidate.verificationOtp = newOtp;
      candidate.otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
      if (fullName) candidate.fullName = fullName.trim();
      if (mobileNumber) candidate.mobileNumber = mobileNumber.trim();
      if (religion) candidate.religion = religion.trim();
      if (department) candidate.department = department.trim();
      if (driveLocation) candidate.driveLocation = driveLocation.trim();
      if (req.file && req.file.buffer) {
        candidate.cvFile = toStoredFile(req.file);
        if (candidate.interviewId) {
          candidate.cvUrl = `/api/interviews/${candidate.interviewId}/cv`;
        }
      }
      if (password && password.length >= 10) {
        const salt = await bcrypt.genSalt(10);
        candidate.password = await bcrypt.hash(password, salt);
      }

      // Reset candidate assessment session for a fresh exam attempt
      candidate.status = 'Pending';
      candidate.isEmailVerified = false;
      candidate.score = 0;
      candidate.percentage = 0;
      candidate.colorCategory = 'Pending';
      candidate.tabSwitchCount = 0;
      candidate.startedAt = null;
      candidate.completedAt = null;
      candidate.answers = new Map();
      if (positionAppliedFor) candidate.positionAppliedFor = positionAppliedFor;
      if (assessmentKey) candidate.assessmentKey = assessmentKey;

      await candidate.save();
      await syncCandidateToRecruitment(candidate);

      let emailSent = false;
      try {
        await sendSystemEmail({
          to: normalizedEmail,
          routeKey: 'assessment',
          subject: `Your Vahlay Assessment Verification Code: ${newOtp}`,
          text: `Dear ${candidate.fullName},\n\nYour 6-digit email verification code is: ${newOtp}\n\nThis code is valid for 15 minutes. Enter this code on the assessment portal to confirm your email address.\n\nBest regards,\nVahlay Consulting Recruitment Team`,
          html: getOtpEmailHtml(candidate.fullName, candidate.candidateCode, newOtp, candidate.driveLocation, candidate.positionAppliedFor, normalizedEmail),
        });
        emailSent = true;
      } catch (err) {
        logger.warn('SMTP verification email resend on re-registration failed: ' + err.message);
      }

      return res.status(200).json({
        success: true,
        message: emailSent
          ? 'A fresh verification code has been sent to your Gmail.'
          : 'Registration found. Enter the verification code sent to your Gmail.',
        data: {
          candidateCode: candidate.candidateCode,
          fullName: candidate.fullName,
          email: candidate.email,
          positionAppliedFor: candidate.positionAppliedFor,
          driveLocation: candidate.driveLocation,
          isEmailVerified: false,
          status: candidate.status,
        },
      });
    }

    // Count total questions in this assessment as defined in JSON file
    const totalQuestions = assessmentConfig.totalQuestions || 30;

    // Generate unique code: WK-XXXXXXXXXXXX-2026 or reuse existing WK code from Daily Candidate
    const randomHex = crypto.randomBytes(6).toString('hex').toUpperCase();
    const candidateCode = (dailyCandidate && dailyCandidate.candidateCode && dailyCandidate.candidateCode.startsWith('WK-'))
      ? dailyCandidate.candidateCode
      : `WK-${randomHex}-2026`;

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Uploaded CV stored in database, or pull from Daily Candidate
    let cvUrl = '';
    let cvFile = null;
    if (req.file && req.file.buffer) {
      cvFile = toStoredFile(req.file);
      cvUrl = dailyCandidate ? `/api/interviews/${dailyCandidate._id}/cv` : '';
    } else if (dailyCandidate && dailyCandidate.cvUrl) {
      cvUrl = dailyCandidate.cvUrl;
    }

    // Generate 6-digit verification OTP
    const verificationOtp = generateSecureOtp();
    const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const resolvedDepartment = (department && department !== 'All Departments')
      ? department.trim()
      : getDepartmentForPosition(positionAppliedFor);

    // Create Candidate Record
    candidate = new AssessmentCandidate({
      candidateCode,
      fullName: fullName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      mobileNumber: mobileNumber.trim(),
      religion: religion ? religion.trim() : '',
      driveLocation: driveLocation.trim(),
      department: resolvedDepartment,
      positionAppliedFor,
      assessmentKey,
      candidateType,
      course: course ? course.trim() : '',
      college: college ? college.trim() : '',
      totalExperience: totalExperience ? totalExperience.trim() : '',
      currentLocation: currentLocation ? currentLocation.trim() : '',
      cvUrl,
      cvFile,
      isEmailVerified: false,
      verificationOtp,
      otpExpiresAt,
      status: 'Pending',
      totalQuestions,
      colorCategory: 'Pending',
      interviewId: dailyCandidate ? dailyCandidate._id : undefined,
    });
    await candidate.save();

    // If candidate was matched in Daily Candidate Update, update the existing record with assessment fields
    if (dailyCandidate) {
      dailyCandidate.candidateCode = candidateCode;
      dailyCandidate.candidateReference = candidateCode;
      dailyCandidate.assessmentKey = assessmentKey;
      dailyCandidate.stage = 'Assessment Update';
      dailyCandidate.status = 'Pending';
      dailyCandidate.colorCategory = 'Pending';
      dailyCandidate.totalQuestions = totalQuestions;
      dailyCandidate.score = 0;
      dailyCandidate.percentage = 0;
      dailyCandidate.interviewScore = 'Pending';
      dailyCandidate.assessmentScore = 'Pending';
      dailyCandidate.tabSwitchCount = 0;
      if (cvUrl) dailyCandidate.cvUrl = cvUrl;

      const currentNotes = (dailyCandidate.stageNotes && typeof dailyCandidate.stageNotes === 'object')
        ? { ...dailyCandidate.stageNotes }
        : {};
      currentNotes.daily = currentNotes.daily || dailyCandidate.comments || '';
      currentNotes.assessment = `Registered for Assessment Desk. Data verified & pulled from Daily Candidate Update on ${new Date().toLocaleDateString()}. Candidate Code: ${candidateCode}.`;
      dailyCandidate.stageNotes = currentNotes;
      dailyCandidate.comments = `[Assessment Linked] Verified and matched via Mobile (${mobileNumber}) & Email (${normalizedEmail}). Pulled data from Daily Candidate Update. Candidate Code: ${candidateCode}.`;
      dailyCandidate.remarks = dailyCandidate.comments;

      await dailyCandidate.save();
    }

    await syncCandidateToRecruitment(candidate);

    // Send confirmation email via SMTP
    let emailSent = false;
    try {
      await sendSystemEmail({
        to: normalizedEmail,
        routeKey: 'assessment',
        subject: `Your Vahlay Assessment Verification Code: ${verificationOtp}`,
        text: `Dear ${fullName},\n\nThank you for registering for the Vahlay Consulting recruitment drive (${driveLocation}).\n\nYour 6-digit email verification code is: ${verificationOtp}\n\nThis verification code is valid for 15 minutes. Enter this code on the assessment portal to confirm your email address.\n\nBest regards,\nVahlay Consulting Recruitment Team`,
        html: getOtpEmailHtml(fullName, candidateCode, verificationOtp, driveLocation, positionAppliedFor, normalizedEmail),
      });
      emailSent = true;
    } catch (mailErr) {
      logger.warn('Assessment SMTP verification email delivery failed: ' + mailErr.message);
    }

    return res.status(201).json({
      success: true,
      message: emailSent
        ? 'Registration complete. Verification code sent to your Gmail.'
        : 'Registration recorded. Please enter verification code to verify Gmail.',
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        email: candidate.email,
        positionAppliedFor: candidate.positionAppliedFor,
        driveLocation: candidate.driveLocation,
        isEmailVerified: false,
        status: candidate.status,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 3. Confirm / Verify Gmail via OTP (Assessment Stage 2)
const verifyEmail = async (req, res, next) => {
  try {
    const { candidateCode, email, otp } = req.body;
    const cleanCode = candidateCode ? String(candidateCode).trim().toUpperCase() : '';
    const cleanEmail = email ? String(email).trim().toLowerCase() : '';

    if (!cleanCode && !cleanEmail) {
      return next(new AppError('Please provide your Candidate ID or registered email address.', 400));
    }
    if (!otp) {
      return next(new AppError('Please provide the 6-digit verification code.', 400));
    }

    const cleanOtp = String(otp).replace(/\D/g, '').trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      return next(new AppError('Please enter a valid 6-digit verification code.', 400));
    }

    const conditions = [];
    if (cleanCode) conditions.push({ candidateCode: cleanCode });
    if (cleanEmail) conditions.push({ email: cleanEmail });
    const candidate = await AssessmentCandidate.findOne(conditions.length > 1 ? { $or: conditions } : conditions[0]);
    if (!candidate) {
      return next(new AppError('Candidate registration record not found. Please register first.', 404));
    }

    if (candidate.isEmailVerified) {
      return res.status(200).json({
        success: true,
        message: 'Gmail is already verified.',
        data: {
          candidateCode: candidate.candidateCode,
          fullName: candidate.fullName,
          email: candidate.email,
          positionAppliedFor: candidate.positionAppliedFor,
          driveLocation: candidate.driveLocation,
          isEmailVerified: true,
        },
      });
    }

    if (candidate.verificationOtp !== cleanOtp) {
      return next(new AppError('Invalid verification code. Please check and try again.', 400));
    }

    if (candidate.otpExpiresAt && new Date() > new Date(candidate.otpExpiresAt)) {
      return next(new AppError('Verification code has expired. Please request a new code.', 400));
    }

    candidate.isEmailVerified = true;
    candidate.verificationOtp = '';
    candidate.otpExpiresAt = null;
    await candidate.save();

    // Update linked ERP Interview record
    if (candidate.interviewId) {
      await Interview.findByIdAndUpdate(candidate.interviewId, {
        comments: `Gmail Verified. Candidate Code: ${candidate.candidateCode}. Drive: ${candidate.driveLocation}.`,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Gmail verified successfully.',
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        email: candidate.email,
        positionAppliedFor: candidate.positionAppliedFor,
        driveLocation: candidate.driveLocation,
        isEmailVerified: true,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 4. Resend Verification OTP via SMTP
const resendVerificationOtp = async (req, res, next) => {
  try {
    const { candidateCode, email } = req.body;
    const cleanCode = candidateCode ? String(candidateCode).trim().toUpperCase() : '';
    const cleanEmail = email ? String(email).trim().toLowerCase() : '';

    if (!cleanCode && !cleanEmail) {
      return next(new AppError('Please provide your Candidate ID or registered email address to resend verification code.', 400));
    }

    const conditions = [];
    if (cleanCode) conditions.push({ candidateCode: cleanCode });
    if (cleanEmail) conditions.push({ email: cleanEmail });
    const candidate = await AssessmentCandidate.findOne(conditions.length > 1 ? { $or: conditions } : conditions[0]);
    if (!candidate) {
      return next(new AppError(`No candidate registration record found for ${cleanCode || cleanEmail}. Please complete registration first.`, 404));
    }

    const verificationOtp = generateSecureOtp();
    candidate.verificationOtp = verificationOtp;
    candidate.otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await candidate.save();

    let emailSent = false;
    try {
      await sendSystemEmail({
        to: candidate.email,
        routeKey: 'assessment',
        subject: `Your Vahlay Assessment Verification Code: ${verificationOtp}`,
        text: `Dear ${candidate.fullName},\n\nYour new 6-digit email verification code is: ${verificationOtp}\n\nThis verification code is valid for 15 minutes. Enter this code on the assessment portal to confirm your email address.\n\nBest regards,\nVahlay Consulting Recruitment Team`,
        html: getOtpEmailHtml(candidate.fullName, candidate.candidateCode, verificationOtp, candidate.driveLocation, candidate.positionAppliedFor, candidate.email),
      });
      emailSent = true;
    } catch (mailErr) {
      logger.warn('Assessment SMTP verification email resend failed: ' + mailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: emailSent
        ? 'A new verification code has been sent to your Gmail address.'
        : 'New verification code generated.',
    });
  } catch (err) {
    return next(err);
  }
};

// 5. Desk Sign-In with Gmail & Password
const loginCandidate = async (req, res, next) => {
  try {
    const { email, password, smtpCode, accessCode } = req.body;
    const credential = String(password || smtpCode || accessCode || '').trim();

    if (!email || !credential) {
      return next(new AppError('Please provide both your Gmail address and password.', 400));
    }

    const cleanIdentifier = String(email || '').trim();
    const query = [
      { email: cleanIdentifier.toLowerCase() },
      { candidateCode: cleanIdentifier.toUpperCase() },
    ];
    const cleanDigits = cleanIdentifier.replace(/\D/g, '');
    if (cleanDigits.length >= 7) {
      query.push({ mobileNumber: new RegExp(cleanDigits + '$') });
    }

    const candidate = await AssessmentCandidate.findOne({ $or: query }).sort({ updatedAt: -1 });
    if (!candidate) {
      return next(new AppError('No candidate registration found with this email, ID, or phone number.', 404));
    }

    const isPasswordMatch = await bcrypt.compare(credential, candidate.password).catch(() => false);
    const isOtpMatch = Boolean(candidate.verificationOtp && candidate.verificationOtp === credential);

    if (!isPasswordMatch && !isOtpMatch) {
      return next(new AppError('Invalid credentials. Please verify your password.', 401));
    }

    if (!candidate.isEmailVerified) {
      if (isOtpMatch) {
        candidate.isEmailVerified = true;
        candidate.verificationOtp = null;
        candidate.otpExpiresAt = null;
        await candidate.save();
      } else {
        return res.status(403).json({
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your Gmail address before signing in.',
          data: {
            candidateCode: candidate.candidateCode,
            email: candidate.email,
          },
        });
      }
    }

    const token = signCandidateToken(candidate);

    return res.status(200).json({
      success: true,
      message: 'Authentication successful.',
      data: {
        token,
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        email: candidate.email,
        positionAppliedFor: candidate.positionAppliedFor,
        status: candidate.status,
        driveLocation: candidate.driveLocation,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 4. Get Candidate Assessment Details & Rules (Intro screen)
const getAssessmentIntro = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Invalid candidate code.', 404));
    }

    const assessmentConfig = assessmentData.assessments[candidate.assessmentKey] || {};

    return res.status(200).json({
      success: true,
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        email: candidate.email,
        positionAppliedFor: candidate.positionAppliedFor,
        driveLocation: candidate.driveLocation,
        status: candidate.status,
        assessmentTitle: assessmentConfig.assessmentTitle || 'Technical & Aptitude Assessment',
        totalQuestions: candidate.totalQuestions || assessmentConfig.totalQuestions || 30,
        timeMinutes: assessmentConfig.timeMinutes || 50,
        rules: [
          'The timer starts when you select Begin assessment.',
          'Your answers and current question are restored after a refresh.',
          'Multiple-choice answers are locked after Save & Next.',
          'The assessment submits automatically when time expires.',
          'Warning: switching tabs 3 times automatically submits the assessment.',
        ],
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 5. Start Assessment / Get Examination Questions
const startOrGetExam = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Invalid candidate code.', 404));
    }

    const assessmentConfig = assessmentData.assessments[candidate.assessmentKey];
    if (!assessmentConfig) {
      return next(new AppError('Assessment questionnaire not configured.', 404));
    }

    if (candidate.status === 'Completed') {
      return res.status(200).json({
        success: true,
        message: 'Assessment has already been completed.',
        data: {
          candidateCode: candidate.candidateCode,
          status: 'Completed',
          score: candidate.score,
          colorCategory: candidate.colorCategory,
          percentage: candidate.percentage,
        },
      });
    }

    // If candidate status is Pending or fresh session needed
    if (candidate.status === 'Pending' || !candidate.startedAt) {
      candidate.status = 'Running';
      candidate.startedAt = new Date();
      candidate.completedAt = null;
      candidate.score = 0;
      candidate.percentage = 0;
      candidate.tabSwitchCount = 0;
      candidate.answers = new Map();
      await candidate.save();
    }
    await syncCandidateToRecruitment(candidate);

    // Build question list up to totalQuestions defined in JSON file
    const targetCount = assessmentConfig.totalQuestions || 30;
    const flatQuestions = [];
    if (Array.isArray(assessmentConfig.sections)) {
      assessmentConfig.sections.forEach(sec => {
        const secTitle = sec.section || sec.sectionTitle || 'General';
        if (Array.isArray(sec.questions)) {
          sec.questions.forEach(q => {
            if (q.questionNumber <= targetCount) {
              flatQuestions.push({
                questionNumber: q.questionNumber,
                section: secTitle,
                question: q.question,
                options: q.options,
              });
            }
          });
        }
      });
    }

    // Sort questions by questionNumber
    flatQuestions.sort((a, b) => a.questionNumber - b.questionNumber);

    // Calculate remaining seconds; auto-submit instead of resetting if timer expired
    const totalDurationSeconds = (assessmentConfig.timeMinutes || 50) * 60;
    let remainingSeconds = totalDurationSeconds;
    if (candidate.startedAt) {
      const elapsedSeconds = Math.floor((Date.now() - new Date(candidate.startedAt).getTime()) / 1000);
      if (elapsedSeconds >= totalDurationSeconds) {
        const graded = await gradeAndFinalizeCandidate(candidate);
        return res.status(200).json({
          success: true,
          message: 'Assessment time expired and was submitted automatically.',
          data: {
            candidateCode: candidate.candidateCode,
            fullName: candidate.fullName,
            status: 'Completed',
            autoSubmitted: true,
            autoSubmittedReason: 'time_expired',
            ...graded,
          },
        });
      }
      remainingSeconds = Math.max(1, totalDurationSeconds - elapsedSeconds);
    }

    // Convert candidate answers map to plain object
    const savedAnswers = {};
    if (candidate.answers) {
      for (const [key, value] of candidate.answers.entries()) {
        savedAnswers[key] = value;
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        assessmentTitle: assessmentConfig.assessmentTitle || 'Assessment',
        totalQuestions: flatQuestions.length,
        timeMinutes: assessmentConfig.timeMinutes || 50,
        remainingSeconds,
        tabSwitchCount: candidate.tabSwitchCount || 0,
        status: candidate.status,
        savedAnswers,
        questions: flatQuestions,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 6. Save Answer to individual question
const saveAnswer = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const qNum = req.body.questionNumber ?? req.body.questionId;
    const selOpt = req.body.selectedOption ?? req.body.option;

    if (qNum === undefined || qNum === null || !selOpt) {
      return next(new AppError('Missing questionNumber or selectedOption', 400));
    }

    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Candidate not found', 404));
    }

    if (candidate.status === 'Completed') {
      return next(new AppError('Assessment is already completed and answers cannot be modified.', 400));
    }

    const assessmentConfig = assessmentData.assessments[candidate.assessmentKey];
    if (candidate.startedAt && assessmentConfig) {
      const totalDurationSeconds = (assessmentConfig.timeMinutes || 50) * 60;
      const elapsedSeconds = Math.floor((Date.now() - new Date(candidate.startedAt).getTime()) / 1000);
      if (elapsedSeconds > totalDurationSeconds + 15) {
        return next(new AppError('Assessment time limit has expired.', 400, 'ASSESSMENT_EXPIRED'));
      }
    }

    if (!candidate.answers) {
      candidate.answers = new Map();
    }
    candidate.answers.set(String(qNum), String(selOpt).toUpperCase());
    await candidate.save();

    return res.status(200).json({
      success: true,
      message: 'Answer saved.',
      answeredCount: candidate.answers.size,
    });
  } catch (err) {
    return next(err);
  }
};

// 7. Record Tab Switch (Anti-cheat)
const recordTabSwitch = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Candidate not found', 404));
    }

    if (candidate.status === 'Completed') {
      return res.status(200).json({
        success: true,
        tabSwitchCount: candidate.tabSwitchCount,
        autoSubmitted: true,
      });
    }

    candidate.tabSwitchCount = (candidate.tabSwitchCount || 0) + 1;
    await candidate.save();
    await syncCandidateToRecruitment(candidate);

    // Auto submit assessment only on 3rd tab switch
    if (candidate.tabSwitchCount >= 3) {
      return await performSubmission(candidate, res, next);
    }

    return res.status(200).json({
      success: true,
      tabSwitchCount: candidate.tabSwitchCount,
      autoSubmitted: false,
      message: `Tab switch recorded (${candidate.tabSwitchCount} of 3)`,
    });
  } catch (err) {
    return next(err);
  }
};

// Shared grading & finalization helper used by submit, tab-switch limit, and timer expiry
const gradeAndFinalizeCandidate = async (candidate) => {
  const assessmentConfig = assessmentData.assessments[candidate.assessmentKey];
  if (!assessmentConfig) {
    throw new AppError('Assessment config not found for grading', 500);
  }

  const targetCount = assessmentConfig.totalQuestions || 30;
  const answerKey = {};
  if (Array.isArray(assessmentConfig.sections)) {
    assessmentConfig.sections.forEach((sec) => {
      if (Array.isArray(sec.questions)) {
        sec.questions.forEach((q) => {
          if (q.questionNumber <= targetCount) {
            answerKey[String(q.questionNumber)] = String(q.correctAnswer).trim().toUpperCase();
          }
        });
      }
    });
  }

  let score = 0;
  if (candidate.answers) {
    for (const [qNum, selOpt] of candidate.answers.entries()) {
      const correct = answerKey[String(qNum)];
      if (correct && String(selOpt).trim().toUpperCase() === correct) {
        score += 1;
      }
    }
  }

  const percentage = Math.round((score / targetCount) * 100);

  let colorCategory = 'Red';
  if (percentage >= 75) {
    colorCategory = 'Green';
  } else if (percentage >= 50) {
    colorCategory = 'Yellow';
  }

  candidate.score = score;
  candidate.totalQuestions = targetCount;
  candidate.percentage = percentage;
  candidate.colorCategory = colorCategory;
  candidate.status = 'Completed';
  candidate.completedAt = new Date();
  await candidate.save();

  await syncCandidateToRecruitment(candidate);

  return {
    score,
    totalQuestions: targetCount,
    percentage,
    colorCategory,
  };
};

// Helper: Perform evaluation & submit
const performSubmission = async (candidate, res, next) => {
  try {
    const graded = await gradeAndFinalizeCandidate(candidate);

    return res.status(200).json({
      success: true,
      message: 'Assessment submitted successfully.',
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        ...graded,
        tabSwitchCount: candidate.tabSwitchCount,
        status: candidate.status,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// 8. Submit Assessment Endpoint
const submitAssessment = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const { answers } = req.body;

    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Candidate not found', 404));
    }

    // Merge any final answers received in body
    if (answers && typeof answers === 'object') {
      if (!candidate.answers) candidate.answers = new Map();
      Object.entries(answers).forEach(([k, v]) => {
        if (v) candidate.answers.set(String(k), String(v).toUpperCase());
      });
    }

    if (candidate.status === 'Completed') {
      return res.status(200).json({
        success: true,
        message: 'Assessment was already submitted.',
        data: {
          candidateCode: candidate.candidateCode,
          fullName: candidate.fullName,
          score: candidate.score,
          totalQuestions: candidate.totalQuestions,
          percentage: candidate.percentage,
          colorCategory: candidate.colorCategory,
          tabSwitchCount: candidate.tabSwitchCount,
          status: candidate.status,
        },
      });
    }

    return await performSubmission(candidate, res, next);
  } catch (err) {
    return next(err);
  }
};

// 9. Get Assessment Result
const getAssessmentResult = async (req, res, next) => {
  try {
    const { candidateCode } = req.params;
    const candidate = await AssessmentCandidate.findOne({ candidateCode: candidateCode.toUpperCase() });
    if (!candidate) {
      return next(new AppError('Candidate not found', 404));
    }

    return res.status(200).json({
      success: true,
      data: {
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        email: candidate.email,
        positionAppliedFor: candidate.positionAppliedFor,
        driveLocation: candidate.driveLocation,
        score: candidate.score,
        totalQuestions: candidate.totalQuestions,
        percentage: candidate.percentage,
        colorCategory: candidate.colorCategory,
        status: candidate.status,
        completedAt: candidate.completedAt,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const adminResetCandidatePassword = async (req, res, next) => {
  try {
    const { candidateId, email, candidateCode, newPassword, sendEmail = true } = req.body || {};
    const plainPassword = String(newPassword || '').trim();
    if (!plainPassword || plainPassword.length < 6) {
      return next(new AppError('New password must be at least 6 characters long.', 400));
    }

    const orQueries = [];
    if (candidateId && mongoose.isValidObjectId(candidateId)) {
      orQueries.push({ interviewId: candidateId }, { _id: candidateId });
    }
    if (email) {
      orQueries.push({ email: String(email).trim().toLowerCase() });
    }
    if (candidateCode) {
      orQueries.push({ candidateCode: String(candidateCode).trim().toUpperCase() });
    }

    if (!orQueries.length) {
      return next(new AppError('Candidate ID, email, or candidate code is required.', 400));
    }

    let candidate = await AssessmentCandidate.findOne({ $or: orQueries }).sort({ updatedAt: -1 });
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(plainPassword, salt);

    if (!candidate) {
      let rec = null;
      if (candidateId && mongoose.isValidObjectId(candidateId)) {
        rec = await Interview.findById(candidateId).lean();
      }
      if (!rec && email) {
        rec = await Interview.findOne({ email: String(email).trim().toLowerCase() }).lean();
      }
      if (!rec || !rec.email) {
        return next(new AppError('Candidate account not found or missing email address.', 404));
      }

      const generatedCode =
        rec.candidateCode && String(rec.candidateCode).startsWith('WK-')
          ? rec.candidateCode
          : `WK-${crypto.randomBytes(6).toString('hex').toUpperCase()}-2026`;

      candidate = await AssessmentCandidate.create({
        candidateCode: generatedCode,
        fullName: rec.candidateName || 'Candidate',
        email: String(rec.email).trim().toLowerCase(),
        password: hashedPassword,
        mobileNumber: rec.phoneNumber || '0000000000',
        department: rec.department || 'Operations',
        driveLocation: rec.branch || 'Ahmedabad',
        positionAppliedFor: rec.candidatePost || rec.positionAppliedFor || 'Associate',
        assessmentKey: 'tele_caller',
        interviewId: rec._id,
        isEmailVerified: true,
        status: 'Pending',
      });
    } else {
      await AssessmentCandidate.updateMany(
        { $or: orQueries },
        {
          $set: {
            password: hashedPassword,
            isEmailVerified: true,
            verificationOtp: null,
            otpExpiresAt: null,
          },
        }
      );
      candidate.password = hashedPassword;
      candidate.isEmailVerified = true;
    }

    await writeAuditLog(req, 'assessment.password_reset', 'AssessmentCandidate', candidate._id, {
      candidateCode: candidate.candidateCode,
      email: candidate.email,
    });

    let emailSent = false;
    if (sendEmail && candidate.email) {
      try {
        await sendSystemEmail({
          to: candidate.email,
          routeKey: 'assessment',
          subject: 'Vahlay Consulting — Assessment & Pre-Joining Password Reset',
          text: `Dear ${candidate.fullName || 'Candidate'},\n\nYour password for the Vahlay Consulting Assessment & Pre-Joining Portal has been reset by HR.\n\nCandidate ID: ${candidate.candidateCode}\nRegistered Email: ${candidate.email}\nNew Password: ${plainPassword}\n\nPlease use these credentials to sign in.\n\nBest regards,\nVahlay Consulting HR`,
        });
        emailSent = true;
      } catch (mailErr) {
        logger.warn('Failed to send candidate password reset email: ' + mailErr.message);
      }
    }

    return res.json({
      message: emailSent
        ? `Password reset successfully and emailed to ${candidate.email}.`
        : 'Password reset successfully.',
      candidateCode: candidate.candidateCode,
      email: candidate.email,
      emailSent,
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getMetadata,
  registerCandidate,
  verifyEmail,
  resendVerificationOtp,
  loginCandidate,
  adminResetCandidatePassword,
  getAssessmentIntro,
  startOrGetExam,
  saveAnswer,
  recordTabSwitch,
  submitAssessment,
  getAssessmentResult,
  syncCandidateToRecruitment,
  lookupDailyCandidate,
  findMatchingDailyCandidate,
  requireCandidateAuth,
  signCandidateToken,
  gradeAndFinalizeCandidate,
};
