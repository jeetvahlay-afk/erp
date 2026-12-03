const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const BreakRequest = require('../src/models/BreakRequest');
const Leave = require('../src/models/Leave');
const Attendance = require('../src/models/Attendance');
const breakRequestController = require('../src/controllers/breakRequestController');
const leaveController = require('../src/controllers/leaveController');
const userController = require('../src/controllers/userController');
const attendanceController = require('../src/controllers/attendanceController');
const departmentController = require('../src/controllers/departmentController');
const auditController = require('../src/controllers/auditController');
const expenseController = require('../src/controllers/expenseController');
const Department = require('../src/models/Department');
const AuditLog = require('../src/models/AuditLog');
const Expense = require('../src/models/Expense');
const {
  EXCLUDED_DEPARTMENT_TARGET_ROLES,
  normalizeDataScope,
  isDepartmentScopedUser,
  isSelfScopedUser,
  isRestrictedScopeUser,
  buildDepartmentUserQuery,
  isTargetUserInDepartmentScope,
  getDepartmentScopedUserIds,
} = require('../src/utils/departmentScope');

const makeRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    downloaded: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(payload) { this.body = payload; return this; },
    download(filePath, filename) { this.downloaded = { filePath, filename }; return this; },
  };
  return res;
};

const runMiddlewareHandler = (handler, req, res) => new Promise((resolve, reject) => {
  handler(req, res, (err) => {
    if (err) reject(err);
    else resolve();
  });
  setImmediate(resolve);
});

test('departmentScope helpers exclude admin/super admin targets even in same department', () => {
  const deptHead = { _id: 'h1', role: 'manager', dataScope: 'department', department: 'Engineering' };
  const adminUser = { _id: 'a1', role: 'admin', dataScope: 'department', department: 'Engineering' };
  const superAdmin = { _id: 'sa1', role: 'super admin', dataScope: 'all', department: 'Engineering' };
  const deptEmployee = { _id: 'e1', role: 'user', department: ' engineering ' };
  const otherDeptEmployee = { _id: 'e2', role: 'user', department: 'Sales' };

  assert.equal(isDepartmentScopedUser(deptHead), true);
  assert.equal(isDepartmentScopedUser(adminUser), false);
  assert.equal(isDepartmentScopedUser(superAdmin), false);

  assert.equal(isTargetUserInDepartmentScope(deptHead, deptEmployee), true);
  assert.equal(isTargetUserInDepartmentScope(deptHead, superAdmin), false);
  assert.equal(isTargetUserInDepartmentScope(deptHead, adminUser), false);
  assert.equal(isTargetUserInDepartmentScope(deptHead, otherDeptEmployee), false);

  const userQuery = buildDepartmentUserQuery(deptHead, { deletedAt: null });
  assert.deepEqual(userQuery.role, { $nin: EXCLUDED_DEPARTMENT_TARGET_ROLES });
  assert.ok(userQuery.department instanceof RegExp);
  assert.equal(userQuery.department.test('engineering'), true);

  const forcedAdminQuery = buildDepartmentUserQuery(deptHead, { deletedAt: null, role: 'super admin' });
  assert.equal(forcedAdminQuery._id, null);
});

test('userController.getUsers excludes admin and super admin roles for department heads', async (t) => {
  let capturedQuery = null;
  const Role = require('../src/models/Role');

  t.mock.method(User, 'find', (query) => {
    capturedQuery = query;
    return {
      sort: () => ({
        lean: async () => [],
      }),
    };
  });
  t.mock.method(Role, 'find', () => ({
    select: () => ({
      lean: async () => [],
    }),
  }));

  const req = {
    user: { _id: new mongoose.Types.ObjectId(), role: 'manager', dataScope: 'department', department: 'Engineering' },
    query: {},
  };
  const res = makeRes();

  await runMiddlewareHandler(userController.getUsers, req, res);

  assert.ok(capturedQuery);
  assert.deepEqual(capturedQuery.role, { $nin: ['admin', 'super admin'] });
  assert.ok(capturedQuery.department instanceof RegExp);
  assert.equal(capturedQuery.department.test('Engineering'), true);
  assert.deepEqual(res.body, []);
});

test('attendanceController.getAllAttendance scopes department heads to non-admin department staff', async (t) => {
  let capturedUserQuery = null;
  let capturedAttendanceQuery = null;
  const engStaffId = new mongoose.Types.ObjectId();

  t.mock.method(User, 'find', (query) => {
    capturedUserQuery = query;
    return {
      distinct: async () => [engStaffId],
    };
  });
  t.mock.method(Attendance, 'find', (query) => {
    capturedAttendanceQuery = query;
    return {
      populate: () => ({
        sort: () => ({
          lean: async () => [],
        }),
      }),
    };
  });

  const req = {
    user: { _id: new mongoose.Types.ObjectId(), role: 'manager', dataScope: 'department', department: 'Engineering' },
    query: {},
  };
  const res = makeRes();

  await runMiddlewareHandler(attendanceController.getAllAttendance, req, res);

  assert.deepEqual(capturedUserQuery.role, { $nin: ['admin', 'super admin'] });
  assert.deepEqual(capturedAttendanceQuery.user, { $in: [engStaffId] });
  assert.deepEqual(res.body, []);
});

test('breakRequestController filters requests to non-admin department staff and blocks admin review', async (t) => {
  const deptStaffId = new mongoose.Types.ObjectId();
  const superAdminId = new mongoose.Types.ObjectId();
  let capturedUserQuery = null;
  let capturedBreakQuery = null;

  t.mock.method(User, 'find', (query) => {
    capturedUserQuery = query;
    return {
      distinct: async () => [deptStaffId],
    };
  });
  t.mock.method(BreakRequest, 'find', (query) => {
    capturedBreakQuery = query;
    return {
      populate: () => ({
        populate: () => ({
          sort: () => ({
            lean: async () => [],
          }),
        }),
      }),
    };
  });

  const deptHead = { _id: new mongoose.Types.ObjectId(), role: 'manager', dataScope: 'department', department: 'Engineering' };
  const listRes = makeRes();
  await runMiddlewareHandler(breakRequestController.getAllRequests, { user: deptHead, query: {} }, listRes);

  assert.deepEqual(capturedUserQuery.role, { $nin: ['admin', 'super admin'] });
  assert.deepEqual(capturedBreakQuery.user, { $in: [deptStaffId] });

  const reqId = new mongoose.Types.ObjectId();
  t.mock.method(BreakRequest, 'findById', async () => ({
    _id: reqId,
    user: superAdminId,
    status: 'Pending',
  }));
  t.mock.method(User, 'findById', () => ({
    select: async () => ({ _id: superAdminId, department: 'Engineering', role: 'super admin' }),
  }));

  let caughtErr = null;
  await new Promise((resolve) => {
    breakRequestController.updateRequestStatus(
      { user: deptHead, params: { id: String(reqId) }, body: { status: 'Approved' } },
      makeRes(),
      (err) => { caughtErr = err; resolve(); },
    );
  });

  assert.equal(caughtErr?.statusCode, 403);
  assert.equal(caughtErr?.code, 'FORBIDDEN');
});

test('leaveController.downloadAttachment enforces leaves.read permission and department scope', async (t) => {
  const leaveId = new mongoose.Types.ObjectId();
  const engUserId = new mongoose.Types.ObjectId();
  const salesUserId = new mongoose.Types.ObjectId();
  const deptHead = {
    _id: new mongoose.Types.ObjectId(),
    role: 'manager',
    dataScope: 'department',
    department: 'Engineering',
    permissions: ['leaves.read', 'leaves.write'],
  };

  t.mock.method(fs, 'existsSync', () => true);

  // Same department employee -> allowed
  t.mock.method(Leave, 'findById', () => ({
    lean: async () => ({ _id: leaveId, user: engUserId, attachment: 'medical-note.pdf' }),
  }));
  t.mock.method(User, 'findById', () => ({
    select: () => ({
      lean: async () => ({ _id: engUserId, department: 'Engineering', role: 'user' }),
    }),
  }));

  const okRes = makeRes();
  await runMiddlewareHandler(
    leaveController.downloadAttachment,
    { user: deptHead, params: { id: String(leaveId) }, query: {} },
    okRes,
  );
  assert.equal(okRes.downloaded?.filename, 'medical-note.pdf');

  // Different department employee -> forbidden (403)
  t.mock.method(Leave, 'findById', () => ({
    lean: async () => ({ _id: leaveId, user: salesUserId, attachment: 'medical-note.pdf' }),
  }));
  t.mock.method(User, 'findById', () => ({
    select: () => ({
      lean: async () => ({ _id: salesUserId, department: 'Sales', role: 'user' }),
    }),
  }));

  let forbiddenErr = null;
  await new Promise((resolve) => {
    leaveController.downloadAttachment(
      { user: deptHead, params: { id: String(leaveId) }, query: {} },
      makeRes(),
      (err) => { forbiddenErr = err; resolve(); },
    );
  });

  assert.equal(forbiddenErr?.statusCode, 403);
  assert.equal(forbiddenErr?.code, 'FORBIDDEN');
});

test('department heads fail closed when department is unassigned and filter dept/audit/expense endpoints', async (t) => {
  const unassignedHead = { _id: new mongoose.Types.ObjectId(), role: 'hr', dataScope: 'department', department: '' };
  assert.equal(isDepartmentScopedUser(unassignedHead), true);
  assert.equal(isTargetUserInDepartmentScope(unassignedHead, { role: 'user', department: 'Engineering' }), false);
  assert.equal(buildDepartmentUserQuery(unassignedHead, { deletedAt: null })._id, null);
  assert.deepEqual(await getDepartmentScopedUserIds(unassignedHead), []);

  const deptHead = { _id: new mongoose.Types.ObjectId(), role: 'hr', dataScope: 'department', department: 'Engineering' };
  const engUserId = new mongoose.Types.ObjectId();

  // departmentController.getDepartments restricts to own department
  let capturedPipeline = null;
  t.mock.method(Department, 'aggregate', async (pipeline) => {
    capturedPipeline = pipeline;
    return [{ name: 'Engineering', employeeCount: 3 }];
  });
  const deptRes = makeRes();
  await runMiddlewareHandler(departmentController.getDepartments, { user: deptHead, query: {} }, deptRes);
  assert.ok(capturedPipeline[0].$match.name instanceof RegExp);
  assert.equal(capturedPipeline[0].$match.name.test('Engineering'), true);
  assert.equal(capturedPipeline[0].$match.name.test('Sales'), false);

  // auditController.getAuditLogs scopes actor to department staff
  let capturedAuditQuery = null;
  t.mock.method(User, 'find', () => ({ distinct: async () => [engUserId] }));
  t.mock.method(AuditLog, 'find', (query) => {
    capturedAuditQuery = query;
    return {
      populate: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: async () => [],
            }),
          }),
        }),
      }),
    };
  });
  t.mock.method(AuditLog, 'countDocuments', async () => 0);
  await runMiddlewareHandler(auditController.getAuditLogs, { user: deptHead, query: {} }, makeRes());
  assert.deepEqual(capturedAuditQuery.actor, { $in: [engUserId] });

  // expenseController.getExpenses hides company expenses & restricts to dept user IDs
  let capturedExpenseQuery = null;
  t.mock.method(Expense, 'find', (query) => {
    capturedExpenseQuery = query;
    return {
      populate: () => ({
        populate: () => ({
          sort: () => ({
            lean: async () => [],
          }),
        }),
      }),
    };
  });
  const companyExpRes = makeRes();
  await runMiddlewareHandler(expenseController.getExpenses, { user: deptHead, query: { userId: 'company' } }, companyExpRes);
  assert.deepEqual(companyExpRes.body.items, []);

  await runMiddlewareHandler(expenseController.getExpenses, { user: deptHead, query: {} }, makeRes());
  assert.deepEqual(capturedExpenseQuery.user, { $in: [engUserId] });
});

test('self dataScope (employee role category) restricts queries and access strictly to own records', async (t) => {
  const empId = new mongoose.Types.ObjectId();
  const colleagueId = new mongoose.Types.ObjectId();
  const selfUser = { _id: empId, role: 'test emp', dataScope: 'self', department: 'Engineering' };
  const adminSelfAttempt = { _id: new mongoose.Types.ObjectId(), role: 'admin', dataScope: 'self', department: 'Engineering' };
  const colleague = { _id: colleagueId, role: 'user', department: 'Engineering' };

  assert.equal(normalizeDataScope('self'), 'self');
  assert.equal(normalizeDataScope('department'), 'department');
  assert.equal(normalizeDataScope('unknown'), 'all');

  assert.equal(isSelfScopedUser(selfUser), true);
  assert.equal(isSelfScopedUser(adminSelfAttempt), false);
  assert.equal(isDepartmentScopedUser(selfUser), false);
  assert.equal(isRestrictedScopeUser(selfUser), true);

  assert.equal(isTargetUserInDepartmentScope(selfUser, selfUser), true);
  assert.equal(isTargetUserInDepartmentScope(selfUser, colleague), false);
  assert.equal(buildDepartmentUserQuery(selfUser, { deletedAt: null })._id, empId);

  let distinctQuery = null;
  t.mock.method(User, 'find', (query) => {
    distinctQuery = query;
    return {
      distinct: async () => [empId],
      sort: () => ({ lean: async () => [] }),
    };
  });

  const scopedIds = await getDepartmentScopedUserIds(selfUser);
  assert.equal(distinctQuery._id, empId);
  assert.deepEqual(scopedIds, [empId]);

  let capturedLeaveQuery = null;
  t.mock.method(Leave, 'find', (query) => {
    capturedLeaveQuery = query;
    return {
      populate: () => ({
        populate: () => ({
          sort: () => ({
            lean: async () => [],
          }),
        }),
      }),
    };
  });

  const deniedColleagueRes = makeRes();
  await runMiddlewareHandler(leaveController.getAllLeaves, { user: selfUser, query: { userId: String(colleagueId) } }, deniedColleagueRes);
  assert.deepEqual(deniedColleagueRes.body, []);

  await runMiddlewareHandler(leaveController.getAllLeaves, { user: selfUser, query: {} }, makeRes());
  assert.deepEqual(capturedLeaveQuery.user, { $in: [empId] });
});

test('dashboardController.getDashboardView executes admin, hr, payroll, recruitment, and attendance views across scopes without ReferenceErrors', async (t) => {
  const dashboardController = require('../src/controllers/dashboardController');
  const Attendance = require('../src/models/Attendance');
  const Interview = require('../src/models/Interview');
  const AssessmentCandidate = require('../src/models/AssessmentCandidate');
  const Payroll = require('../src/models/Payroll');
  const BreakLog = require('../src/models/BreakLog');
  const Notification = require('../src/models/Notification');
  const Task = require('../src/models/Task');
  const WorkReport = require('../src/models/WorkReport');
  const Settings = require('../src/models/Settings');

  const chain = (val = []) => {
    const obj = {
      select: () => obj,
      populate: () => obj,
      sort: () => obj,
      limit: () => obj,
      distinct: async () => [],
      lean: async () => val,
    };
    return obj;
  };

  t.mock.method(User, 'find', () => chain([]));
  t.mock.method(User, 'findById', () => chain({ _id: new mongoose.Types.ObjectId(), name: 'Test User' }));
  t.mock.method(User, 'countDocuments', async () => 0);
  t.mock.method(User, 'aggregate', async () => []);
  t.mock.method(Department, 'countDocuments', async () => 0);
  t.mock.method(Attendance, 'countDocuments', async () => 0);
  t.mock.method(Attendance, 'find', () => chain([]));
  t.mock.method(Attendance, 'findOne', () => chain(null));
  t.mock.method(Attendance, 'aggregate', async () => []);
  t.mock.method(Leave, 'countDocuments', async () => 0);
  t.mock.method(Leave, 'find', () => chain([]));
  t.mock.method(Payroll, 'find', () => chain([]));
  t.mock.method(Payroll, 'findOne', () => chain(null));
  t.mock.method(Payroll, 'aggregate', async () => []);
  t.mock.method(Interview, 'countDocuments', async () => 0);
  t.mock.method(Interview, 'find', () => chain([]));
  t.mock.method(Interview, 'aggregate', async () => []);
  t.mock.method(AssessmentCandidate, 'find', () => chain([]));
  t.mock.method(BreakLog, 'find', () => chain([]));
  t.mock.method(Notification, 'find', () => chain([]));
  t.mock.method(Task, 'find', () => chain([
    { _id: new mongoose.Types.ObjectId(), title: 'Daily Review', status: 'pending', priority: 'high' },
  ]));
  t.mock.method(WorkReport, 'findOne', () => chain({
    date: new Date('2026-12-04T00:00:00.000Z'),
    hoursWorked: 8,
    completion: 100,
    accomplishments: 'Completed daily tasks',
  }));
  t.mock.method(WorkReport, 'find', () => chain([]));
  t.mock.method(Settings, 'findOne', () => chain(null));

  const superAdmin = { _id: new mongoose.Types.ObjectId(), role: 'super admin', dataScope: 'all', permissions: ['*'] };
  const selfEmp = { _id: new mongoose.Types.ObjectId(), role: 'test emp', dataScope: 'self', permissions: ['employees.read', 'attendance.read', 'leaves.read', 'payroll.read', 'recruitment.read'] };

  const invoke = (req) => new Promise((resolve, reject) => {
    const res = makeRes();
    res.json = (payload) => { res.body = payload; resolve(res); return res; };
    dashboardController.getDashboardView(req, res, (err) => (err ? reject(err) : resolve(res)));
  });

  for (const actor of [superAdmin, selfEmp]) {
    for (const view of ['admin', 'hr', 'payroll', 'recruitment', 'attendance']) {
      const res = await invoke({ user: actor, params: { view }, query: {} });
      assert.equal(res.body.view, view);
    }
    const empRes = await invoke({ user: actor, params: { view: 'employee' }, query: { date: '2026-12-04' } });
    assert.equal(empRes.body.view, 'employee');
    assert.equal(empRes.body.tasksSummary.pending, 1);
    assert.equal(empRes.body.tasks[0].title, 'Daily Review');
    assert.equal(empRes.body.workReport.today.hoursWorked, 8);
  }
});
