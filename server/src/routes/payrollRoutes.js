const express = require('express');
const router = express.Router();
const {
  generatePayrollBatch,
  getAllPayroll,
  updatePayrollStatus,
  getMyPayroll,
  saveSalarySlip,
  emailSalarySlip,
  deletePayrollSlip,
  getPayrollLetterhead,
  updatePayrollLetterhead,
} = require('../controllers/payrollController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/letterhead', getPayrollLetterhead);
router.put('/letterhead', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), updatePayrollLetterhead);
router.get('/my', getMyPayroll);
router.get('/', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read', 'payroll.write'] }), getAllPayroll);
router.post('/generate', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.create'] }), generatePayrollBatch);
router.post('/slip', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), saveSalarySlip);
router.post('/:id/email', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), emailSalarySlip);
router.put('/:id', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), updatePayrollStatus);
router.delete('/:id', authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] }), deletePayrollSlip);

module.exports = router;
