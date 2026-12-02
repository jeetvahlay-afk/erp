export const availableRoutes = Object.freeze([
  // 1. Dashboards
  { path: '/dashboard/admin', name: 'Admin Dashboard', description: 'Business-wide HR and operations summary.' },
  { path: '/dashboard/employee', name: 'Employee Dashboard', description: 'Personal work, attendance, and leave summary.' },
  { path: '/dashboard/hr', name: 'HR Dashboard', description: 'HR operations and workforce summary.' },

  // 2. HR Management
  { path: '/manage-employee', name: 'Employee Directory', description: 'Employee directory and records.' },
  { path: '/manage-departments', name: 'Department Management', description: 'Department structure and headcount.' },
  { path: '/manage-attendance', name: 'Attendance Management', description: 'Attendance registers and corrections.' },
  { path: '/manage-breaks', name: 'Daily Break Schedule', description: 'Daily break allowances and schedules.' },
  { path: '/manage-leaves', name: 'Leave Management', description: 'Leave approvals and balances.' },
  { path: '/manage-interviews', name: 'Recruitment Management', description: 'Full recruitment module (all sub-menus).' },
  { path: '/manage-interviews?section=daily', name: 'Recruitment: Daily Candidates', description: 'Daily candidate entries and intake.' },
  { path: '/manage-interviews?section=assessment', name: 'Recruitment: Candidate Assessment', description: 'Assessment portal and test scores.' },
  { path: '/manage-interviews?section=interview', name: 'Recruitment: Interview Pipeline', description: 'Interview rounds and evaluations.' },
  { path: '/manage-interviews?section=agreements', name: 'Recruitment: Agreements & Joining', description: 'Employment agreements and pre-joining.' },
  { path: '/manage-interviews?section=training', name: 'Recruitment: Training Candidates', description: 'Training candidate tracking.' },
  { path: '/manage-interviews?section=joining-schedule', name: 'Recruitment: Joining Date & Time', description: 'Assign official joining date and time.' },
  { path: '/crm', name: 'Sales CRM', description: 'Shared customer pipeline, lead assignments, deal tracking, call logs, and follow-ups for every business sector.' },
  { path: '/profile-requests', name: 'Employee Profile Requests', description: 'Review employee profile change requests.' },
  { path: '/work-reports', name: 'Work Report Management', description: 'Review daily work reports from every employee.' },
  { path: '/payrolls', name: 'Payroll Management', description: 'Payroll processing and payment status.' },
  { path: '/salary-config', name: 'Salary Structure', description: 'Employee salary structure configuration.' },
  { path: '/expense-management', name: 'Expense Management', description: 'Full expense management module (all sub-menus).' },
  { path: '/expense-management?section=vahlay-consulting-expense', name: 'Expense: Vahlay Consulting Expense', description: 'Vahlay Consulting expense tracking.' },
  { path: '/expense-management?section=pg-expense', name: 'Expense: Pg Expense', description: 'PG expense records.' },
  { path: '/expense-management?section=pg-rent-deposits', name: 'Expense: PG Rent & Deposits', description: 'PG rent and security deposits.' },
  { path: '/expense-management?section=other-expense', name: 'Expense: Other Expense', description: 'Miscellaneous expense entries.' },
  { path: '/expense-management?section=category-history', name: 'Expense: Category History', description: 'Expense category history log.' },
  { path: '/expense-management?section=transaction-types', name: 'Expense: Transaction Types', description: 'Expense transaction type definitions.' },

  // 3. Self Service
  { path: '/attendance', name: 'My Attendance', description: 'Personal attendance history.' },
  { path: '/leaves', name: 'My Leave', description: 'Personal leave requests and balances.' },
  { path: '/take-break', name: 'My Breaks', description: 'Start and finish personal breaks.' },
  { path: '/my-payroll', name: 'My Payroll', description: 'Personal payroll and payslips.' },
  { path: '/my-documents', name: 'My Documents', description: 'Personal employment documents.' },
  { path: '/my-work-report', name: 'My Work Report', description: 'Submit daily accomplishments, hours, progress, and blockers.' },
  { path: '/tasks', name: 'My Tasks', description: 'Personal and assigned task list.' },

  // 4. Company
  { path: '/announcements', name: 'Announcements', description: 'Company announcements and updates.' },
  { path: '/birthdays', name: 'Birthdays', description: 'Upcoming employee birthdays.' },
  { path: '/events', name: 'Events', description: 'Company events and important dates.' },

  // 5. System & Config
  { path: '/manage-roles', name: 'Roles & Permissions', description: 'Role architecture administration.' },
  { path: '/manage-routes', name: 'Route Configuration', description: 'Choose sidebar pages for each employee.' },
  { path: '/configurations', name: 'Configuration List', description: 'System-wide operational settings.' },
  { path: '/accounts-config', name: 'Mail Configuration', description: 'SMTP mail accounts, templates, route assignments, and integrations.' },
  { path: '/manage-shift', name: 'Shift Management', description: 'Work shift definitions and schedules.' },
  { path: '/break-config', name: 'Break Configuration', description: 'Break rules and configuration.' },
  { path: '/audit-logs', name: 'Audit Logs', description: 'Security and administration history.' },
]);

export const availableRoutePaths = new Set(availableRoutes.map((route) => route.path));

const normalizePath = (value = '/') => {
  const path = String(value || '/').split('?')[0].split('#')[0];
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1);
  return path;
};

const ALWAYS_AVAILABLE_ROUTES = new Set([
  '/dashboard/employee',
  '/profile',
  '/settings/appearance',
  '/unauthorized',
  '/404',
]);

const configuredRouteForPath = (pathname) => {
  const path = normalizePath(pathname);
  if (/^\/employee\/[^/]+$/.test(path) || /^\/edit-employee\/[^/]+$/.test(path) || path === '/add-employee') return '/manage-employee';
  if (/^\/admin\/attendance\/[^/]+$/.test(path)) return '/manage-attendance';
  if (path === '/attendance-register') return '/manage-attendance';
  if (/^\/interview\/[^/]+$/.test(path) || path === '/manage-agreements' || /^\/manage-agreements\/[^/]+$/.test(path)) return '/manage-interviews';
  if (/^\/work-reports\/[^/]+$/.test(path)) return '/work-reports';
  if (path.startsWith('/crm/')) return '/crm';
  if (path.startsWith('/tasks/')) return '/tasks';
  return path;
};

export const isAdministrator = (user) => ['admin', 'super admin']
  .includes(String(user?.role || '').trim().toLowerCase());

export const canAccessRoute = (user, pathname) => {
  if (!user) return false;
  if (isAdministrator(user)) return true;

  const rawWithQuery = String(pathname || '/').split('#')[0];
  const requiredRoute = configuredRouteForPath(pathname);
  if (requiredRoute === '/') return true;
  if (ALWAYS_AVAILABLE_ROUTES.has(requiredRoute)) return true;

  const assigned = new Set(Array.isArray(user.allowedRoutes) ? user.allowedRoutes : []);
  if (assigned.has(rawWithQuery) || assigned.has(requiredRoute)) return true;
  if (!rawWithQuery.includes('?')) {
    for (const route of assigned) {
      if (route.startsWith(`${requiredRoute}?`)) return true;
    }
  }
  return false;
};

export const firstAssignedRoute = (user) => {
  if (!user) return '/login';
  return '/dashboard/employee';
};
