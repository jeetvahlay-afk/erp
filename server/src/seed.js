const crypto = require('crypto');
const { connectDB, closeDB } = require('./config/db');
const User = require('./models/User');
const Role = require('./models/Role');
const logger = require('./utils/logger');

const seed = async () => {
  await connectDB();

  const defaultRoles = [
    { name: 'super admin', description: 'Full access to all system features.', isSystem: true },
    { name: 'admin', description: 'Administrative access.', isSystem: true },
    { name: 'user', description: 'Standard employee access.', isSystem: true },
  ];

  for (const roleDef of defaultRoles) {
    await Role.findOneAndUpdate(
      { name: roleDef.name },
      { $setOnInsert: roleDef },
      { upsert: true }
    );
  }

  const email = process.env.SEED_ADMIN_EMAIL || 'superadmin@erp.local';
  let admin = await User.findOne({ email });
  if (!admin) {
    const generatedPassword = process.env.SEED_ADMIN_PASSWORD || `${crypto.randomBytes(9).toString('base64url')}A1`;
    admin = await User.create({
      name: 'System Super Admin',
      username: 'admin',
      email,
      password: generatedPassword,
      role: 'super admin',
    });
    logger.warn('Initial super admin created. Store this password securely and rotate it immediately.', { email, generatedPassword });
  } else {
    logger.info('Super admin already exists', { email });
  }
};

seed()
  .then(() => closeDB())
  .catch(async (error) => {
    logger.error('Seed failed', { error: error.stack });
    await closeDB().catch(() => {});
    process.exitCode = 1;
  });
