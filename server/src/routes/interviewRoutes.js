const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/interviewController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');
const { createDocumentUpload } = require('../middleware/documentUploadMiddleware');

const upload = createDocumentUpload({ maxBytes: 25 * 1024 * 1024 });

const roles = ['admin', 'super admin', 'recruiter', 'hr'];
router.use(protect);
router.get('/', authorizeAccess({ roles, permissions: ['recruitment.read'] }), getInterviews);
router.get('/candidates', authorizeAccess({ roles, permissions: ['recruitment.read'] }), getInterviews);
router.get('/joining-schedules', authorizeAccess({ roles, permissions: ['recruitment.read'] }), getJoiningSchedules);
router.put('/joining-schedules', authorizeAccess({ roles, permissions: ['recruitment.write', 'recruitment.create'] }), saveJoiningSchedules);
router.get('/:id/cv', authorizeAccess({ roles, permissions: ['recruitment.read'] }), downloadCandidateCv);
router.get('/:id', authorizeAccess({ roles, permissions: ['recruitment.read'] }), getInterviewById);
router.post(
  '/upload-cv',
  authorizeAccess({ roles, permissions: ['recruitment.write', 'recruitment.create'] }),
  upload.single('file'),
  uploadCandidateCv
);
router.post('/bulk-import', authorizeAccess({ roles, permissions: ['recruitment.create'] }), bulkImportInterviews);
router.post('/', authorizeAccess({ roles, permissions: ['recruitment.create'] }), createInterview);
router.post('/:id/probation-decision', authorizeAccess({ roles, permissions: ['recruitment.write'] }), decideProbation);
router.put('/:id', authorizeAccess({ roles, permissions: ['recruitment.write'] }), updateInterview);
router.delete('/:id', authorizeAccess({ roles, permissions: ['recruitment.delete'] }), deleteInterview);

module.exports = router;
