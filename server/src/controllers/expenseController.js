const Expense = require('../models/Expense');
const PgResident = require('../models/PgResident');
const PgPayment = require('../models/PgPayment');
const ExpenseConfig = require('../models/ExpenseConfig');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const { toStoredFile, sendStoredFile } = require('../models/shared/storedFileSchema');
const { writeAuditLog } = require('../services/auditService');
const {
  isRestrictedScopeUser,
  getDepartmentScopedUserIds,
  isTargetUserInDepartmentScope,
} = require('../utils/departmentScope');

const VALID_STREAMS = ['vahlay_consulting', 'pg_expense', 'other_expense'];

const sanitizeStoredRecord = (doc) => {
  const obj = doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...(doc || {}) };
  if (obj.receiptFile && typeof obj.receiptFile === 'object') {
    obj.receiptFile = { ...obj.receiptFile };
    delete obj.receiptFile.data;
  }
  if (obj.aadhaarFile && typeof obj.aadhaarFile === 'object') {
    obj.aadhaarFile = { ...obj.aadhaarFile };
    delete obj.aadhaarFile.data;
  }
  return obj;
};

const getExpenses = asyncHandler(async (req, res) => {
  const query = {};
  if (isRestrictedScopeUser(req.user)) {
    const deptUserIds = await getDepartmentScopedUserIds(req.user);
    if (req.query.userId === 'company' || req.query.residentId) {
      return res.json({ items: [], summary: { totalInr: 0, totalUsd: 0, count: 0 } });
    }
    if (req.query.userId) {
      const uid = validators.objectId(req.query.userId, 'userId');
      if (!deptUserIds.some((id) => String(id) === String(uid))) {
        return res.json({ items: [], summary: { totalInr: 0, totalUsd: 0, count: 0 } });
      }
      query.user = uid;
    } else {
      query.user = { $in: deptUserIds };
    }
  } else {
    if (req.query.userId === 'company') {
      query.user = null;
      query.resident = null;
    } else if (req.query.userId) {
      query.user = validators.objectId(req.query.userId, 'userId');
    }
    if (req.query.residentId) {
      query.resident = validators.objectId(req.query.residentId, 'residentId');
    }
  }
  if (req.query.stream && VALID_STREAMS.includes(String(req.query.stream))) {
    query.stream = String(req.query.stream);
  }

  const year = Number(req.query.year);
  const month = Number(req.query.month); // 1-12
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) {
    if (Number.isInteger(month) && month >= 1 && month <= 12) {
      query.date = {
        $gte: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0)),
        $lte: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)),
      };
    } else {
      query.date = {
        $gte: new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0)),
        $lte: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
      };
    }
  }

  if (req.query.search) {
    const regex = new RegExp(String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [
      { description: regex },
      { notes: regex },
      { category: regex },
      { transactionType: regex },
      { userName: regex },
    ];
  }

  const items = await Expense.find(query)
    .populate('user', 'name email employeeId')
    .populate('resident', 'fullName phone')
    .sort({ date: -1, createdAt: -1 })
    .lean();
  let totalInr = 0;
  let totalUsd = 0;
  items.forEach((item) => {
    if (item.currency === 'USD') totalUsd += Number(item.amount || 0);
    else totalInr += Number(item.amount || 0);
  });

  res.json({
    items,
    summary: {
      totalInr,
      totalUsd,
      count: items.length,
    },
  });
});

const createExpense = asyncHandler(async (req, res) => {
  const stream = validators.enumValue(req.body.stream, VALID_STREAMS, 'stream');
  const date = new Date(req.body.date);
  validators.ensure(!Number.isNaN(date.getTime()), 'A valid expense date is required', 'date');
  const category = validators.requiredString(req.body.category, 'category', { max: 120 });
  const transactionType = validators.requiredString(req.body.transactionType, 'transactionType', { max: 120 });
  const currency = validators.enumValue(req.body.currency || 'INR', ['INR', 'USD'], 'currency');
  const amount = Number(req.body.amount);
  validators.ensure(Number.isFinite(amount) && amount >= 0, 'Amount must be a non-negative number', 'amount');

  let assignedUser = null;
  let assignedResident = null;
  if (isRestrictedScopeUser(req.user)) {
    if (req.body.residentId) {
      throw new AppError('Scoped roles can only record expenses within their access scope', 403, 'FORBIDDEN');
    }
    const uid = req.body.userId ? validators.objectId(req.body.userId, 'userId') : req.user._id;
    assignedUser = await User.findById(uid).select('name department role deletedAt').lean();
    if (!assignedUser || assignedUser.deletedAt || !isTargetUserInDepartmentScope(req.user, assignedUser)) {
      throw new AppError('You can only record expenses within your access scope', 403, 'FORBIDDEN');
    }
  } else if (req.body.residentId) {
    const rid = validators.objectId(req.body.residentId, 'residentId');
    assignedResident = await PgResident.findById(rid).select('fullName').lean();
  } else if (req.body.userId) {
    const uid = validators.objectId(req.body.userId, 'userId');
    assignedUser = await User.findById(uid).select('name').lean();
  }

  const item = new Expense({
    stream,
    date,
    category,
    transactionType,
    currency,
    amount,
    description: validators.optionalString(req.body.description, 'description', { max: 500 }) || '',
    notes: validators.optionalString(req.body.notes, 'notes', { max: 500 }) || '',
    receiptUrl: '',
    receiptName: req.file?.originalname || '',
    receiptFile: req.file ? toStoredFile(req.file) : null,
    user: assignedUser?._id || null,
    resident: assignedResident?._id || null,
    userName: assignedResident?.fullName || assignedUser?.name || '',
    createdBy: req.user._id,
  });
  if (req.file) {
    item.receiptUrl = `/api/expenses/file/expense/${item._id}`;
  }
  await item.save();

  await writeAuditLog(req, 'expense.created', 'Expense', item._id, { stream, amount, currency });
  res.status(201).json(sanitizeStoredRecord(item));
});

const updateExpense = asyncHandler(async (req, res) => {
  const item = await Expense.findById(req.params.id);
  if (!item) throw new AppError('Expense record not found', 404, 'EXPENSE_NOT_FOUND');

  if (isRestrictedScopeUser(req.user)) {
    const ownerUser = item.user ? await User.findById(item.user).select('department role').lean() : null;
    if (!isTargetUserInDepartmentScope(req.user, ownerUser)) {
      throw new AppError('You can only update expenses within your access scope', 403, 'FORBIDDEN');
    }
  }

  if (req.body.date !== undefined) {
    const date = new Date(req.body.date);
    validators.ensure(!Number.isNaN(date.getTime()), 'Valid date is required', 'date');
    item.date = date;
  }
  if (req.body.category !== undefined) item.category = validators.requiredString(req.body.category, 'category', { max: 120 });
  if (req.body.transactionType !== undefined) item.transactionType = validators.requiredString(req.body.transactionType, 'transactionType', { max: 120 });
  if (req.body.currency !== undefined) item.currency = validators.enumValue(req.body.currency, ['INR', 'USD'], 'currency');
  if (req.body.amount !== undefined) {
    const amount = Number(req.body.amount);
    validators.ensure(Number.isFinite(amount) && amount >= 0, 'Amount must be non-negative', 'amount');
    item.amount = amount;
  }
  if (req.body.description !== undefined) item.description = String(req.body.description || '').trim();
  if (req.body.notes !== undefined) item.notes = String(req.body.notes || '').trim();
  if (req.body.residentId !== undefined) {
    if (!req.body.residentId) {
      item.resident = null;
      if (!item.user) item.userName = '';
    } else {
      const rid = validators.objectId(req.body.residentId, 'residentId');
      const assignedResident = await PgResident.findById(rid).select('fullName').lean();
      item.resident = assignedResident?._id || null;
      item.user = null;
      item.userName = assignedResident?.fullName || '';
    }
  } else if (req.body.userId !== undefined) {
    if (!req.body.userId) {
      if (isRestrictedScopeUser(req.user)) {
        throw new AppError('Scoped roles cannot assign company-wide expenses', 403, 'FORBIDDEN');
      }
      item.user = null;
      if (!item.resident) item.userName = '';
    } else {
      const uid = validators.objectId(req.body.userId, 'userId');
      const assignedUser = await User.findById(uid).select('name department role deletedAt').lean();
      if (isRestrictedScopeUser(req.user) && (!assignedUser || assignedUser.deletedAt || !isTargetUserInDepartmentScope(req.user, assignedUser))) {
        throw new AppError('You can only assign expenses within your access scope', 403, 'FORBIDDEN');
      }
      item.user = assignedUser?._id || null;
      item.resident = null;
      item.userName = assignedUser?.name || '';
    }
  }
  if (req.file) {
    item.receiptFile = toStoredFile(req.file);
    item.receiptUrl = `/api/expenses/file/expense/${item._id}`;
    item.receiptName = req.file.originalname || '';
  }

  await item.save();
  await writeAuditLog(req, 'expense.updated', 'Expense', item._id);
  res.json(sanitizeStoredRecord(item));
});

const deleteExpense = asyncHandler(async (req, res) => {
  const existing = await Expense.findById(req.params.id).lean();
  if (!existing) throw new AppError('Expense record not found', 404, 'EXPENSE_NOT_FOUND');
  if (isRestrictedScopeUser(req.user)) {
    const ownerUser = existing.user ? await User.findById(existing.user).select('department role').lean() : null;
    if (!isTargetUserInDepartmentScope(req.user, ownerUser)) {
      throw new AppError('You can only delete expenses within your access scope', 403, 'FORBIDDEN');
    }
  }
  const item = await Expense.findByIdAndDelete(req.params.id);
  if (!item) throw new AppError('Expense record not found', 404, 'EXPENSE_NOT_FOUND');
  await writeAuditLog(req, 'expense.deleted', 'Expense', item._id, { stream: item.stream, amount: item.amount });
  res.json({ message: 'Expense deleted' });
});

// Categories & Transaction Types
const getExpenseConfigs = asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.kind && ['category', 'transaction_type'].includes(String(req.query.kind))) {
    query.kind = String(req.query.kind);
  }
  if (req.query.stream && VALID_STREAMS.includes(String(req.query.stream))) {
    query.stream = String(req.query.stream);
  }
  const items = await ExpenseConfig.find(query).sort({ name: 1 }).lean();
  res.json(items);
});

const createExpenseConfig = asyncHandler(async (req, res) => {
  const kind = validators.enumValue(req.body.kind, ['category', 'transaction_type'], 'kind');
  const stream = validators.enumValue(req.body.stream, VALID_STREAMS, 'stream');
  const name = validators.requiredString(req.body.name, 'name', { max: 120 });

  const existing = await ExpenseConfig.findOne({ kind, stream, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (existing) throw new AppError(`${name} already exists for this stream`, 409, 'DUPLICATE_CONFIG');

  const item = await ExpenseConfig.create({ kind, stream, name, createdBy: req.user._id });
  await writeAuditLog(req, 'expense_config.created', 'ExpenseConfig', item._id, { kind, stream, name });
  res.status(201).json(item);
});

const deleteExpenseConfig = asyncHandler(async (req, res) => {
  const item = await ExpenseConfig.findByIdAndDelete(req.params.id);
  if (!item) throw new AppError('Configuration item not found', 404, 'CONFIG_NOT_FOUND');
  await writeAuditLog(req, 'expense_config.deleted', 'ExpenseConfig', item._id, { kind: item.kind, name: item.name });
  res.json({ message: 'Removed successfully' });
});

// PG Residents & Rent Management
const getPgResidents = asyncHandler(async (req, res) => {
  if (isRestrictedScopeUser(req.user)) {
    return res.json({
      items: [],
      payments: [],
      summary: {
        totalResidents: 0,
        activeResidents: 0,
        monthlyRentBase: 0,
        depositsHeld: 0,
        totalCollections: 0,
        paymentDone: 0,
        paymentPending: 0,
      },
    });
  }
  const query = {};
  if (req.query.status && ['active', 'vacated'].includes(String(req.query.status))) {
    query.status = String(req.query.status);
  }
  const [residents, payments] = await Promise.all([
    PgResident.find(query).sort({ createdAt: -1 }).lean(),
    PgPayment.find({}).sort({ paymentDate: -1 }).lean(),
  ]);

  const now = new Date();
  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth();
  const paidByResident = new Map();
  const paidThisMonthByResident = new Map();
  const pendingByResident = new Map();
  const pendingThisMonthByResident = new Map();
  let totalCollections = 0;
  let paymentDoneThisMonthTotal = 0;

  payments.forEach((p) => {
    const key = String(p.resident);
    const amt = Number(p.amount || 0);
    const isPending = p.paymentStatus === 'Pending';
    const pd = new Date(p.paymentDate);
    const isCurrentMonth = pd.getUTCFullYear() === curYear && pd.getUTCMonth() === curMonth;

    if (isPending) {
      pendingByResident.set(key, (pendingByResident.get(key) || 0) + amt);
      if (isCurrentMonth) {
        pendingThisMonthByResident.set(key, (pendingThisMonthByResident.get(key) || 0) + amt);
      }
      return;
    }

    paidByResident.set(key, (paidByResident.get(key) || 0) + amt);
    const isMonthlyRent = !p.paymentType || p.paymentType === 'Monthly Rent';
    if (isCurrentMonth && isMonthlyRent) {
      paidThisMonthByResident.set(key, (paidThisMonthByResident.get(key) || 0) + amt);
      paymentDoneThisMonthTotal += amt;
    }
    totalCollections += amt;
  });

  const enrichResident = (r) => {
    const id = String(r._id);
    const totalPaid = paidByResident.get(id) || 0;
    const paidThisMonth = paidThisMonthByResident.get(id) || 0;
    const explicitPending = pendingByResident.get(id) || 0;
    const explicitPendingThisMonth = pendingThisMonthByResident.get(id) || 0;
    const rentDueThisMonth = r.isFreeStay ? 0 : Math.max(0, Number(r.monthlyRent || 0) - paidThisMonth);
    const paymentPending = r.isFreeStay
      ? explicitPending
      : Math.max(rentDueThisMonth, explicitPending);

    return {
      ...r,
      totalPaid,
      paidThisMonth,
      paymentDone: paidThisMonth,
      paymentPending,
      explicitPending,
      explicitPendingThisMonth,
    };
  };

  const allResidents = query.status ? await PgResident.find({}).lean() : residents;
  const activeList = allResidents.filter((r) => r.status === 'active').map(enrichResident);
  const enriched = residents.map(enrichResident);

  res.json({
    items: enriched,
    payments,
    summary: {
      totalResidents: allResidents.length,
      activeResidents: activeList.length,
      monthlyRentBase: activeList.reduce((s, r) => s + (r.isFreeStay ? 0 : Number(r.monthlyRent || 0)), 0),
      depositsHeld: activeList.reduce((s, r) => s + (r.noDepositRequired ? 0 : Number(r.securityDeposit || 0)), 0),
      totalCollections,
      paymentDone: paymentDoneThisMonthTotal,
      paymentPending: activeList.reduce((s, r) => s + Number(r.paymentPending || 0), 0),
    },
  });
});

const assertPgFullScopeAccess = (reqUser) => {
  if (isRestrictedScopeUser(reqUser)) {
    throw new AppError('PG resident records are only manageable with organization-wide scope', 403, 'FORBIDDEN');
  }
};

const createPgResident = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const fullName = validators.requiredString(req.body.fullName, 'fullName', { max: 160 });
  const isFreeStay = req.body.isFreeStay === true || String(req.body.isFreeStay) === 'true';
  const noDepositRequired = req.body.noDepositRequired === true || String(req.body.noDepositRequired) === 'true';

  const resident = new PgResident({
    fullName,
    phone: validators.optionalString(req.body.phone, 'phone', { max: 40 }) || '',
    monthlyRent: isFreeStay ? 0 : Math.max(0, Number(req.body.monthlyRent || 0)),
    isFreeStay,
    securityDeposit: noDepositRequired ? 0 : Math.max(0, Number(req.body.securityDeposit || 0)),
    noDepositRequired,
    emergencyContact: validators.optionalString(req.body.emergencyContact, 'emergencyContact', { max: 240 }) || '',
    aadhaarUrl: '',
    aadhaarName: req.file?.originalname || '',
    aadhaarFile: req.file ? toStoredFile(req.file) : null,
    status: 'active',
    createdBy: req.user._id,
  });
  if (req.file) {
    resident.aadhaarUrl = `/api/expenses/file/resident/${resident._id}`;
  }
  await resident.save();

  const initialPaymentDone = Math.max(0, Number(req.body.initialPaymentDone || 0));
  const initialPaymentPending = Math.max(0, Number(req.body.initialPaymentPending || 0));
  const initialDate = new Date();
  if (Number.isFinite(initialPaymentDone) && initialPaymentDone > 0) {
    await PgPayment.create({
      resident: resident._id,
      paymentType: 'Monthly Rent',
      paymentStatus: 'Done',
      paymentDate: initialDate,
      amount: initialPaymentDone,
      periodDescription: 'Initial Payment',
      paymentMethod: 'Cash',
      createdBy: req.user._id,
    });
  }
  if (Number.isFinite(initialPaymentPending) && initialPaymentPending > 0) {
    await PgPayment.create({
      resident: resident._id,
      paymentType: 'Monthly Rent',
      paymentStatus: 'Pending',
      paymentDate: initialDate,
      amount: initialPaymentPending,
      periodDescription: 'Initial Pending Balance',
      paymentMethod: 'Cash',
      createdBy: req.user._id,
    });
  }

  await writeAuditLog(req, 'pg_resident.created', 'PgResident', resident._id, {
    fullName,
    initialPaymentDone,
    initialPaymentPending,
  });
  res.status(201).json(sanitizeStoredRecord(resident));
});

const updatePgResident = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const resident = await PgResident.findById(req.params.id);
  if (!resident) throw new AppError('Resident not found', 404, 'RESIDENT_NOT_FOUND');

  if (req.body.fullName !== undefined) resident.fullName = validators.requiredString(req.body.fullName, 'fullName', { max: 160 });
  if (req.body.phone !== undefined) resident.phone = String(req.body.phone || '').trim();
  if (req.body.isFreeStay !== undefined) resident.isFreeStay = req.body.isFreeStay === true || String(req.body.isFreeStay) === 'true';
  if (req.body.noDepositRequired !== undefined) resident.noDepositRequired = req.body.noDepositRequired === true || String(req.body.noDepositRequired) === 'true';
  if (req.body.monthlyRent !== undefined) resident.monthlyRent = resident.isFreeStay ? 0 : Math.max(0, Number(req.body.monthlyRent || 0));
  if (req.body.securityDeposit !== undefined) resident.securityDeposit = resident.noDepositRequired ? 0 : Math.max(0, Number(req.body.securityDeposit || 0));
  if (req.body.emergencyContact !== undefined) resident.emergencyContact = String(req.body.emergencyContact || '').trim();
  if (req.body.status !== undefined) resident.status = validators.enumValue(req.body.status, ['active', 'vacated'], 'status');
  if (req.file) {
    resident.aadhaarFile = toStoredFile(req.file);
    resident.aadhaarUrl = `/api/expenses/file/resident/${resident._id}`;
    resident.aadhaarName = req.file.originalname || '';
  }

  await resident.save();
  await writeAuditLog(req, 'pg_resident.updated', 'PgResident', resident._id, { status: resident.status });
  res.json(sanitizeStoredRecord(resident));
});

const deletePgResident = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const resident = await PgResident.findByIdAndDelete(req.params.id);
  if (!resident) throw new AppError('Resident not found', 404, 'RESIDENT_NOT_FOUND');
  await PgPayment.deleteMany({ resident: resident._id });
  await writeAuditLog(req, 'pg_resident.deleted', 'PgResident', resident._id, { fullName: resident.fullName });
  res.json({ message: 'Resident removed' });
});

const createPgPayment = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const residentId = validators.objectId(req.body.residentId, 'residentId');
  const resident = await PgResident.findById(residentId);
  if (!resident) throw new AppError('Selected resident not found', 404, 'RESIDENT_NOT_FOUND');

  const paymentType = validators.enumValue(
    req.body.paymentType || 'Monthly Rent',
    ['Monthly Rent', 'Security Deposit', 'Other'],
    'paymentType'
  );
  const paymentDate = new Date(req.body.paymentDate);
  validators.ensure(!Number.isNaN(paymentDate.getTime()), 'Valid payment date is required', 'paymentDate');
  const paymentMethod = validators.requiredString(req.body.paymentMethod, 'paymentMethod', { max: 100 });
  const periodDescription = validators.optionalString(req.body.periodDescription, 'periodDescription', { max: 200 }) || '';

  const hasSplitFields = req.body.paymentDoneAmount !== undefined || req.body.paymentPendingAmount !== undefined;
  const entriesToCreate = [];

  if (hasSplitFields) {
    const doneAmount = req.body.paymentDoneAmount ? Number(req.body.paymentDoneAmount) : 0;
    const pendingAmount = req.body.paymentPendingAmount ? Number(req.body.paymentPendingAmount) : 0;
    validators.ensure(
      Number.isFinite(doneAmount) && doneAmount >= 0 && Number.isFinite(pendingAmount) && pendingAmount >= 0,
      'Payment Done and Pending amounts must be valid non-negative numbers',
      'amount'
    );
    validators.ensure(
      doneAmount > 0 || pendingAmount > 0,
      'Enter at least one amount (Payment Done or Payment Pending)',
      'amount'
    );
    if (doneAmount > 0) entriesToCreate.push({ paymentStatus: 'Done', amount: doneAmount });
    if (pendingAmount > 0) entriesToCreate.push({ paymentStatus: 'Pending', amount: pendingAmount });
  } else {
    const paymentStatus = validators.enumValue(
      req.body.paymentStatus || 'Done',
      ['Done', 'Pending'],
      'paymentStatus'
    );
    const amount = Number(req.body.amount);
    validators.ensure(Number.isFinite(amount) && amount > 0, 'Amount must be greater than 0', 'amount');
    entriesToCreate.push({ paymentStatus, amount });
  }

  const createdPayments = [];
  for (let i = 0; i < entriesToCreate.length; i += 1) {
    const entry = entriesToCreate[i];
    const attachReceipt = Boolean(req.file) && i === 0;
    const payment = new PgPayment({
      resident: resident._id,
      paymentType,
      paymentStatus: entry.paymentStatus,
      paymentDate,
      amount: entry.amount,
      periodDescription,
      paymentMethod,
      receiptUrl: '',
      receiptName: attachReceipt ? req.file.originalname || '' : '',
      receiptFile: attachReceipt ? toStoredFile(req.file) : null,
      createdBy: req.user._id,
    });
    if (attachReceipt) {
      payment.receiptUrl = `/api/expenses/file/payment/${payment._id}`;
    }
    await payment.save();
    await writeAuditLog(req, 'pg_payment.created', 'PgPayment', payment._id, {
      residentId,
      amount: entry.amount,
      paymentType,
      paymentStatus: entry.paymentStatus,
    });
    createdPayments.push(sanitizeStoredRecord(payment));
  }

  res.status(201).json(createdPayments.length === 1 ? createdPayments[0] : { items: createdPayments });
});

const updatePgPaymentStatus = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const payment = await PgPayment.findById(req.params.id);
  if (!payment) throw new AppError('Payment record not found', 404, 'PAYMENT_NOT_FOUND');

  if (req.body.paymentStatus !== undefined) {
    payment.paymentStatus = validators.enumValue(req.body.paymentStatus, ['Done', 'Pending'], 'paymentStatus');
  }
  await payment.save();
  await writeAuditLog(req, 'pg_payment.updated', 'PgPayment', payment._id, { paymentStatus: payment.paymentStatus });
  res.json(sanitizeStoredRecord(payment));
});

const deletePgPayment = asyncHandler(async (req, res) => {
  assertPgFullScopeAccess(req.user);
  const payment = await PgPayment.findByIdAndDelete(req.params.id);
  if (!payment) throw new AppError('Payment record not found', 404, 'PAYMENT_NOT_FOUND');
  await writeAuditLog(req, 'pg_payment.deleted', 'PgPayment', payment._id);
  res.json({ message: 'Payment removed' });
});

const getExpenseFile = asyncHandler(async (req, res) => {
  const kind = String(req.params.kind || '').trim();
  const id = validators.objectId(req.params.id, 'file id');

  if (kind === 'expense') {
    const expense = await Expense.findById(id).select('+receiptFile.data user receiptName').lean();
    if (!expense || !expense.receiptFile?.data) {
      throw new AppError('Receipt file not found', 404, 'FILE_NOT_FOUND');
    }
    if (isRestrictedScopeUser(req.user)) {
      const ownerUser = expense.user ? await User.findById(expense.user).select('department role').lean() : null;
      if (!isTargetUserInDepartmentScope(req.user, ownerUser)) {
        throw new AppError('You do not have permission to view this receipt', 403, 'FORBIDDEN');
      }
    }
    if (!sendStoredFile(res, expense.receiptFile, { fallbackName: expense.receiptName || 'receipt' })) {
      throw new AppError('Receipt file is empty or unavailable', 404, 'FILE_NOT_FOUND');
    }
    return;
  }

  if (kind === 'resident') {
    assertPgFullScopeAccess(req.user);
    const resident = await PgResident.findById(id).select('+aadhaarFile.data aadhaarName').lean();
    if (!resident || !resident.aadhaarFile?.data) {
      throw new AppError('Resident document not found', 404, 'FILE_NOT_FOUND');
    }
    if (!sendStoredFile(res, resident.aadhaarFile, { fallbackName: resident.aadhaarName || 'aadhaar' })) {
      throw new AppError('Resident document is empty or unavailable', 404, 'FILE_NOT_FOUND');
    }
    return;
  }

  if (kind === 'payment') {
    assertPgFullScopeAccess(req.user);
    const payment = await PgPayment.findById(id).select('+receiptFile.data receiptName').lean();
    if (!payment || !payment.receiptFile?.data) {
      throw new AppError('Payment receipt not found', 404, 'FILE_NOT_FOUND');
    }
    if (!sendStoredFile(res, payment.receiptFile, { fallbackName: payment.receiptName || 'payment-receipt' })) {
      throw new AppError('Payment receipt is empty or unavailable', 404, 'FILE_NOT_FOUND');
    }
    return;
  }

  throw new AppError('Invalid file category', 400, 'INVALID_FILE_KIND');
});

module.exports = {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseFile,
  getExpenseConfigs,
  createExpenseConfig,
  deleteExpenseConfig,
  getPgResidents,
  createPgResident,
  updatePgResident,
  deletePgResident,
  createPgPayment,
  updatePgPaymentStatus,
  deletePgPayment,
};
