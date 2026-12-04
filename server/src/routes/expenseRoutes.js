const express = require('express');
const {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseFile,
  getExpenseConfigs,
  createExpenseConfig,
  deleteExpenseConfig,
  getPgResidents,
  createPgResident,
  updatePgResident,
  deletePgResident,
  createPgPayment,
  updatePgPaymentStatus,
  deletePgPayment,
} = require('../controllers/expenseController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');
const { createDocumentUpload } = require('../middleware/documentUploadMiddleware');

const router = express.Router();

const upload = createDocumentUpload({ maxBytes: 15 * 1024 * 1024 });

const readAccess = authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read', 'payroll.write'] });
const writeAccess = authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] });

router.use(protect);

// Serve stored receipts & Aadhaar documents from MongoDB
router.get('/file/:kind/:id', readAccess, getExpenseFile);

// Configs (Category History & Transaction Types)
router.get('/configs', readAccess, getExpenseConfigs);
router.post('/configs', writeAccess, createExpenseConfig);
router.delete('/configs/:id', writeAccess, deleteExpenseConfig);

// PG Residents & Payments
router.get('/pg/residents', readAccess, getPgResidents);
router.post('/pg/residents', writeAccess, upload.single('aadhaar'), createPgResident);
router.put('/pg/residents/:id', writeAccess, upload.single('aadhaar'), updatePgResident);
router.delete('/pg/residents/:id', writeAccess, deletePgResident);
router.post('/pg/payments', writeAccess, upload.single('receipt'), createPgPayment);
router.patch('/pg/payments/:id', writeAccess, updatePgPaymentStatus);
router.put('/pg/payments/:id', writeAccess, updatePgPaymentStatus);
router.delete('/pg/payments/:id', writeAccess, deletePgPayment);

// General Expense Ledger (Vahlay Consulting / Pg Expense / Other Expense)
router.get('/', readAccess, getExpenses);
router.post('/', writeAccess, upload.single('receipt'), createExpense);
router.put('/:id', writeAccess, upload.single('receipt'), updateExpense);
router.delete('/:id', writeAccess, deleteExpense);

module.exports = router;
