const express = require('express');
const {
  getAllAgreements,
  getAgreementById,
  getPublicAgreement,
  createOrUpdateAgreement,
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
} = require('../controllers/agreementController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');
const { createDocumentUpload } = require('../middleware/documentUploadMiddleware');

const router = express.Router();

const upload = createDocumentUpload({ maxBytes: 25 * 1024 * 1024 });

// Public routes for candidate online viewing and signing & pre-joining dossier
router.get('/public/:id/documents/:docId', downloadPublicAgreementDoc);
router.get('/public/:id', getPublicAgreement);
router.post('/public/:id/sign', signAgreement);
router.post('/pre-joining/public/login', loginPublicPreJoining);
router.get('/pre-joining/doc/:candidateId/:fieldName', downloadPreJoiningDoc);
router.get('/pre-joining/public/:id', getPublicPreJoiningCandidate);
router.post('/pre-joining/public/upload', requirePreJoiningAuth, upload.single('file'), uploadAgreementDoc);
router.post('/pre-joining/public', submitPublicPreJoiningForm);
router.post('/pre-joining/public/:id', submitPublicPreJoiningForm);

// Protected routes for administration and recruitment management
router.use(protect);

router.post(
  '/pre-joining/:candidateId/send-email',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.write', 'recruitment.create'] }),
  sendPreJoiningEmailHandler
);

router.get(
  '/stats',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.read'] }),
  getAgreementStats
);

router.get(
  '/',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.read'] }),
  getAllAgreements
);

router.get(
  '/:id/documents/:docId',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.read'] }),
  downloadAgreementDoc
);

router.get(
  '/:id',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.read'] }),
  getAgreementById
);

router.post(
  '/upload-doc',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.write'] }),
  upload.single('file'),
  uploadAgreementDoc
);

router.post(
  '/',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.write'] }),
  createOrUpdateAgreement
);

router.put(
  '/:id',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.write'] }),
  createOrUpdateAgreement
);

router.post(
  '/:id/resend-email',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr', 'recruiter'], permissions: ['recruitment.write'] }),
  resendAgreementEmail
);

router.delete(
  '/:id',
  authorizeAccess({ roles: ['admin', 'super admin', 'hr'], permissions: ['recruitment.write'] }),
  deleteAgreement
);

module.exports = router;
