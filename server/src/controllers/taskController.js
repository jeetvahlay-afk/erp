const Task = require('../models/Task');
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

const canManageTeamTasks = (user) => {
  const role = String(user?.role || '').toLowerCase();
  const perms = Array.isArray(user?.permissions) ? user.permissions : [];
  return (
    ['admin', 'super admin', 'hr'].includes(role) ||
    user?.dataScope === 'department' ||
    perms.includes('work_reports.read') ||
    perms.includes('work_reports.write') ||
    perms.includes('*')
  );
};

const buildTaskQuery = async (req) => {
  let query = {};
  if (req.query.scope === 'all' && canManageTeamTasks(req.user)) {
    if (isSelfScopedUser(req.user)) {
      query = { $or: [{ assignee: req.user._id }, { assignedBy: req.user._id }] };
    } else if (isDepartmentScopedUser(req.user)) {
      const deptUsers = await getDepartmentScopedUserIds(req.user);
      query = { $or: [{ assignee: { $in: deptUsers } }, { assignedBy: req.user._id }] };
    }
  } else if (req.query.scope === 'assigned') {
    query = { assignedBy: req.user._id };
  } else {
    query = { assignee: req.user._id };
  }

  if (req.query.status) query.status = validators.enumValue(req.query.status, ['pending', 'in progress', 'completed'], 'status');
  if (req.query.due === 'today') {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    query.dueDate = { $gte: start, $lt: end };
  }
  return query;
};

const listTasks = asyncHandler(async (req, res) => {
  const query = await buildTaskQuery(req);
  const items = await Task.find(query)
    .populate('assignee assignedBy', 'name employeeId profileImage department role')
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();
  res.json(items);
});

const createTask = asyncHandler(async (req, res) => {
  const assignee = req.body.assignee || req.user._id;
  validators.objectId(assignee, 'assignee');
  const isSelfTask = String(assignee) === String(req.user._id);
  if (!isSelfTask && !canManageTeamTasks(req.user)) {
    throw new AppError('Only admins or department heads can assign tasks to other employees', 403, 'FORBIDDEN');
  }
  const userQuery = buildDepartmentUserQuery(req.user, { _id: assignee, deletedAt: null, isActive: true });
  const exists = await User.exists(userQuery);
  validators.ensure(exists, 'Selected assignee is unavailable or outside your department', 'assignee');
  const task = await Task.create({
    title: validators.requiredString(req.body.title, 'title', { max: 180 }),
    description: validators.optionalString(req.body.description, 'description', { max: 3000 }) || '',
    assignee,
    assignedBy: req.user._id,
    isManagementTask: Boolean(req.body.isManagementTask) || !isSelfTask,
    priority: req.body.priority ? validators.enumValue(req.body.priority, ['low', 'medium', 'high'], 'priority') : 'medium',
    dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
  });
  res.status(201).json(await Task.findById(task._id).populate('assignee assignedBy', 'name employeeId profileImage department role'));
});

const updateTask = asyncHandler(async (req, res) => {
  validators.objectId(req.params.id, 'task id');
  const task = await Task.findOne({ _id: req.params.id, $or: [{ assignee: req.user._id }, { assignedBy: req.user._id }] });
  if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  if (req.body.status) { task.status = validators.enumValue(req.body.status, ['pending', 'in progress', 'completed'], 'status'); task.completedAt = task.status === 'completed' ? new Date() : null; }
  if (req.body.title && task.assignedBy.equals(req.user._id)) task.title = validators.requiredString(req.body.title, 'title', { max: 180 });
  await task.save();
  res.json(await Task.findById(task._id).populate('assignee assignedBy', 'name employeeId profileImage department role'));
});

module.exports = { listTasks, createTask, updateTask };
