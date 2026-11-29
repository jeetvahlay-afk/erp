import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  ListTodo,
  Plus,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { useAuth } from '../context/AuthContext';
import {
  Avatar,
  EmptyState,
  ErrorState,
  formatDate,
  formatNumber,
  LoadingState,
  MetricCard,
  Modal,
  PageHeader,
  SearchInput,
  StatusBadge,
  TableShell,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const EMPTY_TASK_FORM = {
  assignee: '',
  title: '',
  description: '',
  priority: 'medium',
  dueDate: '',
};

const ManageWorkReports = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDepartmentScoped = user?.dataScope === 'department' && Boolean(user?.department);
  const [employees, setEmployees] = useState([]);
  const [reports, setReports] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [tab, setTab] = useState('overview'); // 'overview' | 'tasks'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignTargetLocked, setAssignTargetLocked] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [assignForm, setAssignForm] = useState(EMPTY_TASK_FORM);

  const load = async () => {
    try {
      const [usersResponse, reportsResponse, tasksResponse] = await Promise.all([
        api.get('/api/users?limit=500'),
        api.get('/api/work-reports'),
        api.get('/api/tasks?scope=all'),
      ]);
      const allUsers = asArray(usersResponse.data);
      const scopedUsers = isDepartmentScoped
        ? allUsers.filter((item) => item.department === user.department)
        : allUsers;
      setEmployees(scopedUsers);
      setReports(asArray(reportsResponse.data));
      setTasks(asArray(tasksResponse.data));
    } catch (e) {
      setError(getApiError(e, 'Unable to load employees, work reports, and tasks'));
    } finally {
      setLoading(false);
    }
  };

  const openAssignModal = (assigneeId = '') => {
    setAssignTargetLocked(Boolean(assigneeId));
    setAssignForm({
      ...EMPTY_TASK_FORM,
      assignee: assigneeId || (employees[0]?._id || ''),
    });
    setAssignModalOpen(true);
  };

  const handleAssignTask = async (e) => {
    e.preventDefault();
    if (!assignForm.assignee) {
      feedback.error('Please select an employee.');
      return;
    }
    if (!assignForm.title.trim()) {
      feedback.error('Task title is required.');
      return;
    }
    setAssigning(true);
    try {
      await api.post('/api/tasks', {
        ...assignForm,
        title: assignForm.title.trim(),
        description: assignForm.description.trim(),
        isManagementTask: true,
      });
      feedback.success('Management task assigned to employee.');
      setAssignModalOpen(false);
      setAssignForm(EMPTY_TASK_FORM);
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to assign task'));
    } finally {
      setAssigning(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const rows = useMemo(() => {
    return employees
      .filter((employee) =>
        `${employee.name} ${employee.employeeId || ''} ${employee.department || ''}`
          .toLowerCase()
          .includes(search.toLowerCase())
      )
      .map((employee) => {
        const employeeReports = reports.filter(
          (report) => String(report.user?._id || report.user) === String(employee._id)
        );
        const employeeTasks = tasks.filter(
          (task) => String(task.assignee?._id || task.assignee) === String(employee._id)
        );
        const completedTasks = employeeTasks.filter((t) => t.status === 'completed');
        return {
          employee,
          reports: employeeReports,
          latest: employeeReports[0],
          tasks: employeeTasks,
          completedTasks,
        };
      });
  }, [employees, reports, tasks, search]);

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const title = String(task.title || '').toLowerCase();
      const assigneeName = String(task.assignee?.name || '').toLowerCase();
      const desc = String(task.description || '').toLowerCase();
      return !query || title.includes(query) || assigneeName.includes(query) || desc.includes(query);
    });
  }, [tasks, search]);

  if (loading) return <LoadingState label="Loading employee work reports & daily tasks…" />;
  if (error) return <ErrorState message={error} retry={load} />;

  const totalReportsCount = reports.length;
  const completedTasksCount = tasks.filter((t) => t.status === 'completed').length;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Page Header */}
      <PageHeader
        title="Work Report Management"
        breadcrumbs={['HR Management', 'Work Reports & Tasks']}
        actions={
          <ToolbarButton primary icon={Plus} onClick={() => openAssignModal()}>
            Assign Task
          </ToolbarButton>
        }
      />

      {/* 2. Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <MetricCard
          label="Total Employees"
          value={formatNumber(employees.length)}
          helper="Tracked team members"
          icon={Users}
          tone="blue"
        />
        <MetricCard
          label="Total Logged Reports"
          value={formatNumber(totalReportsCount)}
          helper="All submitted entries"
          icon={FileCheck2}
          tone="green"
        />
        <MetricCard
          label="Assigned Daily Tasks"
          value={formatNumber(tasks.length)}
          helper="Company-wide active tasks"
          icon={ListTodo}
          tone="teal"
        />
        <MetricCard
          label="Completed Daily Tasks"
          value={formatNumber(completedTasksCount)}
          helper={`${tasks.length ? Math.round((completedTasksCount / tasks.length) * 100) : 0}% completion rate`}
          icon={CheckCircle2}
          tone="purple"
        />
      </div>

      {/* 3. TableShell with Tabs */}
      <TableShell
        title={tab === 'overview' ? 'Employee Work Reports & Tasks' : 'All Employee Daily Tasks Feed'}
        summary={
          tab === 'overview'
            ? 'Select an employee to view their monthly calendar breakdown, reported hours, and assigned daily tasks.'
            : 'Live stream of daily tasks assigned across team members with priority and completion statuses.'
        }
        toolbar={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={tab === 'overview' ? 'Search employee by name, ID, or department...' : 'Search task title, description, or assignee...'}
            />
            <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl flex items-center text-xs shrink-0">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  tab === 'overview'
                    ? 'bg-[#2563eb] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                Employees Overview
              </button>
              <button
                type="button"
                onClick={() => setTab('tasks')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  tab === 'tasks'
                    ? 'bg-[#2563eb] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                Daily Tasks ({tasks.length})
              </button>
            </div>
          </div>
        }
        footer={
          <span>
            {tab === 'overview'
              ? `Showing ${rows.length} employee records`
              : `Showing ${filteredTasks.length} daily task items`}
          </span>
        }
      >
        {tab === 'overview' ? (
          rows.length ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">EMPLOYEE</th>
                  <th className="py-2.5 px-2.5">DEPARTMENT</th>
                  <th className="py-2.5 px-2.5">DAILY TASKS</th>
                  <th className="py-2.5 px-2.5">TOTAL REPORTS</th>
                  <th className="py-2.5 px-2.5">LATEST REPORT</th>
                  <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.map(({ employee, reports: employeeReports, latest, tasks: empTasks, completedTasks }) => (
                  <tr
                    key={employee._id}
                    onClick={() => navigate(`/work-reports/${employee._id}`)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                  >
                    <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar user={employee} size="sm" />
                        <div>
                          <strong className="block text-slate-900 font-bold group-hover:text-blue-600 transition-colors leading-tight">
                            {employee.name}
                          </strong>
                          <span className="text-[11px] text-slate-400 block leading-tight mt-0.5">
                            {employee.employeeId || '—'} · {employee.designation || 'Staff'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 font-medium text-slate-700">
                      <StatusBadge>{employee.department || 'General'}</StatusBadge>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">
                          {completedTasks.length} / {empTasks.length} Done
                        </span>
                        {empTasks.length > 0 && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                              completedTasks.length === empTasks.length
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {Math.round((completedTasks.length / empTasks.length) * 100)}%
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 font-semibold text-slate-800">
                      {employeeReports.length}
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600">
                      {latest ? (
                        <div className="flex items-center gap-1.5">
                          <CalendarCheck size={13} className="text-slate-400" />
                          <span>{formatDate(latest.date)}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">No reports yet</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAssignModal(employee._id);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer"
                        >
                          + Assign Task
                        </button>
                        <ChevronRight size={16} className="inline-block text-slate-400 group-hover:text-blue-600 transition-colors" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState
              title="No employees found"
              message="No employees match your search query."
            />
          )
        ) : (
          filteredTasks.length ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">TASK TITLE</th>
                  <th className="py-2.5 px-2.5">ASSIGNEE</th>
                  <th className="py-2.5 px-2.5">ASSIGNED BY</th>
                  <th className="py-2.5 px-2.5">PRIORITY</th>
                  <th className="py-2.5 px-2.5">STATUS</th>
                  <th className="py-2.5 px-2.5">DUE DATE</th>
                  <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.map((task) => (
                  <tr key={task._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <strong className="text-slate-900 font-bold leading-tight">
                            {task.title}
                          </strong>
                          {(task.isManagementTask || (task.assignedBy && task.assignee && String(task.assignedBy._id || task.assignedBy) !== String(task.assignee._id || task.assignee))) && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Management Task
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                            {task.description}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="flex items-center gap-2">
                        <Avatar user={task.assignee} size="sm" />
                        <span className="font-medium text-slate-800">
                          {task.assignee?.name || 'Unassigned'}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600 font-medium">
                      {task.assignedBy?.name || 'Self'}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                          task.priority === 'high'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : task.priority === 'low'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {task.priority || 'Medium'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <StatusBadge
                        tone={
                          task.status === 'completed'
                            ? 'success'
                            : task.status === 'in progress'
                            ? 'warning'
                            : 'info'
                        }
                      >
                        {task.status === 'completed'
                          ? 'Completed'
                          : task.status === 'in progress'
                          ? 'In Progress'
                          : 'Pending'}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600">
                      {task.dueDate ? (
                        <div className="flex items-center gap-1.5">
                          <Clock size={12} className="text-slate-400" />
                          <span>{formatDate(task.dueDate)}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">No deadline</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                      {task.assignee?._id && (
                        <button
                          type="button"
                          onClick={() => navigate(`/work-reports/${task.assignee._id}`)}
                          className="px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        >
                          View Reports
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState
              title="No daily tasks found"
              message="No tasks match the search filter."
            />
          )
        )}
      </TableShell>

      <Modal
        open={assignModalOpen}
        title="Assign Management Task"
        subtitle="Assign a task to an employee. It will appear in their My Tasks list as a Management Task."
        onClose={() => setAssignModalOpen(false)}
        footer={
          <>
            <ToolbarButton onClick={() => setAssignModalOpen(false)}>Cancel</ToolbarButton>
            <ToolbarButton primary disabled={assigning} onClick={handleAssignTask}>
              {assigning ? 'Assigning…' : 'Assign Task'}
            </ToolbarButton>
          </>
        }
      >
        <form onSubmit={handleAssignTask} className="space-y-3.5 text-xs">
          {assignTargetLocked ? (
            (() => {
              const targetEmp = employees.find((emp) => emp._id === assignForm.assignee);
              return (
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <Avatar user={targetEmp} size="sm" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Assigning To
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate block">
                      {targetEmp?.name || 'Selected Employee'} ({targetEmp?.employeeId || targetEmp?.department || 'Staff'})
                    </span>
                  </div>
                </div>
              );
            })()
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Assign To Employee <span className="text-rose-500">*</span>
              </label>
              <select
                value={assignForm.assignee}
                onChange={(e) => setAssignForm((cur) => ({ ...cur, assignee: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="">Select an employee…</option>
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.name} ({emp.employeeId || emp.department || 'Staff'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Task Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              placeholder="Enter task title..."
              value={assignForm.title}
              onChange={(e) => setAssignForm((cur) => ({ ...cur, title: e.target.value }))}
              className="w-full bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Description</label>
            <textarea
              rows={3}
              placeholder="Optional instructions or deliverables..."
              value={assignForm.description}
              onChange={(e) => setAssignForm((cur) => ({ ...cur, description: e.target.value }))}
              className="w-full bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Priority</label>
              <select
                value={assignForm.priority}
                onChange={(e) => setAssignForm((cur) => ({ ...cur, priority: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Due Date</label>
              <input
                type="date"
                value={assignForm.dueDate}
                onChange={(e) => setAssignForm((cur) => ({ ...cur, dueDate: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ManageWorkReports;