const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseConfigs,
  createExpenseConfig,
  deleteExpenseConfig,
  getPgResidents,
  createPgResident,
  updatePgResident,
  deletePgResident,
  createPgPayment,
  deletePgPayment,
} = require('../controllers/expenseController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');
const AppError = require('../utils/AppError');

const router = express.Router();

const uploadDir = path.resolve(__dirname, '../../uploads/expenses');
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `exp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME_TYPES.has(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      cb(new AppError('Only PDF, JPG, PNG, and WebP files are allowed', 400, 'INVALID_FILE_TYPE'));
    }
  },
});

const readAccess = authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.read', 'payroll.write'] });
const writeAccess = authorizeAccess({ roles: ['admin', 'super admin'], permissions: ['payroll.write'] });

router.use(protect);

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
router.delete('/pg/payments/:id', writeAccess, deletePgPayment);

// General Expense Ledger (Vahlay Consulting / Pg Expense / Other Expense)
router.get('/', readAccess, getExpenses);
router.post('/', writeAccess, upload.single('receipt'), createExpense);
router.put('/:id', writeAccess, upload.single('receipt'), updateExpense);
router.delete('/:id', writeAccess, deleteExpense);

module.exports = router;
