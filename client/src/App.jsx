import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import PasswordRecovery from './pages/PasswordRecovery';
import Dashboard from './pages/Dashboard';
import AdminDashboard from './pages/AdminDashboard';
import EmployeeDashboard from './pages/EmployeeDashboard';
import HRDashboard from './pages/HRDashboard';
import EmployeeAttendance from './pages/EmployeeAttendance';
import ManageEmployee from './pages/ManageEmployee';
import AddEmployee from './pages/AddEmployee';
import EditEmployee from './pages/EditEmployee';
import ManageRoles from './pages/ManageRoles';
import EmployeeDetails from './pages/EmployeeDetails';
import AccountsConfig from './pages/AccountsConfig';
import ConfigurationList from './pages/ConfigurationList';
import ManageShift from './pages/ManageShift';
import BreakConfig from './pages/BreakConfig';
import ManageRoutes from './pages/ManageRoutes';
import ManageAttendance from './pages/ManageAttendance';
import AttendanceRegister from './pages/AttendanceRegister';
import ManageDailyBreaks from './pages/ManageDailyBreaks';
import UserProfile from './pages/UserProfile';
import ManageLeaves from './pages/ManageLeaves';
import ManageProfileRequests from './pages/ManageProfileRequests';
import ManagePayrolls from './pages/ManagePayrolls';
import SalaryConfiguration from './pages/SalaryConfiguration';
import ExpenseManagement from './pages/ExpenseManagement';
import Leaves from './pages/Leaves';
import MyPayroll from './pages/MyPayroll';
import TakeBreak from './pages/TakeBreak';
import AttendanceDetail from './pages/AttendanceDetail';
import ManageInterviews from './pages/ManageInterviews';
import InterviewDetails from './pages/InterviewDetails';
import EditCandidate from './pages/EditCandidate';
import ManageAgreements from './pages/ManageAgreements';
import CandidateAgreementSign from './pages/CandidateAgreementSign';
import ManageDepartments from './pages/ManageDepartments';
import AuditLogs from './pages/AuditLogs';
import EmployeeWorkspacePage from './pages/EmployeeWorkspacePage';
import TasksPage from './pages/TasksPage';
import AppearanceSettings from './pages/AppearanceSettings';
import MyWorkReport from './pages/MyWorkReport';
import ManageWorkReports from './pages/ManageWorkReports';
import WorkReportDetails from './pages/WorkReportDetails';
import Forbidden from './pages/errors/Forbidden';
import NotFound from './pages/errors/NotFound';
import { ADMIN_ROLES, HR_ROLES, RECRUITMENT_ROLES } from './lib/access';

const CandidatePortalRedirect = ({ stripAssessmentPrefix = false, label = 'Candidate Portal' }) => {
  useEffect(() => {
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const configuredUrl = String(import.meta.env.VITE_ASSESSMENT_PORTAL_URL || '').trim();
    const useConfigured = Boolean(configuredUrl && (isLocalHost || !/localhost|127\.0\.0\.1/i.test(configuredUrl)));
    const portalUrl = (
      useConfigured
        ? configuredUrl
        : isLocalHost
          ? `${window.location.protocol}//${window.location.hostname}:5174`
          : window.location.origin
    ).replace(/\/$/, '');
    const rawPath = window.location.pathname;
    const isSameOrigin = portalUrl === window.location.origin;
    const path = isSameOrigin
      ? (rawPath === '/assessment' ? '/assessment/register' : rawPath)
      : (stripAssessmentPrefix ? rawPath.replace(/^\/assessment/, '') || '/register' : rawPath);
    window.location.href = `${portalUrl}${path}${window.location.search}`;
  }, [stripAssessmentPrefix]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Redirecting to {label}…</p>
      </div>
    </div>
  );
};

const App = () => (
  <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/forgot-password" element={<PasswordRecovery />} />
    <Route path="/reset-password" element={<PasswordRecovery reset />} />
    <Route path="/unauthorized" element={<Forbidden />} />
    <Route path="/candidate-agreement/:id" element={<CandidateAgreementSign />} />
    <Route path="/pre-joining/*" element={<CandidatePortalRedirect label="Pre-Joining Portal" />} />
    <Route path="/pre-joining" element={<CandidatePortalRedirect label="Pre-Joining Portal" />} />
    <Route path="/multistepform/*" element={<CandidatePortalRedirect label="Pre-Joining Portal" />} />
    <Route path="/multistepform" element={<CandidatePortalRedirect label="Pre-Joining Portal" />} />
    <Route path="/assessment/*" element={<CandidatePortalRedirect stripAssessmentPrefix label="Candidate Assessment Portal" />} />
    <Route path="/assessment" element={<CandidatePortalRedirect stripAssessmentPrefix label="Candidate Assessment Portal" />} />

    <Route element={<ProtectedRoute />}>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="dashboard/employee" element={<EmployeeDashboard />} />
        <Route path="profile" element={<UserProfile />} />
        <Route path="settings/appearance" element={<AppearanceSettings />} />
        <Route path="attendance" element={<EmployeeAttendance />} />
        <Route path="leaves" element={<Leaves />} />
        <Route path="my-payroll" element={<MyPayroll />} />
        <Route path="take-break" element={<TakeBreak />} />
        <Route path="my-documents" element={<EmployeeWorkspacePage type="documents" />} />
        <Route path="announcements" element={<EmployeeWorkspacePage type="announcements" />} />
        <Route path="birthdays" element={<EmployeeWorkspacePage type="birthdays" />} />
        <Route path="events" element={<EmployeeWorkspacePage type="events" />} />
        <Route path="tasks" element={<TasksPage view="my" />} />
        <Route path="tasks/assigned" element={<TasksPage view="assigned" />} />
        <Route path="tasks/completed" element={<TasksPage view="completed" />} />
        <Route path="tasks/pending" element={<TasksPage view="pending" />} />
        <Route path="tasks/today" element={<TasksPage view="today" />} />
        <Route path="tasks/calendar" element={<TasksPage view="calendar" />} />
        <Route path="tasks/kanban" element={<TasksPage view="kanban" />} />
        <Route path="my-work-report" element={<MyWorkReport />} />
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['employees.read']} />}>
          <Route path="dashboard/admin" element={<AdminDashboard />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={HR_ROLES} allowedPermissions={['employees.read', 'attendance.read', 'leaves.read']} />}>
          <Route path="dashboard/hr" element={<HRDashboard />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={HR_ROLES} allowedPermissions={['attendance.read']} />}>
          <Route path="manage-attendance" element={<ManageAttendance />} />
          <Route path="attendance-register" element={<AttendanceRegister />} />
          <Route path="admin/attendance/:id" element={<AttendanceDetail />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={HR_ROLES} allowedPermissions={['leaves.read']} />}>
          <Route path="manage-leaves" element={<ManageLeaves />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={RECRUITMENT_ROLES} allowedPermissions={['recruitment.read']} />}>
          <Route path="manage-interviews" element={<ManageInterviews />} />
          <Route path="manage-agreements" element={<ManageAgreements />} />
          <Route path="manage-agreements/:candidateId" element={<ManageAgreements />} />
          <Route path="interview/:id" element={<InterviewDetails />} />
          <Route path="edit-candidate/:id" element={<EditCandidate />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['payroll.read']} />}>
          <Route path="payrolls" element={<ManagePayrolls />} />
          <Route path="expense-management" element={<ExpenseManagement />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['payroll.write']} />}>
          <Route path="salary-config" element={<SalaryConfiguration />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['employees.read']} />}>
          <Route path="manage-employee" element={<ManageEmployee />} />
          <Route path="employee/:id" element={<EmployeeDetails />} />
          <Route path="work-reports" element={<ManageWorkReports />} />
          <Route path="work-reports/:userId" element={<WorkReportDetails />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['employees.create']} />}>
          <Route path="add-employee" element={<AddEmployee />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['employees.write']} />}>
          <Route path="edit-employee/:id" element={<EditEmployee />} />
          <Route path="profile-requests" element={<ManageProfileRequests />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['departments.read']} />}>
          <Route path="manage-departments" element={<ManageDepartments />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['roles.read']} />}>
          <Route path="manage-roles" element={<ManageRoles />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['audit.read']} />}>
          <Route path="audit-logs" element={<AuditLogs />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} allowedPermissions={['settings.read']} />}>
          <Route path="manage-routes" element={<ManageRoutes />} />
          <Route path="configurations" element={<ConfigurationList />} />
          <Route path="accounts-config" element={<AccountsConfig />} />
          <Route path="manage-shift" element={<ManageShift />} />
          <Route path="break-config" element={<BreakConfig />} />
          <Route path="manage-breaks" element={<ManageDailyBreaks />} />
        </Route>

        <Route path="404" element={<NotFound />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Route>

    <Route path="*" element={<Navigate to="/404" replace />} />
  </Routes>
);

export default App;
