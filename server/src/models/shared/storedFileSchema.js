const mongoose = require('mongoose');
const path = require('path');

const MIME_BY_EXT = new Map([
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.txt', 'text/plain'],
  ['.doc', 'application/msword'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['.rtf', 'application/rtf'],
]);

const storedFileSchema = new mongoose.Schema(
  {
    data: { type: Buffer, select: false },
    mimeType: { type: String, trim: true, maxlength: 150, default: 'application/octet-stream' },
    originalName: { type: String, trim: true, maxlength: 255, default: '' },
    size: { type: Number, min: 0, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const inferMimeType = (filename, fallback = 'application/octet-stream') => {
  const ext = path.extname(String(filename || '')).toLowerCase();
  return MIME_BY_EXT.get(ext) || fallback;
};

const toStoredFile = (file) => {
  if (!file || !file.buffer) return null;
  return {
    data: file.buffer,
    mimeType: String(file.mimetype || inferMimeType(file.originalname)).trim().slice(0, 150),
    originalName: String(file.originalname || 'file').trim().slice(0, 255),
    size: Number.isFinite(Number(file.size)) ? Number(file.size) : file.buffer.length,
    uploadedAt: new Date(),
  };
};

const toBuffer = (value) => {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value.buffer && Buffer.isBuffer(value.buffer)) return value.buffer;
  if (value.buffer && ArrayBuffer.isView(value.buffer)) {
    return Buffer.from(value.buffer.buffer, value.buffer.byteOffset, value.buffer.byteLength);
  }
  if (value._bsontype === 'Binary' && value.buffer) {
    return Buffer.from(value.buffer);
  }
  if (value.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || Array.isArray(value) || typeof value === 'string') {
    return Buffer.from(value);
  }
  return null;
};

const sendStoredFile = (res, storedFile, { disposition = 'inline', fallbackName = 'document' } = {}) => {
  const buf = toBuffer(storedFile?.data);
  if (!buf || !buf.length) return false;
  const filename = String(storedFile.originalName || storedFile.fileName || storedFile.name || fallbackName)
    .replace(/[\r\n"]/g, '_')
    .trim() || fallbackName;
  res.setHeader('Content-Type', storedFile.mimeType || storedFile.type || inferMimeType(filename));
  res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(filename)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(buf);
  return true;
};

module.exports = {
  storedFileSchema,
  inferMimeType,
  toStoredFile,
  toBuffer,
  sendStoredFile,
};
