const Department = require('../models/Department');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const validators = require('../validation/validators');
const pick = require('../utils/pick');
const { writeAuditLog } = require('../services/auditService');
const cacheService = require('../redis/cacheService');
const {
  EXCLUDED_DEPARTMENT_TARGET_ROLES,
  departmentMatch,
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  hasAssignedDepartment,
  isSameDepartment,
} = require('../utils/departmentScope');

const FIELDS = ['name', 'code', 'description', 'headName', 'location'];

const getDepartments = asyncHandler(async (req, res) => {
  const isDeptScoped = isRestrictedScopeUser(req.user);
  if (isDeptScoped && !hasAssignedDepartment(req.user)) {
    return res.json([]);
  }
  const deptFilter = isDeptScoped ? { name: departmentMatch(req.user.department) } : {};
  const userFilter = isDeptScoped
    ? { deletedAt: null, role: { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES } }
    : { deletedAt: null };

  const cacheKey = isDeptScoped
    ? `departments:dept:${String(req.user.department).trim().toLowerCase()}`
    : 'departments:all';

  const departments = await cacheService.withCache(cacheKey, 60, async () => {
    const [deptList, userList] = await Promise.all([
      Department.find(deptFilter).sort({ createdAt: -1 }).lean(),
      User.find(userFilter).select('department').lean(),
    ]);
    const countsByDept = new Map();
    for (const u of userList) {
      const key = isDeptScoped
        ? String(u.department || '').trim().toLowerCase()
        : String(u.department || '');
      countsByDept.set(key, (countsByDept.get(key) || 0) + 1);
    }
    return deptList.map((d) => {
      const key = isDeptScoped ? String(d.name || '').trim().toLowerCase() : String(d.name || '');
      return { ...d, employeeCount: countsByDept.get(key) || 0 };
    });
  });
  res.json(departments);
});

const getDepartmentById = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'department id');
  const department = await Department.findById(req.params.id).lean();
  if (!department) throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
  if (isRestrictedScopeUser(req.user) && !isSameDepartment(department.name, req.user.department)) {
    throw new AppError('You can only view your assigned department', 403, 'FORBIDDEN');
  }
  const countQuery = isRestrictedScopeUser(req.user)
    ? { department: departmentMatch(department.name), role: { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES }, deletedAt: null }
    : { department: department.name, deletedAt: null };
  const employeeCount = await User.countDocuments(countQuery);
  res.json({ ...department, employeeCount });
});

const createDepartment = asyncHandler(async (req, res) => {
  if (isRestrictedScopeUser(req.user)) {
    throw new AppError('Scoped roles cannot create new company departments', 403, 'FORBIDDEN');
  }
  const payload = pick(req.body, FIELDS);
  payload.name = validators.requiredString(payload.name, 'name', { max: 120 });
  if (payload.code) payload.code = validators.optionalString(payload.code, 'code', { max: 20 }).toUpperCase();
  const department = await Department.create(payload);
  await cacheService.invalidatePrefix('departments:');
  await writeAuditLog(req, 'department.created', 'Department', department._id, { name: department.name });
  res.status(201).json(department);
});

const updateDepartment = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'department id');
  const department = await Department.findById(req.params.id);
  if (!department) throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
  if (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && !isSameDepartment(department.name, req.user.department))) {
    throw new AppError('You can only update your assigned department', 403, 'FORBIDDEN');
  }
  const previousName = department.name;
  const payload = pick(req.body, FIELDS);
  if (payload.name !== undefined) payload.name = validators.requiredString(payload.name, 'name', { max: 120 });
  if (payload.code !== undefined) payload.code = validators.optionalString(payload.code, 'code', { max: 20 })?.toUpperCase();
  Object.assign(department, payload);
  await department.save();
  await cacheService.invalidatePrefix('departments:');
  if (department.name !== previousName) {
    await User.updateMany({ department: previousName, deletedAt: null }, { $set: { department: department.name } });
  }
  await writeAuditLog(req, 'department.updated', 'Department', department._id, { previousName, name: department.name });
  res.json(department);
});

const toggleDepartment = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'department id');
  const department = await Department.findById(req.params.id);
  if (!department) throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
  if (isSelfScopedUser(req.user) || (isDepartmentScopedUser(req.user) && !isSameDepartment(department.name, req.user.department))) {
    throw new AppError('You can only modify your assigned department', 403, 'FORBIDDEN');
  }
  department.isActive = !department.isActive;
  await department.save();
  await cacheService.invalidatePrefix('departments:');
  await writeAuditLog(req, 'department.status_changed', 'Department', department._id, { isActive: department.isActive });
  res.json(department);
});

const deleteDepartment = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'department id');
  const department = await Department.findById(req.params.id);
  if (!department) throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
  if (isRestrictedScopeUser(req.user)) {
    throw new AppError('Scoped roles cannot delete departments', 403, 'FORBIDDEN');
  }
  const assignedUsers = await User.countDocuments({ department: department.name, deletedAt: null });
  if (assignedUsers > 0) throw new AppError(`Department contains ${assignedUsers} employee(s)`, 409, 'DEPARTMENT_IN_USE');
  await department.deleteOne();
  await cacheService.invalidatePrefix('departments:');
  await writeAuditLog(req, 'department.deleted', 'Department', department._id, { name: department.name });
  res.json({ message: 'Department deleted successfully' });
});

module.exports = { getDepartments, getDepartmentById, createDepartment, updateDepartment, toggleDepartment, deleteDepartment };
