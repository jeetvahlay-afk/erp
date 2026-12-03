const path = require('path');
const env = require('../config/env');
const { createDocumentUpload } = require('./documentUploadMiddleware');

const uploadDir = path.resolve(__dirname, '../../uploads/leaves');

module.exports = createDocumentUpload({
  maxBytes: env.uploadMaxBytes,
  diskDir: uploadDir,
  diskPrefix: 'leave',
});
