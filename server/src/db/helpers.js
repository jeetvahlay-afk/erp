const crypto = require('crypto');

const HEX_24_REGEX = /^[0-9a-fA-F]{24}$/;
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Generates a 24-character hex ID compatible with existing frontend expectations.
 */
const generateId = () => crypto.randomBytes(12).toString('hex');

/**
 * Checks whether a value is a valid record ID (24-hex or UUID).
 */
const isValidId = (value) => {
  if (!value) return false;
  const str = String(value).trim();
  return HEX_24_REGEX.test(str) || UUID_REGEX.test(str);
};

/**
 * Normalizes a database row to include `_id` alongside `id` for API compatibility.
 */
const toApiDoc = (row, { omit = [] } = {}) => {
  if (!row || typeof row !== 'object') return row;
  const result = { ...row };
  if (result.id !== undefined && result._id === undefined) {
    result._id = result.id;
  }
  for (const key of omit) {
    delete result[key];
  }
  return result;
};

const toApiList = (rows, options = {}) => {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => toApiDoc(row, options));
};

const toIdString = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && (value.id || value._id)) return String(value.id || value._id);
  return String(value);
};

module.exports = {
  generateId,
  isValidId,
  toApiDoc,
  toApiList,
  toIdString,
};
