const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const JSZip = require('jszip');
const AppError = require('../utils/AppError');
const {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_TEXT_DOC_EXTENSIONS,
  ALLOWED_PDF_EXTENSIONS,
  isAllowedDocumentFile,
  sanitizeImageBuffer,
  convertUploadedDocumentToPdf,
  normalizePdfFilename,
} = require('../utils/documentSanitizer');

const uploadDir = path.resolve(__dirname, '../../uploads/chat');
fs.mkdirSync(uploadDir, { recursive: true });

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic']);
const SPREADSHEET_EXTS = new Set(['.xls', '.xlsx']);
const SPREADSHEET_MIMES = new Set([
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);

const isSpreadsheetFile = (file) => {
  const ext = path.extname(String(file?.originalname || '')).toLowerCase();
  const mime = String(file?.mimetype || '').toLowerCase().split(';')[0].trim();
  return SPREADSHEET_EXTS.has(ext) && (!mime || SPREADSHEET_MIMES.has(mime));
};

const validateSpreadsheetBuffer = async (buffer, ext) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Uploaded spreadsheet is empty', 400, 'EMPTY_FILE');
  }
  if (ext === '.xlsx') {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new AppError('File extension is .xlsx, but contents are not a valid Excel workbook', 400, 'INVALID_FILE_SIGNATURE');
    }
    try {
      const zip = await JSZip.loadAsync(buffer);
      if (zip.file('xl/vbaProject.bin')) {
        throw new AppError('Macro-enabled workbooks are not allowed for security reasons', 400, 'UNSAFE_FILE_CONTENT');
      }
      if (!zip.file('[Content_Types].xml')) {
        throw new AppError('Uploaded .xlsx file is missing workbook metadata', 400, 'INVALID_FILE_SIGNATURE');
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Uploaded .xlsx file is corrupted', 400, 'CORRUPT_FILE');
    }
  } else if (ext === '.xls') {
    const oleHeader = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    const matches = oleHeader.every((b, idx) => buffer[idx] === b);
    if (!matches) {
      throw new AppError('File extension is .xls, but contents are not a valid Excel workbook', 400, 'INVALID_FILE_SIGNATURE');
    }
  }
};

const fileFilter = (_req, file, callback) => {
  if (isAllowedDocumentFile(file) || isSpreadsheetFile(file)) {
    return callback(null, true);
  }
  return callback(new AppError('Unsupported file type. Allowed: PDF, Word/text documents, images, and Excel spreadsheets', 400, 'INVALID_FILE_TYPE'));
};

const baseMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter,
});

const single = (fieldName) => {
  const parseFile = baseMulter.single(fieldName);
  return (req, res, next) => {
    parseFile(req, res, async (multerErr) => {
      if (multerErr) return next(multerErr);
      if (!req.file) return next();

      try {
        const ext = path.extname(String(req.file.originalname || '')).toLowerCase();

        // Keep spreadsheets (.xls/.xlsx) as-is per user requirement, with signature validation
        if (SPREADSHEET_EXTS.has(ext)) {
          await validateSpreadsheetBuffer(req.file.buffer, ext);
          const filename = `chat-${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`;
          await fs.promises.writeFile(path.join(uploadDir, filename), req.file.buffer);
          req.file.filename = filename;
          req.file.path = path.join(uploadDir, filename);
          req.file.mimetype = ext === '.xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'application/vnd.ms-excel';
          return next();
        }

        // Keep inline chat images previewable while stripping EXIF/metadata/hidden payloads
        if (ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
          const sanitized = await sanitizeImageBuffer(req.file.buffer);
          const filename = `chat-${Date.now()}-${crypto.randomBytes(10).toString('hex')}${sanitized.ext}`;
          await fs.promises.writeFile(path.join(uploadDir, filename), sanitized.buffer);
          req.file.filename = filename;
          req.file.path = path.join(uploadDir, filename);
          req.file.buffer = sanitized.buffer;
          req.file.mimetype = sanitized.mimeType;
          req.file.size = sanitized.buffer.length;
          return next();
        }

        // Convert uploaded documents (PDF, DOC, DOCX, TXT, RTF) to sanitized PDF
        if (ALLOWED_PDF_EXTENSIONS.has(ext) || ALLOWED_TEXT_DOC_EXTENSIONS.has(ext)) {
          const converted = await convertUploadedDocumentToPdf(req.file);
          const filename = `chat-${Date.now()}-${crypto.randomBytes(10).toString('hex')}.pdf`;
          await fs.promises.writeFile(path.join(uploadDir, filename), converted.buffer);
          converted.filename = filename;
          converted.path = path.join(uploadDir, filename);
          converted.originalname = normalizePdfFilename(req.file.originalname, 'attachment');
          req.file = converted;
          return next();
        }

        return next(new AppError('Unsupported file type', 400, 'INVALID_FILE_TYPE'));
      } catch (err) {
        return next(err);
      }
    });
  };
};

module.exports = {
  upload: { single },
  isImage: (mime) => IMAGE_MIMES.has(mime),
};
