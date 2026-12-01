const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { isRestrictedScopeUser, getDepartmentScopedUserIds } = require('../utils/departmentScope');

const getAuditLogs = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const query = {};
  if (isRestrictedScopeUser(req.user)) {
    const deptUserIds = await getDepartmentScopedUserIds(req.user);
    query.actor = { $in: deptUserIds };
  }
  if (req.query.action) query.action = req.query.action;
  if (req.query.entityType) query.entityType = req.query.entityType;

  const isIso = (val) => /^\d{4}-\d{2}-\d{2}$/.test(String(val || ''));
  if (isIso(req.query.from) || isIso(req.query.to)) {
    query.createdAt = {};
    if (isIso(req.query.from)) {
      query.createdAt.$gte = new Date(`${req.query.from}T00:00:00.000Z`);
    }
    if (isIso(req.query.to)) {
      query.createdAt.$lte = new Date(`${req.query.to}T23:59:59.999Z`);
    }
  }

  if (req.query.search) {
    const regex = new RegExp(String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [
      { action: regex },
      { entityType: regex },
      { requestId: regex },
    ];
  }

  const [items, total] = await Promise.all([
    AuditLog.find(query)
      .populate('actor', 'name employeeId email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(query),
  ]);
  res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

module.exports = { getAuditLogs };
