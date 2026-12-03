const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const {
  isAllowedDocumentFile,
  convertUploadedDocumentToPdf,
} = require('../utils/documentSanitizer');

const INVALID_DOC_MESSAGE =
  'Only PDF, documents (DOC, DOCX, TXT, RTF), and images (PNG, JPG, JPEG, WebP, GIF, TIFF, AVIF, HEIC) are allowed';

const createDocumentUpload = ({
  maxBytes = env.uploadMaxBytes,
  diskDir = null,
  diskPrefix = 'doc',
} = {}) => {
  if (diskDir) {
    fs.mkdirSync(diskDir, { recursive: true });
  }

  const instance = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!isAllowedDocumentFile(file)) {
        return cb(new AppError(INVALID_DOC_MESSAGE, 400, 'INVALID_FILE_TYPE'));
      }
      return cb(null, true);
    },
  });

  const single = (fieldName) => {
    const parseFile = instance.single(fieldName);
    return (req, res, next) => {
      parseFile(req, res, async (multerErr) => {
        if (multerErr) return next(multerErr);
        if (!req.file) return next();

        try {
          const converted = await convertUploadedDocumentToPdf(req.file);
          if (diskDir) {
            const filename = `${diskPrefix}-${Date.now()}-${crypto.randomBytes(12).toString('hex')}.pdf`;
            const targetPath = path.join(diskDir, filename);
            await fs.promises.writeFile(targetPath, converted.buffer);
            converted.filename = filename;
            converted.path = targetPath;
          }
          req.file = converted;
          return next();
        } catch (err) {
          return next(err);
        }
      });
    };
  };

  return { single };
};

const defaultDocumentUpload = createDocumentUpload();

module.exports = {
  single: defaultDocumentUpload.single,
  createDocumentUpload,
};
