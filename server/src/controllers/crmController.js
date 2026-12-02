const CRMLead = require('../models/CRMLead');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const {
  isDepartmentScopedUser,
  isSelfScopedUser,
  buildDepartmentUserQuery,
  getDepartmentScopedUserIds,
} = require('../utils/departmentScope');

const INDUSTRIES = [
  'Construction & Architecture',
  'Recruitment, Staffing & HR',
  'Manufacturing & Industrial',
  'Sales Calling',
];
const STAGES = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const SOURCES = ['Direct', 'Referral', 'Website', 'Cold call', 'LinkedIn', 'Trade show', 'Other'];
const INTERACTION_TYPES = ['call', 'email', 'meeting', 'note'];
const CALL_OUTCOMES = ['connected', 'no-answer', 'voicemail', 'follow-up'];
const EDITABLE_FIELDS = new Set([
  'company', 'contactName', 'email', 'phone', 'industry', 'source',
  'stage', 'priority', 'expectedValue', 'nextFollowUpAt', 'notes', 'assignedTo',
]);

const isAdministrator = (user) => ['admin', 'super admin']
  .includes(String(user?.role || '').trim().toLowerCase());

const canManageCRM = (user) => (
  isAdministrator(user)
  || (Array.isArray(user?.permissions)
    && (user.permissions.includes('*') || user.permissions.includes('crm.manage')))
);

const getLeadScope = async (user) => {
  if (!canManageCRM(user)) return { assignedTo: user._id };
  if (isSelfScopedUser(user)) return { assignedTo: user._id };
  if (isDepartmentScopedUser(user)) {
    const userIds = await getDepartmentScopedUserIds(user, { deletedAt: null });
    return { assignedTo: { $in: userIds || [] } };
  }
  return {};
};

const getScopedActiveUser = async (user, userId) => {
  validators.objectId(userId, 'assignedTo');
  const userQuery = buildDepartmentUserQuery(user, {
    _id: userId,
    isActive: true,
    deletedAt: null,
    role: { $nin: ['admin', 'super admin'] },
  });
  const assignee = await User.findOne(userQuery).select('_id').lean();
  validators.ensure(assignee, 'Selected team member is unavailable or outside your team', 'assignedTo');
  return assignee._id;
};

const parseOptionalDate = (value, field) => {
  if (value === null || value === '') return null;
  const parsed = new Date(value);
  validators.ensure(!Number.isNaN(parsed.getTime()), `${field} must be a valid date`, field);
  return parsed;
};

const normalizeEmail = (value) => {
  const email = validators.optionalString(value, 'email', { max: 254 });
  if (!email) return '';
  validators.ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'A valid email address is required', 'email');
  return email.toLowerCase();
};

const normalizeLeadFields = async (body, { isCreate, user, mayManage }) => {
  const submittedKeys = Object.keys(body || {});
  const unknownKey = submittedKeys.find((key) => !EDITABLE_FIELDS.has(key));
  validators.ensure(!unknownKey, `Unsupported field: ${unknownKey}`, unknownKey);

  const fields = {};
  if (isCreate || Object.hasOwn(body, 'company')) {
    fields.company = validators.requiredString(body.company, 'company', { max: 160 });
  }
  if (isCreate || Object.hasOwn(body, 'contactName')) {
    fields.contactName = validators.requiredString(body.contactName, 'contactName', { max: 120 });
  }
  if (isCreate || Object.hasOwn(body, 'industry')) {
    fields.industry = validators.enumValue(body.industry, INDUSTRIES, 'industry');
  }
  if (Object.hasOwn(body, 'email')) fields.email = normalizeEmail(body.email);
  else if (isCreate) fields.email = '';
  if (Object.hasOwn(body, 'phone')) {
    fields.phone = validators.optionalString(body.phone, 'phone', { max: 30 }) || '';
  } else if (isCreate) fields.phone = '';
  if (Object.hasOwn(body, 'source')) fields.source = validators.enumValue(body.source, SOURCES, 'source');
  else if (isCreate) fields.source = 'Direct';
  if (Object.hasOwn(body, 'stage')) fields.stage = validators.enumValue(body.stage, STAGES, 'stage');
  else if (isCreate) fields.stage = 'New';
  if (Object.hasOwn(body, 'priority')) {
    fields.priority = validators.enumValue(body.priority, PRIORITIES, 'priority');
  } else if (isCreate) fields.priority = 'Medium';
  if (Object.hasOwn(body, 'expectedValue')) {
    fields.expectedValue = validators.number(body.expectedValue, 'expectedValue', { min: 0, max: 100000000000 });
  } else if (isCreate) fields.expectedValue = 0;
  if (Object.hasOwn(body, 'nextFollowUpAt')) {
    fields.nextFollowUpAt = parseOptionalDate(body.nextFollowUpAt, 'nextFollowUpAt');
  } else if (isCreate) fields.nextFollowUpAt = null;
  if (Object.hasOwn(body, 'notes')) {
    fields.notes = validators.optionalString(body.notes, 'notes', { max: 3000 }) || '';
  } else if (isCreate) fields.notes = '';

  if (Object.hasOwn(body, 'assignedTo')) {
    if (!mayManage && String(body.assignedTo) !== String(user._id)) {
      throw new AppError('Only a CRM manager can assign leads to other team members', 403, 'FORBIDDEN');
    }
    fields.assignedTo = mayManage
      ? await getScopedActiveUser(user, body.assignedTo)
      : user._id;
  } else if (isCreate) {
    fields.assignedTo = user._id;
  }

  return fields;
};

const populateLead = (query) => query
  .populate('assignedTo createdBy', 'name employeeId department role profileImage')
  .populate('interactionHistory.createdBy', 'name employeeId')
  .lean();

const listLeads = asyncHandler(async (req, res) => {
  const query = await getLeadScope(req.user);
  if (req.query.industry) {
    query.industry = validators.enumValue(req.query.industry, INDUSTRIES, 'industry');
  }
  if (req.query.stage) query.stage = validators.enumValue(req.query.stage, STAGES, 'stage');
  if (req.query.search) {
    const search = validators.optionalString(req.query.search, 'search', { max: 120 });
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { company: { $regex: escaped, $options: 'i' } },
        { contactName: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
      ];
    }
  }
  const page = req.query.page === undefined ? 1 : validators.number(req.query.page, 'page', { min: 1, max: 1000000 });
  const limit = req.query.limit === undefined ? 50 : validators.number(req.query.limit, 'limit', { min: 1, max: 100 });
  const total = await CRMLead.countDocuments(query);
  const items = await populateLead(
    CRMLead.find(query)
      .sort({ nextFollowUpAt: 1, updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  );
  res.json({ items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

const getStats = asyncHandler(async (req, res) => {
  const query = await getLeadScope(req.user);
  if (req.query.industry) {
    query.industry = validators.enumValue(req.query.industry, INDUSTRIES, 'industry');
  }
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfDay);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  const [result = { summary: [], byStage: [], byIndustry: [], byOwner: [] }] = await CRMLead.aggregate([
    { $match: query },
    {
      $facet: {
        summary: [{
          $group: {
            _id: null,
            total: { $sum: 1 },
            open: { $sum: { $cond: [{ $in: ['$stage', ['Won', 'Lost']] }, 0, 1] } },
            dueToday: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$nextFollowUpAt', null] },
                      { $gte: ['$nextFollowUpAt', startOfDay] },
                      { $lt: ['$nextFollowUpAt', startOfTomorrow] },
                      { $eq: [{ $in: ['$stage', ['Won', 'Lost']] }, false] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            overdue: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$nextFollowUpAt', null] },
                      { $lt: ['$nextFollowUpAt', startOfDay] },
                      { $eq: [{ $in: ['$stage', ['Won', 'Lost']] }, false] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            calls: {
              $sum: {
                $size: {
                  $filter: {
                    input: { $ifNull: ['$interactionHistory', []] },
                    as: 'interaction',
                    cond: { $eq: ['$$interaction.type', 'call'] },
                  },
                },
              },
            },
            pipelineValue: {
              $sum: { $cond: [{ $in: ['$stage', ['Won', 'Lost']] }, 0, '$expectedValue'] },
            },
            wonValue: { $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, '$expectedValue', 0] } },
          },
        }],
        byStage: [{
          $group: { _id: '$stage', count: { $sum: 1 }, value: { $sum: '$expectedValue' } },
        }],
        byIndustry: [{
          $group: { _id: '$industry', count: { $sum: 1 } },
        }],
        byOwner: [{
          $group: {
            _id: '$assignedTo',
            total: { $sum: 1 },
            open: { $sum: { $cond: [{ $in: ['$stage', ['Won', 'Lost']] }, 0, 1] } },
            won: { $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, 1, 0] } },
            wonValue: { $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, '$expectedValue', 0] } },
          },
        }],
      },
    },
  ]);
  res.json({
    ...(result.summary[0] || {
      total: 0, open: 0, dueToday: 0, overdue: 0, calls: 0, pipelineValue: 0, wonValue: 0,
    }),
    byStage: result.byStage,
    byIndustry: result.byIndustry,
    byOwner: result.byOwner,
  });
});

const getTeam = asyncHandler(async (req, res) => {
  const query = buildDepartmentUserQuery(req.user, {
    isActive: true,
    deletedAt: null,
    role: { $nin: ['admin', 'super admin'] },
  });
  const team = await User.find(query)
    .select('name employeeId department role')
    .sort({ name: 1 })
    .lean();
  res.json(team);
});

const createLead = asyncHandler(async (req, res) => {
  const mayManage = canManageCRM(req.user);
  const fields = await normalizeLeadFields(req.body, { isCreate: true, user: req.user, mayManage });
  const lead = await CRMLead.create({
    ...fields,
    createdBy: req.user._id,
  });
  res.status(201).json(await populateLead(CRMLead.findById(lead._id)));
});

const updateLead = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'lead id');
  const scope = await getLeadScope(req.user);
  const lead = await CRMLead.findOne({ _id: req.params.id, ...scope });
  if (!lead) throw new AppError('Lead not found', 404, 'CRM_LEAD_NOT_FOUND');
  const fields = await normalizeLeadFields(req.body, {
    isCreate: false,
    user: req.user,
    mayManage: canManageCRM(req.user),
  });
  Object.assign(lead, fields);
  await lead.save();
  res.json(await populateLead(CRMLead.findById(lead._id)));
});

const addInteraction = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'lead id');
  const scope = await getLeadScope(req.user);
  const lead = await CRMLead.findOne({ _id: req.params.id, ...scope });
  if (!lead) throw new AppError('Lead not found', 404, 'CRM_LEAD_NOT_FOUND');

  const body = validators.requiredString(req.body.body, 'body', { max: 3000 });
  const type = validators.enumValue(req.body.type, INTERACTION_TYPES, 'type');
  let outcome = 'completed';
  if (type === 'call') {
    outcome = validators.enumValue(req.body.outcome, CALL_OUTCOMES, 'outcome');
  } else if (req.body.outcome !== undefined) {
    throw new AppError('Outcome is only supported for call activities', 400, 'VALIDATION_ERROR', { field: 'outcome' });
  }
  const durationMinutes = req.body.durationMinutes === undefined
    ? 0
    : validators.number(req.body.durationMinutes, 'durationMinutes', { min: 0, max: 1440 });

  lead.interactionHistory.push({
    type,
    body,
    outcome,
    durationMinutes,
    createdBy: req.user._id,
  });
  await lead.save();
  res.status(201).json(await populateLead(CRMLead.findById(lead._id)));
});

module.exports = {
  INDUSTRIES,
  STAGES,
  canManageCRM,
  getLeadScope,
  listLeads,
  getStats,
  getTeam,
  createLead,
  updateLead,
  addInteraction,
};
