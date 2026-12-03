const express = require('express');
const {
  getMyReminders,
  getDueReminders,
  createReminder,
  dismissReminder,
  snoozeReminder,
  deleteReminder,
} = require('../controllers/reminderController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', getMyReminders);
router.get('/due', getDueReminders);
router.post('/', createReminder);
router.patch('/:id/dismiss', dismissReminder);
router.patch('/:id/snooze', snoozeReminder);
router.delete('/:id', deleteReminder);

module.exports = router;
