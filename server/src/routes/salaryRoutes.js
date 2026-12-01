const express = require('express');
const {
  getSalaryRoster,
  getSalaryStructure,
  upsertSalaryStructure,
  getSalaryAccessStatus,
  verifySalaryAccess,
  updateSalaryAccessCredentials,
} = require('../controllers/salaryController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(protect);
router.get('/roster', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read'] }), getSalaryRoster);
router.get('/access/status', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read'] }), getSalaryAccessStatus);
router.post('/access/verify', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read'] }), verifySalaryAccess);
router.put('/access/credentials', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), updateSalaryAccessCredentials);
router.get('/:userId', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read'] }), getSalaryStructure);
router.post('/', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), upsertSalaryStructure);

module.exports = router;
