const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { transformSensitive, MASK } = require('../utils/crypto');
const { writeAuditLog } = require('../services/auditService');
const { sendSystemEmail } = require('../services/mailService');

const publicConfig = (settings) => transformSensitive(settings?.config || {}, 'mask');

const detectProviderFromHost = (host = '') => {
  const h = String(host).toLowerCase();
  if (h.includes('gmail')) return 'gmail';
  if (h.includes('office365') || h.includes('outlook')) return 'outlook';
  if (h.includes('zoho')) return 'zoho';
  if (h.includes('yahoo')) return 'yahoo';
  return 'custom';
};

const getEnvMailAccount = () => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const port = Number(process.env.SMTP_PORT) || 587;
  const isExplicitSecure = process.env.SMTP_SECURE === 'true' || String(process.env.SMTP_SECURE).toLowerCase() === 'true';
  const secure = port === 465 || (isExplicitSecure && port !== 587);
  return {
    id: 'env-primary',
    provider: detectProviderFromHost(process.env.SMTP_HOST),
    accountName: process.env.SMTP_FROM_NAME || 'System Env Mail',
    fromName: process.env.SMTP_FROM_NAME || 'Vahlay Consulting',
    smtpHost: process.env.SMTP_HOST,
    smtpPort: port,
    secure,
    smtpUser: process.env.SMTP_USER,
    smtpPass: MASK,
    isEnvDefault: true,
  };
};

const getAllSettings = asyncHandler(async (_req, res) => {
  const settings = await Settings.find({}).sort({ type: 1 }).lean();
  res.json(settings.map((item) => ({ ...item, config: publicConfig(item) })));
});

const getSettings = asyncHandler(async (req, res) => {
  const type = validators.requiredString(req.params.type, 'type', { max: 80 }).toLowerCase();
  const settings = await Settings.findOne({ type }).lean();
  if (type === 'mail') {
    const dbAccounts = Array.isArray(settings?.config) ? publicConfig(settings) : [];
    const envAccount = getEnvMailAccount();
    if (envAccount && !dbAccounts.some((item) => String(item.id) === 'env-primary')) {
      const hasDefault = dbAccounts.some((item) => item.isDefault);
      return res.json([...dbAccounts, { ...envAccount, isDefault: !hasDefault }]);
    }
    return res.json(dbAccounts);
  }
  res.json(settings ? publicConfig(settings) : (type === 'breaks' || type === 'shifts' ? [] : {}));
});

const updateSettings = asyncHandler(async (req, res) => {
  const type = validators.requiredString(req.params.type, 'type', { max: 80 }).toLowerCase();
  if (!req.body || typeof req.body !== 'object') throw new AppError('Configuration payload must be an object or array', 400, 'INVALID_CONFIG');
  const existing = await Settings.findOne({ type });
  const payload = type === 'mail' && Array.isArray(req.body)
    ? req.body.filter((item) => !item?.isEnvDefault)
    : req.body;
  const encryptedConfig = transformSensitive(payload, 'encrypt', existing?.config);

  const settings = await Settings.findOneAndUpdate(
    { type },
    { $set: { config: encryptedConfig, updatedBy: req.user._id } },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog(req, 'settings.updated', 'Settings', settings._id, { type });
  res.json({ message: 'Settings updated successfully', config: publicConfig(settings) });
});


const testMailSettings = asyncHandler(async (req, res) => {
  const recipient = validators.email(req.body.recipient || req.user.email);
  const accountId = validators.optionalString(req.body.accountId, 'accountId', { max: 120 });
  const result = await sendSystemEmail({
    to: recipient,
    accountId,
    routeKey: accountId ? undefined : 'system',
    subject: '[TeamHub ERP] SMTP configuration test',
    text: `This test confirms that TeamHub ERP can send email through the selected SMTP account.

Requested by: ${req.user.name} (${req.user.email})`,
  });
  await writeAuditLog(req, 'settings.mail_tested', 'Settings', undefined, { recipient, accountId });
  res.json({ message: `Test email accepted for delivery to ${recipient}`, accepted: result.accepted });
});

module.exports = { getSettings, getAllSettings, updateSettings, testMailSettings };
