const prefetched = new Set();

const ROUTE_LOADERS = {
  '/dashboard/admin': () => import('../pages/AdminDashboard'),
  '/dashboard/employee': () => import('../pages/EmployeeDashboard'),
  '/dashboard/hr': () => import('../pages/HRDashboard'),
  '/manage-employee': () => import('../pages/ManageEmployee'),
  '/manage-departments': () => import('../pages/ManageDepartments'),
  '/manage-attendance': () => import('../pages/ManageAttendance'),
  '/manage-breaks': () => import('../pages/ManageDailyBreaks'),
  '/manage-leaves': () => import('../pages/ManageLeaves'),
  '/manage-interviews': () => import('../pages/ManageInterviews'),
  '/profile-requests': () => import('../pages/ManageProfileRequests'),
  '/work-reports': () => import('../pages/ManageWorkReports'),
  '/payrolls': () => import('../pages/ManagePayrolls'),
  '/salary-config': () => import('../pages/SalaryConfiguration'),
  '/expense-management': () => import('../pages/ExpenseManagement'),
  '/attendance': () => import('../pages/EmployeeAttendance'),
  '/leaves': () => import('../pages/Leaves'),
  '/take-break': () => import('../pages/TakeBreak'),
  '/my-payroll': () => import('../pages/MyPayroll'),
  '/my-documents': () => import('../pages/UserProfile'),
  '/my-work-report': () => import('../pages/MyWorkReport'),
  '/tasks': () => import('../pages/TasksPage'),
  '/announcements': () => import('../pages/EmployeeWorkspacePage'),
  '/birthdays': () => import('../pages/EmployeeWorkspacePage'),
  '/events': () => import('../pages/EmployeeWorkspacePage'),
  '/manage-roles': () => import('../pages/ManageRoles'),
  '/manage-routes': () => import('../pages/ManageRoutes'),
  '/configurations': () => import('../pages/ConfigurationList'),
  '/accounts-config': () => import('../pages/AccountsConfig'),
  '/manage-shift': () => import('../pages/ManageShift'),
  '/break-config': () => import('../pages/BreakConfig'),
  '/audit-logs': () => import('../pages/AuditLogs'),
  '/settings/appearance': () => import('../pages/AppearanceSettings'),
};

export const prefetchRoute = (href) => {
  if (!href) return;
  const pathname = String(href).split('?')[0];
  if (prefetched.has(pathname)) return;
  const loader = ROUTE_LOADERS[pathname];
  if (!loader) return;
  prefetched.add(pathname);
  Promise.resolve(loader()).catch(() => {
    prefetched.delete(pathname);
  });
};
