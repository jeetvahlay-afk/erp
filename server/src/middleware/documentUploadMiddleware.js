const multer = require('multer');
const env = require('../config/env');

const allowed = new Map([['application/pdf', '.pdf'], ['image/jpeg', '.jpg'], ['image/png', '.png'], ['text/plain', '.txt']]);
const storage = multer.memoryStorage();
const fileFilter = (_req, file, cb) => allowed.has(file.mimetype) ? cb(null, true) : cb(new Error('Only PDF, JPEG, PNG, and text documents are allowed'));
module.exports = multer({ storage, limits: { fileSize: env.uploadMaxBytes, files: 1 }, fileFilter });
