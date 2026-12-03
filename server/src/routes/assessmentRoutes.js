const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { createDocumentUpload } = require('../middleware/documentUploadMiddleware');
const assessmentController = require('../controllers/assessmentController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const upload = createDocumentUpload({ maxBytes: 30 * 1024 * 1024 });

const safeApiKeyEqual = (provided, expected) => {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const provBuf = Buffer.from(provided);
  const expBuf = Buffer.from(expected);
  if (provBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(provBuf, expBuf);
};

// API Key verification middleware for dedicated assessment portal
const requireAssessmentApiKey = (req, res, next) => {
  const configuredKey = env.assessmentApiKey;
  if (!configuredKey) {
    if (env.nodeEnv === 'test') return next();
    return next(new AppError('Assessment API key is not configured.', 500, 'API_KEY_NOT_CONFIGURED'));
  }

  const clientKey = req.headers['x-assessment-api-key'] || req.headers['x-api-key'] || req.query.apiKey;
  if (clientKey && safeApiKeyEqual(clientKey, configuredKey)) {
    return next();
  }

  return next(new AppError('Invalid or missing assessment API key. Access denied.', 401, 'INVALID_API_KEY'));
};

// Admin/HR candidate password reset for Assessment & Pre-Joining Portal
router.post(
  '/admin/reset-password',
  protect,
  authorizeAccess({
    roles: ['admin', 'super admin', 'hr', 'recruiter'],
    permissions: ['recruitment.write', 'recruitment.create'],
  }),
  assessmentController.adminResetCandidatePassword
);

router.use(requireAssessmentApiKey);

// Metadata (positions, drive locations, departments)
router.get('/metadata', assessmentController.getMetadata);

// Verify & lookup existing candidate in Daily Candidate Update by Email + Mobile Number
router.post('/lookup-daily-candidate', assessmentController.lookupDailyCandidate);

// Candidate Registration (with optional CV upload)
router.post('/register', upload.single('cv'), assessmentController.registerCandidate);

// Gmail Confirmation / OTP Verification (Assessment Stage 2)
router.post('/verify-email', assessmentController.verifyEmail);
router.post('/resend-otp', assessmentController.resendVerificationOtp);

// Desk Sign-In (with Gmail & password)
router.post('/login', assessmentController.loginCandidate);

// Assessment Intro & rules
router.get('/:candidateCode/intro', assessmentController.requireCandidateAuth, assessmentController.getAssessmentIntro);

// Start or resume assessment & get questions (stripping correct answers)
router.get('/:candidateCode/exam', assessmentController.requireCandidateAuth, assessmentController.startOrGetExam);

// Realtime save individual answer
router.post('/:candidateCode/answer', assessmentController.requireCandidateAuth, assessmentController.saveAnswer);

// Tab switch detection (anti-cheat: triggers auto-submit on 3 switches)
router.post('/:candidateCode/tab-switch', assessmentController.requireCandidateAuth, assessmentController.recordTabSwitch);

// Final Submit
router.post('/:candidateCode/submit', assessmentController.requireCandidateAuth, assessmentController.submitAssessment);

// Result page
router.get('/:candidateCode/result', assessmentController.requireCandidateAuth, assessmentController.getAssessmentResult);

module.exports = router;
