const path = require('path');
const { eq } = require('drizzle-orm');
const { getDb } = require('../../config/db');
const { storedFiles } = require('../../db/schema');
const { generateId } = require('../../db/helpers');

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

const saveStoredFile = async (file) => {
  const parsed = toStoredFile(file);
  if (!parsed) return null;
  const db = getDb();
  const id = generateId();
  await db.insert(storedFiles).values({
    id,
    data: parsed.data,
    mimeType: parsed.mimeType,
    originalName: parsed.originalName,
    size: parsed.size,
    uploadedAt: parsed.uploadedAt,
  });
  return {
    storageFileId: id,
    mimeType: parsed.mimeType,
    originalName: parsed.originalName,
    size: parsed.size,
    uploadedAt: parsed.uploadedAt,
  };
};

const getStoredFileBuffer = async (storageFileId) => {
  if (!storageFileId) return null;
  const db = getDb();
  const [row] = await db.select().from(storedFiles).where(eq(storedFiles.id, String(storageFileId))).limit(1);
  return row ? row.data : null;
};

const deleteStoredFile = async (storageFileId) => {
  if (!storageFileId) return;
  const db = getDb();
  await db.delete(storedFiles).where(eq(storedFiles.id, String(storageFileId)));
};

const toBuffer = (value) => {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value.buffer && Buffer.isBuffer(value.buffer)) return value.buffer;
  if (value.buffer && ArrayBuffer.isView(value.buffer)) {
    return Buffer.from(value.buffer.buffer, value.buffer.byteOffset, value.buffer.byteLength);
  }
  if (value.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
  if (typeof value === 'string') {
    return Buffer.from(value, 'base64');
  }
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || Array.isArray(value)) {
    return Buffer.from(value);
  }
  return null;
};

const sendStoredFile = async (res, storedFile, { disposition = 'inline', fallbackName = 'document' } = {}) => {
  let buf = toBuffer(storedFile?.data);
  if ((!buf || !buf.length) && storedFile?.storageFileId) {
    buf = toBuffer(await getStoredFileBuffer(storedFile.storageFileId));
  }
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
  inferMimeType,
  toStoredFile,
  saveStoredFile,
  getStoredFileBuffer,
  deleteStoredFile,
  toBuffer,
  sendStoredFile,
};
