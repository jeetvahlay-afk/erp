import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  FileCheck2,
  LogOut,
  Umbrella,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useLiveData from '../hooks/useLiveData';
import useThrottledCallback from '../hooks/useThrottle';
import DashboardDateSelector from '../components/DashboardDateSelector';
import CheckOutSummaryModal from '../components/CheckOutSummaryModal';
import EarlyCheckoutReasonModal from '../components/EarlyCheckoutReasonModal';
import api, { getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { ErrorState, LoadingState, formatDate } from '../components/ui/EnterpriseUI';

const formatTime12 = (isoOrDate) => {
  if (!isoOrDate) return '—';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const formatElapsed = (seconds = 0) => {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = String(Math.floor(total / 3600)).padStart(2, '0');
  const mins = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
};

const EmployeeDashboard = () => {
  const { user, attendanceStatus, punch: authPunch } = useAuth();
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const { data, loading, error, refresh } = useLiveData(
    selectedDate ? `/api/dashboard/employee?date=${selectedDate}` : '/api/dashboard/employee'
  );
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const employee = data?.user || user;
  const attendance = data?.attendance || {};
  const leaves = data?.leaves || {};
  const isPunchedIn = Boolean(attendance?.today?.loginTime && !attendance?.today?.logoutTime);
  const isShiftCompleted = Boolean(attendance?.today?.loginTime && attendance?.today?.logoutTime);
  const [isPunching, setIsPunching] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState('');
  const [checkOutSummaryOpen, setCheckOutSummaryOpen] = useState(false);
  const [earlyCheckoutModalOpen, setEarlyCheckoutModalOpen] = useState(false);
  const [submittingEarlyCheckout, setSubmittingEarlyCheckout] = useState(false);
  const [earlyCheckoutError, setEarlyCheckoutError] = useState('');

  const submitEarlyCheckout = async (reason) => {
    setSubmittingEarlyCheckout(true);
    setEarlyCheckoutError('');
    try {
      await authPunch('out', { earlyCheckoutReason: reason });
      feedback.warning('Early Check Out recorded.');
      setEarlyCheckoutModalOpen(false);
      refresh();
    } catch (requestError) {
      setEarlyCheckoutError(getApiError(requestError, 'Failed to submit early check-out reason'));
    } finally {
      setSubmittingEarlyCheckout(false);
    }
  };

  const proceedPunchOutAfterSummary = async () => {
    refresh();
    const minHours = Number(attendanceStatus?.earlyCheckoutMinHours || 7.5);
    if (workedHoursDecimal < minHours) {
      setEarlyCheckoutError('');
      setEarlyCheckoutModalOpen(true);
      return;
    }
    try {
      setIsPunching(true);
      const punchRes = await authPunch('out');
      if (punchRes?.record?.isEarlyCheckout) {
        feedback.warning('Early Check Out recorded.');
      } else {
        feedback.success('Punched out successfully');
      }
      refresh();
    } catch (requestError) {
      if (requestError?.response?.data?.code === 'EARLY_CHECKOUT_REASON_REQUIRED') {
        setEarlyCheckoutError('');
        setEarlyCheckoutModalOpen(true);
      } else {
        feedback.error(getApiError(requestError, 'Attendance punch failed'));
      }
    } finally {
      setIsPunching(false);
    }
  };

  const punchRaw = async () => {
    if (isShiftCompleted) {
      feedback.info('Shift has already ended for today. You cannot punch in again.');
      return;
    }
    if (isPunching) return;
    if (isPunchedIn) {
      setCheckOutSummaryOpen(true);
      return;
    }
    try {
      setIsPunching(true);
      await authPunch('in');
      feedback.success('Punched in successfully');
      refresh();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Attendance punch failed'));
    } finally {
      setIsPunching(false);
    }
  };

  const punch = useThrottledCallback(punchRaw, undefined, { leading: true, trailing: false });

  const elapsedToday = useMemo(() => {
    if (!attendance?.today?.loginTime) return '00:00:00';
    const start = new Date(attendance.today.loginTime).getTime();
    const end = attendance.today.logoutTime ? new Date(attendance.today.logoutTime).getTime() : now.getTime();
    const diffSeconds = Math.max(0, (end - start) / 1000);
    return formatElapsed(diffSeconds);
  }, [attendance?.today?.loginTime, attendance?.today?.logoutTime, now]);

  const productiveToday = useMemo(() => {
    if (!attendance?.today?.loginTime) return 0;
    const start = new Date(attendance.today.loginTime).getTime();
    const end = attendance.today.logoutTime ? new Date(attendance.today.logoutTime).getTime() : now.getTime();
    const totalSeconds = Math.max(0, (end - start) / 1000);
    const breakSeconds = (attendance?.today?.totalBreakMinutes || 0) * 60;
    return Math.max(0, totalSeconds - breakSeconds);
  }, [attendance?.today?.loginTime, attendance?.today?.logoutTime, attendance?.today?.totalBreakMinutes, now]);

  if (loading && !data) return <LoadingState label="Loading employee dashboard…" />;
  if (error && !data) return <ErrorState message={error} retry={refresh} />;

  const targetHours = 9;
  const workedHoursDecimal = productiveToday / 3600;
  const progressPercent = Math.min(100, Math.round((workedHoursDecimal / targetHours) * 100));

  const leaveSummary = data?.leaveSummary || leaves;
  const totalLeaves = leaveSummary?.total ?? leaves?.balance ?? 0;
  const takenLeaves = leaveSummary?.used ?? leaves?.taken ?? 0;
  const pendingLeaves = leaveSummary?.pending ?? leaves?.pending ?? 0;
  const breakMinutes = attendance?.today?.totalBreakMinutes ?? attendance?.breakMinutesToday ?? 0;
  const isEarlyCheckout = Boolean(
    attendance?.today?.isEarlyCheckout ??
    (attendanceStatus?.isEarlyCheckout ||
      (isShiftCompleted &&
        !attendance?.today?.isManualOverride &&
        ((attendance?.today?.grossHours ?? attendance?.today?.totalHours ?? productiveToday / 3600) < 7.5)))
  );
  const recentRecords = Array.isArray(attendance?.records) ? attendance.records.slice(0, 5) : [];
  const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
  const tasksSummary = data?.tasksSummary || {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'pending').length,
    inProgress: tasks.filter((t) => t.status === 'in progress').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
  };
  const workReportData = data?.workReport || {};
  const todayReport = workReportData?.today || null;
  const latestReport = Array.isArray(workReportData?.recent) && workReportData.recent.length > 0
    ? workReportData.recent[0]
    : null;

  const handleToggleTaskStatus = async (task) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    const confirmed = await feedback.confirm(
      `Mark task "${task.title}" as ${nextStatus}?`,
      { title: 'Update Task Status', confirmLabel: 'Update', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;

    setUpdatingTaskId(task._id);
    try {
      await api.patch(`/api/tasks/${task._id}`, { status: nextStatus });
      feedback.success(`Task marked as ${nextStatus}`);
      refresh();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to update task'));
    } finally {
      setUpdatingTaskId('');
    }
  };

  const checkInTime = attendance?.today?.loginTime ? formatTime12(attendance.today.loginTime) : '—';
  const checkOutTime = attendance?.today?.logoutTime ? formatTime12(attendance.today.logoutTime) : '—';

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Header / Welcome Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Hello, {employee?.name || 'Employee'} 👋
          </h1>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <DashboardDateSelector value={selectedDate} onChange={setSelectedDate} />

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
          >
            <Download size={13} className="text-slate-400" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* 2. Top 4 Metric KPI Cards (MatDash Minimal Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Worked Today</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tracking-tight">
              {elapsedToday}
            </div>
            <span className="text-[11px] text-slate-400 font-medium block mt-0.5">Target: 09:00:00</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Clock size={19} />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Hours This Week</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tracking-tight">
              {Number(attendance?.totalHoursWeek ?? 0).toFixed(2)}h
            </div>
            <span className="text-[11px] text-slate-400 font-medium block mt-0.5">45h weekly scheduled</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Calendar size={19} />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Hours This Month</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tracking-tight">
              {Number(attendance?.totalHoursMonth ?? 0).toFixed(2)}h
            </div>
            <span className="text-[11px] text-emerald-600 font-medium block mt-0.5">Current pay period</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CalendarDays size={19} />
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Leave Balance</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tracking-tight">
              {totalLeaves} Days
            </div>
            <span className="text-[11px] text-slate-400 font-medium block mt-0.5">{takenLeaves} days taken this year</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Umbrella size={19} />
          </div>
        </div>
      </div>

      {/* 3. Main Workspace Grid: Left Content (8 cols) + Right Sidebar (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left Column (8 cols) */}
        <div className="lg:col-span-8 space-y-4 sm:space-y-4.5">
          {/* Card: Today's Shift & Attendance Tracker */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <CalendarCheck size={16} />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Shift &amp; Attendance Tracker</h2>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  isShiftCompleted
                    ? isEarlyCheckout
                      ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/60'
                      : 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900/60'
                    : isPunchedIn
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/60'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isShiftCompleted
                      ? isEarlyCheckout
                        ? 'bg-amber-500'
                        : 'bg-blue-500'
                      : isPunchedIn
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-slate-400'
                  }`}
                />
                <span>
                  {isShiftCompleted
                    ? isEarlyCheckout
                      ? 'Early Check Out'
                      : 'Shift Completed'
                    : isPunchedIn
                    ? 'On Shift'
                    : 'Off Shift'}
                </span>
              </span>
            </div>

            {/* Time Display & Punch Action */}
            <div className="py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">Current Time</span>
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                  {formatTime12(now)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                  <span>Worked: <strong className="text-slate-800 dark:text-slate-200">{elapsedToday}</strong></span>
                  <span>•</span>
                  <span>Target: 09:00:00</span>
                </div>
                {isShiftCompleted && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    Shift ended for today. Re-entry is locked until next scheduled shift.
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={isShiftCompleted || isPunching}
                onClick={punch}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-xs ${
                  isShiftCompleted || isPunching
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-200 dark:border-slate-700'
                    : isPunchedIn
                    ? 'bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white cursor-pointer'
                    : 'bg-[#2563eb] hover:bg-[#1d4ed8] active:bg-[#1e40af] text-white cursor-pointer'
                }`}
              >
                <LogOut size={15} className={isPunchedIn ? 'rotate-180' : ''} />
                <span>{isShiftCompleted ? 'Shift Completed' : isPunching ? 'Processing…' : isPunchedIn ? 'Punch Out' : 'Punch In'}</span>
              </button>
            </div>

            {/* Progress Bar towards 9h target */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Daily Target Progress</span>
                <span className="font-semibold text-slate-900 dark:text-white">{progressPercent}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2563eb] transition-all duration-700 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Shift Breakdown Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                <span className="text-[11px] text-slate-500 block">Check In</span>
                <strong className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block mt-0.5">{checkInTime}</strong>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                <span className="text-[11px] text-slate-500 block">Check Out</span>
                <strong className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block mt-0.5">{checkOutTime}</strong>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                <span className="text-[11px] text-slate-500 block">Break Time</span>
                <strong className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block mt-0.5">{breakMinutes}m</strong>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                <span className="text-[11px] text-slate-500 block">Productive</span>
                <strong className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block mt-0.5">{formatElapsed(productiveToday)}</strong>
              </div>
            </div>
          </div>

          {/* Card: Recent Attendance History */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 mb-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Recent Attendance Records</h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/attendance')}
                className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors cursor-pointer"
              >
                View All
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {recentRecords.length > 0 ? (
                recentRecords.map((rec) => {
                  const recDate = rec.date || rec.loginTime ? new Date(rec.date || rec.loginTime) : null;
                  const dayNum = recDate && !Number.isNaN(recDate.getTime())
                    ? String(recDate.getDate()).padStart(2, '0')
                    : '—';
                  const monthLabel = recDate && !Number.isNaN(recDate.getTime())
                    ? recDate.toLocaleDateString('en-US', { month: 'short' })
                    : '';
                  const checkIn = rec.loginTime ? formatTime12(rec.loginTime) : '—';
                  const checkOut = rec.logoutTime ? formatTime12(rec.logoutTime) : 'Active';
                  const statusTone =
                    rec.status === 'Present'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/60'
                      : rec.status === 'Late'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/60'
                      : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/60';

                  return (
                    <div key={rec._id || `${dayNum}-${monthLabel}-${checkIn}`} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center shrink-0">
                          <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">{dayNum}</span>
                          <span className="text-[9px] text-slate-500 uppercase leading-none">{monthLabel}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block text-xs sm:text-sm">
                            {rec.loginTime ? `${checkIn} – ${checkOut}` : 'No punch recorded'}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            {Number(rec.totalHours || 0).toFixed(2)} working hours recorded
                          </span>
                        </div>
                      </div>
                      <span className={`border text-[11px] font-semibold px-2 py-0.5 rounded-full ${statusTone}`}>
                        {rec.status || 'Recorded'}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  No attendance records found yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column (4 cols) */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-4.5">
          {/* Card: Daily Tasks */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="grid size-7 place-items-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0">
                  <ClipboardList size={15} />
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  Daily Tasks
                </h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/tasks')}
                className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors cursor-pointer shrink-0"
              >
                View All
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/50 py-1.5 px-2">
                <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 block">Pending</span>
                <strong className="text-sm font-bold text-slate-900 dark:text-white">{tasksSummary.pending}</strong>
              </div>
              <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/50 py-1.5 px-2">
                <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 block">Active</span>
                <strong className="text-sm font-bold text-slate-900 dark:text-white">{tasksSummary.inProgress}</strong>
              </div>
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50 py-1.5 px-2">
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 block">Done</span>
                <strong className="text-sm font-bold text-slate-900 dark:text-white">{tasksSummary.completed}</strong>
              </div>
            </div>

            {tasks.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto pr-0.5">
                {tasks.slice(0, 5).map((task) => {
                  const isDone = task.status === 'completed';
                  const priorityColor =
                    task.priority === 'high'
                      ? 'bg-rose-500'
                      : task.priority === 'low'
                      ? 'bg-slate-400'
                      : 'bg-amber-500';
                  return (
                    <div key={task._id} className="py-2 first:pt-0.5 last:pb-0 flex items-start justify-between gap-2.5 text-xs">
                      <div className="flex items-start gap-2 min-w-0">
                        <button
                          type="button"
                          disabled={updatingTaskId === task._id}
                          onClick={() => handleToggleTaskStatus(task)}
                          title={isDone ? 'Mark pending' : 'Mark completed'}
                          className="mt-0.5 text-slate-400 hover:text-emerald-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          {isDone ? (
                            <CheckCircle2 size={15} className="text-emerald-600" />
                          ) : (
                            <Circle size={15} />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p className={`font-semibold leading-snug truncate ${isDone ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                            {task.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5 flex-wrap">
                            <span className={`w-1.5 h-1.5 rounded-full ${priorityColor}`} />
                            <span className="capitalize">{task.priority || 'medium'}</span>
                            {task.dueDate && (
                              <>
                                <span>·</span>
                                <span>Due {formatDate(task.dueDate)}</span>
                              </>
                            )}
                            {task.isManagementTask && (
                              <span className="px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold">
                                Assigned
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize shrink-0 ${
                          isDone
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : task.status === 'in progress'
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {task.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                No tasks assigned yet.
              </div>
            )}
          </div>

          {/* Card: Daily Work Report */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="grid size-7 place-items-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <FileCheck2 size={15} />
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  Daily Work Report
                </h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/my-work-report')}
                className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors cursor-pointer shrink-0"
              >
                {todayReport ? 'Edit Report' : 'Submit Report'}
              </button>
            </div>

            {todayReport ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium">
                    {formatDate(todayReport.date)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                    Submitted
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="text-[10px] text-slate-500 block">Hours Logged</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-white">{todayReport.hoursWorked}h</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="text-[10px] text-slate-500 block">Completion</span>
                    <strong className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{todayReport.completion}%</strong>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                    Accomplishments
                  </span>
                  <p className="text-slate-700 dark:text-slate-200 line-clamp-3 leading-relaxed">
                    {todayReport.accomplishments}
                  </p>
                </div>

                {todayReport.blockers && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 rounded-lg px-2.5 py-1.5 line-clamp-2">
                    <strong>Blocker:</strong> {todayReport.blockers}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 flex items-center justify-between gap-2">
                  <span className="text-amber-800 dark:text-amber-200 font-medium">
                    No report submitted for {selectedDate ? formatDate(selectedDate) : 'today'} yet.
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 shrink-0">
                    Pending
                  </span>
                </div>
                {latestReport && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Last report ({formatDate(latestReport.date)})</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {latestReport.hoursWorked}h · {latestReport.completion}%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                      {latestReport.accomplishments}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card: Leave Balances & Quick Apply */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 mb-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Leave Balances</h3>
              <button
                type="button"
                onClick={() => navigate('/leaves')}
                className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors cursor-pointer"
              >
                Apply Leave
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-0.5">
                <span className="text-slate-600 dark:text-slate-400">Sick Leave</span>
                <span className="font-semibold text-slate-900 dark:text-white">Unlimited</span>
              </div>
              <div className="flex items-center justify-between py-0.5 border-t border-slate-50 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Casual Leave</span>
                <span className="font-semibold text-slate-900 dark:text-white">Unlimited</span>
              </div>
              <div className="flex items-center justify-between py-0.5 border-t border-slate-50 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Paid Leave</span>
                <span className="font-semibold text-slate-900 dark:text-white">12 Days</span>
              </div>
              <div className="flex items-center justify-between py-0.5 border-t border-slate-50 dark:border-slate-800/50">
                <span className="text-slate-600 dark:text-slate-400">Birthday Leave</span>
                <span className="font-semibold text-slate-900 dark:text-white">1 Day</span>
              </div>
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500">Pending Requests</span>
              <span className="font-bold text-amber-600">{pendingLeaves}</span>
            </div>
          </div>

          {/* Card: Quick Payslips */}
          <div className="bg-white dark:bg-[#111827] rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 mb-1.5">
              <div className="flex items-center gap-1.5">
                <CreditCard size={14} className="text-[#2563eb]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Payroll</h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/my-payroll')}
                className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors cursor-pointer"
              >
                Payslips
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              No new payslips pending. Access your monthly salary slips anytime.
            </p>
          </div>
        </div>
      </div>

      <CheckOutSummaryModal
        isOpen={checkOutSummaryOpen}
        onClose={() => setCheckOutSummaryOpen(false)}
        onProceedCheckout={proceedPunchOutAfterSummary}
        workedHours={workedHoursDecimal}
      />

      <EarlyCheckoutReasonModal
        isOpen={earlyCheckoutModalOpen}
        onClose={() => setEarlyCheckoutModalOpen(false)}
        onSubmit={submitEarlyCheckout}
        workedHours={workedHoursDecimal}
        minHours={Number(attendanceStatus?.earlyCheckoutMinHours || 7.5)}
        submitting={submittingEarlyCheckout}
        serverError={earlyCheckoutError}
      />
    </div>
  );
};

export default EmployeeDashboard;
