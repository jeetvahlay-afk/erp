import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Briefcase,
  CalendarCheck,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  GraduationCap,
  Timer,
  User,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import useLiveData from '../hooks/useLiveData';
import api, { getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { LoadingState, ErrorState } from '../components/ui/EnterpriseUI';
import DashboardDateSelector from '../components/DashboardDateSelector';

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const { data, loading, error, refresh } = useLiveData(
    selectedDate ? `/api/dashboard/admin?date=${selectedDate}` : '/api/dashboard/admin'
  );
  const [attendancePeriod, setAttendancePeriod] = useState('week');
  const [payrollPeriod, setPayrollPeriod] = useState('6months');
  const [hoveredPayrollIdx, setHoveredPayrollIdx] = useState(null);

  const kpis = data?.kpis || {};
  const totalStaff = kpis.totalEmployees || 0;
  const activeStaff = kpis.activeEmployees || 0;
  const presentToday = kpis.presentToday || 0;
  const payrollAmount = kpis.payrollNet || 0;
  const rec = data?.recruitment || {};
  const dailyCount = rec.daily ?? (rec.applied || 0);
  const assessmentCount = rec.assessment || 0;
  const interviewCount = rec.interview ?? rec.interviewed ?? 0;
  const trainingCount = (rec.training || 0) + (rec.hired || 0);
  const recTotal = dailyCount + assessmentCount + interviewCount + trainingCount;

  // 7-day attendance distribution or monthly weekly breakdown from real data
  const attendanceDays = useMemo(() => {
    if (attendancePeriod === 'month' && Array.isArray(data?.monthlyAttendance) && data.monthlyAttendance.length > 0) {
      return data.monthlyAttendance.map((item) => ({
        day: item.label || item.week || item.date,
        present: item.present || 0,
        late: item.late || 0,
        absent: item.absent || 0,
      }));
    }
    if (Array.isArray(data?.weeklyAttendance) && data.weeklyAttendance.length > 0) {
      return data.weeklyAttendance.map((item) => ({
        day: item.label || item.date,
        present: item.present || 0,
        late: item.late || 0,
        absent: item.absent || 0,
      }));
    }
    return [];
  }, [data?.weeklyAttendance, data?.monthlyAttendance, attendancePeriod]);

  // Dynamic scale calculation based on highest metric or total staff
  const chartScale = useMemo(() => {
    const maxDataVal = Math.max(
      0,
      ...attendanceDays.flatMap((item) => [
        Number(item.present || 0),
        Number(item.late || 0),
        Number(item.absent || 0),
      ])
    );
    const targetMax = Math.max(Number(totalStaff || 0), Number(activeStaff || 0), maxDataVal, 5);

    let cleanMax;
    if (targetMax <= 5) cleanMax = 5;
    else if (targetMax <= 10) cleanMax = 10;
    else if (targetMax <= 20) cleanMax = 20;
    else if (targetMax <= 30) cleanMax = 30;
    else if (targetMax <= 50) cleanMax = 50;
    else if (targetMax <= 100) cleanMax = 100;
    else if (targetMax <= 250) cleanMax = 250;
    else cleanMax = Math.ceil(targetMax / 50) * 50;

    const step = cleanMax / 5;
    const steps = [cleanMax, Math.round(step * 4), Math.round(step * 3), Math.round(step * 2), Math.round(step), 0];
    return { max: cleanMax, steps };
  }, [attendanceDays, totalStaff, activeStaff]);

  // Department Breakdown from real distribution
  const departments = useMemo(() => {
    if (Array.isArray(data?.distribution) && data.distribution.length > 0) {
      return data.distribution.map((item) => {
        const count = Number(item.value || 0);
        const percentage = totalStaff > 0 ? Number(((count / totalStaff) * 100).toFixed(1)) : 0;
        return {
          name: item.label || 'Unassigned',
          count,
          percentage,
        };
      });
    }
    return [];
  }, [data?.distribution, totalStaff]);

  // Pending Leave Approvals from real data
  const pendingLeaves = useMemo(() => {
    if (Array.isArray(data?.pendingApprovals) && data.pendingApprovals.length > 0) {
      return data.pendingApprovals.map((leave) => {
        const start = leave.startDate ? new Date(leave.startDate) : null;
        const end = leave.endDate ? new Date(leave.endDate) : null;
        const days = start && end ? Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1) : 1;
        const avatar = leave.user?.profileImage
          ? (leave.user.profileImage.startsWith('http') ? leave.user.profileImage : `/api/users/${leave.user._id}/avatar`)
          : '';
        return {
          id: leave._id,
          name: leave.user?.name || 'Staff Member',
          avatar,
          leaveType: leave.leaveType || 'Leave',
          from: start ? start.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }) : '—',
          to: end ? end.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }) : '—',
          days,
        };
      });
    }
    return [];
  }, [data?.pendingApprovals]);

  const handleLeaveDecision = async (leaveId, status) => {
    try {
      await api.put(`/api/leaves/${leaveId}/status`, { status });
      feedback.success(`Leave request ${status.toLowerCase()}`);
      refresh();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to update leave status'));
    }
  };

  // Payroll Trend Line Points + Dynamic Y-Axis calculated from real DB Payroll totals
  const formatCompactInr = (amount) => {
    const n = Number(amount || 0);
    if (n <= 0) return '₹0';
    if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)}Cr`;
    if (n >= 1000000) return `₹${(n / 100000).toFixed(1)}L`;
    if (n >= 1000) return `₹${Math.round(n / 1000)}K`;
    return `₹${Math.round(n)}`;
  };

  const payrollChart = useMemo(() => {
    const trend = payrollPeriod === 'year' && Array.isArray(data?.payrollTrend12)
      ? data.payrollTrend12
      : (Array.isArray(data?.payrollTrend) ? data.payrollTrend : []);

    if (!trend.length) {
      return {
        points: [],
        yTicks: [
          { value: 100000, label: '₹100K', y: 18 },
          { value: 75000, label: '₹75K', y: 48.5 },
          { value: 50000, label: '₹50K', y: 79 },
          { value: 25000, label: '₹25K', y: 109.5 },
          { value: 0, label: '₹0', y: 140 },
        ],
        polyline: '20,140 460,140',
        area: '20,140 460,140',
      };
    }

    const rawMax = Math.max(...trend.map((t) => Number(t.net || 0)), 0);
    let niceMax;
    if (rawMax <= 0) niceMax = 100000;
    else if (rawMax <= 20000) niceMax = Math.ceil(rawMax / 5000) * 5000;
    else if (rawMax <= 100000) niceMax = Math.ceil(rawMax / 20000) * 20000;
    else if (rawMax <= 500000) niceMax = Math.ceil(rawMax / 50000) * 50000;
    else if (rawMax <= 2000000) niceMax = Math.ceil(rawMax / 200000) * 200000;
    else niceMax = Math.ceil(rawMax / 500000) * 500000;

    const topY = 18;
    const bottomY = 140;
    const chartH = bottomY - topY;
    const leftX = 20;
    const rightX = 460;
    const chartW = rightX - leftX;

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => ({
      value: Math.round(niceMax * ratio),
      label: formatCompactInr(niceMax * ratio),
      y: topY + chartH * (1 - ratio),
    }));

    const points = trend.map((t, index) => {
      const net = Math.max(0, Number(t.net || 0));
      const gross = Math.max(0, Number(t.gross || 0));
      const count = Number(t.count || 0);
      const x = trend.length > 1 ? Math.round(leftX + (index / (trend.length - 1)) * chartW) : Math.round((leftX + rightX) / 2);
      const y = Math.round(bottomY - (net / niceMax) * chartH);
      return {
        key: t.key || `${t.label}-${index}`,
        month: t.label || t.key,
        net,
        gross,
        count,
        formatted: `₹${net.toLocaleString('en-IN')}`,
        compact: formatCompactInr(net),
        x,
        y,
      };
    });

    const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
    const area = `${points[0].x},${bottomY} ${polyline} ${points[points.length - 1].x},${bottomY}`;
    return { points, yTicks, polyline, area };
  }, [data?.payrollTrend, data?.payrollTrend12, payrollPeriod]);

  if (loading && !data) return <LoadingState label="Loading admin dashboard…" />;
  if (error && !data) return <ErrorState message={error} retry={refresh} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Admin Dashboard
          </h1>
        </div>

        {/* Date Selector Pill */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <DashboardDateSelector value={selectedDate} onChange={setSelectedDate} />
        </div>
      </div>

      {/* 2. Top 4 KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1: Total Staff */}
        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 12%, transparent)',
              color: 'var(--erp-primary, #2563eb)',
            }}
          >
            <Users size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Total Staff</span>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none my-0.5">
              {totalStaff}
            </div>
            <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
              <ArrowUpRight size={12} />
              <span>+{kpis.newJoiners || 0} joined this month</span>
            </div>
          </div>
        </div>

        {/* Card 2: Active Staff */}
        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] dark:bg-emerald-950/60 text-[#10b981] flex items-center justify-center shrink-0">
            <UserCheck size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Active Staff</span>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none my-0.5">
              {activeStaff}
            </div>
            <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
              <UserCheck size={12} />
              <span>{totalStaff > 0 ? Math.round((activeStaff / totalStaff) * 100) : 0}% of total staff</span>
            </div>
          </div>
        </div>

        {/* Card 3: Present Today */}
        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f5f3ff] dark:bg-purple-950/60 text-[#7c3aed] flex items-center justify-center shrink-0">
            <CalendarCheck size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Present Today</span>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none my-0.5">
              {presentToday}
            </div>
            <span
              className="text-[11px] font-semibold block"
              style={{ color: 'var(--erp-primary, #2563eb)' }}
            >
              {activeStaff > 0 ? ((presentToday / activeStaff) * 100).toFixed(1) : '0.0'}% attendance rate
            </span>
          </div>
        </div>

        {/* Card 4: Monthly Payroll Disbursement */}
        <div className="bg-white dark:bg-[#111827] rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#fffbeb] dark:bg-amber-950/60 text-[#d97706] flex items-center justify-center shrink-0">
            <CreditCard size={19} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block truncate">
              Monthly Payroll
            </span>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none my-0.5">
              ₹{payrollAmount.toLocaleString('en-IN')}
            </div>
            <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              <span>{kpis.payrollCount || 0} slips · {kpis.paidCount || 0} paid</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Middle Row: Attendance Overview (7 cols) & Department Breakdown (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Attendance Overview Card */}
        <div className="lg:col-span-7 bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            {/* Header: Title + Period Pills */}
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Attendance Overview</h2>
              <div className="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg flex items-center text-xs">
                <button
                  type="button"
                  onClick={() => setAttendancePeriod('week')}
                  className="px-3 py-1 rounded-md font-semibold transition-all cursor-pointer text-xs"
                  style={attendancePeriod === 'week' ? { backgroundColor: 'var(--erp-primary, #2563eb)', color: '#ffffff' } : {}}
                >
                  This Week
                </button>
                <button
                  type="button"
                  onClick={() => setAttendancePeriod('month')}
                  className="px-3 py-1 rounded-md font-semibold transition-all cursor-pointer text-xs"
                  style={attendancePeriod === 'month' ? { backgroundColor: 'var(--erp-primary, #2563eb)', color: '#ffffff' } : {}}
                >
                  This Month
                </button>
              </div>
            </div>

            {/* Split: Chart (Left) + 4 Stat Tiles (Right) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Left Column: Bar Chart */}
              <div className="md:col-span-8 flex flex-col justify-between">
                {/* Legend */}
                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 mb-2 ml-8">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }} />
                    <span>Present</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#f59e0b]" />
                    <span>Late</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#ef4444]" />
                    <span>Absent</span>
                  </div>
                </div>

                {/* Dynamic Y-Axis Gridlines + Day/Week Bar Columns */}
                <div className="relative h-40 flex items-end">
                  {/* Dynamic Horizontal Gridlines & Values */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[10px] text-slate-400 font-medium">
                    {chartScale.steps.map((stepVal, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-6 text-right font-mono">{stepVal}</span>
                        <div
                          className={`flex-1 border-b ${
                            stepVal === 0
                              ? 'border-slate-200 dark:border-slate-700'
                              : 'border-slate-100 dark:border-slate-800'
                          }`}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Day Columns */}
                  <div className="relative z-10 w-full pl-8 pr-1 flex items-end justify-between h-32">
                    {attendanceDays.map((item) => {
                      const presentH = item.present > 0 ? Math.max(6, Math.min(100, (item.present / chartScale.max) * 100)) : 0;
                      const lateH = item.late > 0 ? Math.max(6, Math.min(100, (item.late / chartScale.max) * 100)) : 0;
                      const absentH = item.absent > 0 ? Math.max(6, Math.min(100, (item.absent / chartScale.max) * 100)) : 0;

                      return (
                        <div key={item.day} className="flex flex-col items-center gap-1 flex-1 group relative">
                          {/* Tooltip on Hover */}
                          <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-md z-30 whitespace-nowrap">
                            <span className="font-bold">{item.day}:</span> P:{item.present} | L:{item.late} | A:{item.absent}
                          </div>

                          <div className="flex items-end gap-1 h-28">
                            {/* Present Bar (Theme Primary) */}
                            <div
                              style={{
                                height: `${presentH}%`,
                                backgroundColor: 'var(--erp-primary, #2563eb)',
                              }}
                              className="w-2.5 sm:w-3.5 rounded-t-[3px] transition-all duration-300 hover:brightness-110 cursor-pointer"
                              title={`Present: ${item.present}`}
                            />
                            {/* Late Bar (Amber) */}
                            <div
                              style={{ height: `${lateH}%` }}
                              className="w-2 sm:w-2.5 bg-[#f59e0b] rounded-t-[2px] transition-all duration-300 hover:brightness-110 cursor-pointer"
                              title={`Late: ${item.late}`}
                            />
                            {/* Absent Bar (Red) */}
                            <div
                              style={{ height: `${absentH}%` }}
                              className="w-2 sm:w-2.5 bg-[#ef4444] rounded-t-[2px] transition-all duration-300 hover:brightness-110 cursor-pointer"
                              title={`Absent: ${item.absent}`}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
                            {item.day}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: 4 Rounded Stat Tiles */}
              <div className="md:col-span-4 space-y-2">
                {/* 1. Present */}
                <div className="bg-[#ecfdf5] dark:bg-emerald-950/40 border border-[#d1fae5] dark:border-emerald-900/40 rounded-lg p-2.5 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-emerald-100/60 text-[#10b981] flex items-center justify-center shrink-0">
                    <User size={15} />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Present</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-white block leading-tight">{presentToday}</strong>
                  </div>
                </div>

                {/* 2. Late */}
                <div className="bg-[#fffbeb] dark:bg-amber-950/40 border border-[#fef3c7] dark:border-amber-900/40 rounded-lg p-2.5 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-amber-100/60 text-[#f59e0b] flex items-center justify-center shrink-0">
                    <Clock size={15} />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Late</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-white block leading-tight">{kpis.lateToday ?? 0}</strong>
                  </div>
                </div>

                {/* 3. Absent */}
                <div className="bg-[#fef2f2] dark:bg-rose-950/40 border border-[#fee2e2] dark:border-rose-900/40 rounded-lg p-2.5 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-rose-100/60 text-[#ef4444] flex items-center justify-center shrink-0">
                    <UserX size={15} />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Absent</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-white block leading-tight">{kpis.absentToday ?? 0}</strong>
                  </div>
                </div>

                {/* 4. Attendance Rate */}
                <div
                  className="rounded-lg p-2.5 flex items-center gap-2.5 border"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 8%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 20%, transparent)',
                  }}
                >
                  <div
                    className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 18%, transparent)',
                      color: 'var(--erp-primary, #2563eb)',
                    }}
                  >
                    <Timer size={15} />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Attendance Rate</span>
                    <strong className="text-sm font-bold text-slate-900 dark:text-white block leading-tight">
                      {activeStaff > 0 ? Math.round((presentToday / activeStaff) * 100) : 0}%
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Department Breakdown Card */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Department Breakdown</h2>
              <span className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300 shadow-2xs">
                Total: {totalStaff}
              </span>
            </div>

            <div className="space-y-2.5 pt-1">
              {departments.length ? (
                departments.map((dept) => (
                  <div key={dept.name} className="flex items-center justify-between text-xs">
                    <span className="w-20 font-medium text-slate-700 dark:text-slate-300 truncate">{dept.name}</span>
                    <div className="flex-1 mx-2.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{
                          width: `${dept.percentage}%`,
                          backgroundColor: 'var(--erp-primary, #2563eb)',
                        }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                    </div>
                    <span className="w-16 text-right font-bold text-slate-800 dark:text-slate-200">
                      {dept.count} <span className="font-medium text-slate-400">({dept.percentage}%)</span>
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-center py-6 text-xs text-slate-400">No department data available</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Bottom Row: Payroll Trends (4 cols) + Pending Leaves (5 cols) + Recruitment Pipeline (3 cols) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Card 1: Payroll Trends (4 cols) */}
        <div className="lg:col-span-4 bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Payroll Trends</h2>
                {hoveredPayrollIdx !== null && payrollChart.points[hoveredPayrollIdx] && (
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {payrollChart.points[hoveredPayrollIdx].key}:{' '}
                    <span className="text-slate-800 dark:text-slate-200 font-bold">
                      {payrollChart.points[hoveredPayrollIdx].formatted}
                    </span>{' '}
                    ({payrollChart.points[hoveredPayrollIdx].count} slips)
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setHoveredPayrollIdx(null);
                  setPayrollPeriod((p) => (p === '6months' ? 'year' : '6months'));
                }}
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300 shadow-2xs flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <span>{payrollPeriod === '6months' ? 'Last 6 Months' : 'Last 12 Months'}</span>
                <ChevronDown size={12} className="text-slate-400" />
              </button>
            </div>

            {/* SVG Line Chart with Real Dynamic Y-Axis */}
            <div className="relative pt-1">
              <div className="flex items-stretch">
                {/* Dynamic Y-axis labels aligned to SVG gridlines */}
                <div className="w-11 h-40 relative text-[10px] text-slate-400 font-medium shrink-0">
                  {payrollChart.yTicks.map((tick) => (
                    <span
                      key={tick.value}
                      style={{ top: `${(tick.y / 160) * 100}%` }}
                      className="absolute right-1.5 -translate-y-1/2 leading-none tabular-nums"
                    >
                      {tick.label}
                    </span>
                  ))}
                </div>

                <div className="flex-1 relative h-40">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 480 160">
                    <defs>
                      <linearGradient id="payroll-gradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--erp-primary, #2563eb)" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="var(--erp-primary, #2563eb)" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal gridlines matching Y-axis ticks */}
                    {payrollChart.yTicks.map((tick) => (
                      <line
                        key={tick.value}
                        x1="20"
                        y1={tick.y}
                        x2="460"
                        y2={tick.y}
                        stroke="currentColor"
                        className="text-slate-100 dark:text-slate-800"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                    ))}

                    {/* Gradient area underneath */}
                    <polygon points={payrollChart.area} fill="url(#payroll-gradient)" />

                    {/* Smooth vibrant line */}
                    <polyline
                      points={payrollChart.polyline}
                      fill="none"
                      stroke="var(--erp-primary, #2563eb)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Interactive dots + X-axis labels */}
                    {payrollChart.points.map((pt, idx) => {
                      const isActive = hoveredPayrollIdx === idx;
                      return (
                        <g
                          key={pt.key}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredPayrollIdx(idx)}
                          onMouseLeave={() => setHoveredPayrollIdx(null)}
                        >
                          <circle cx={pt.x} cy={pt.y} r="12" fill="transparent" />
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isActive ? '6' : '4.5'}
                            fill="#ffffff"
                            stroke="var(--erp-primary, #2563eb)"
                            strokeWidth="2.5"
                          />
                          {isActive && (
                            <text
                              x={pt.x}
                              y={Math.max(12, pt.y - 10)}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="700"
                              fill="currentColor"
                              className="text-slate-700 dark:text-slate-200"
                            >
                              {pt.compact}
                            </text>
                          )}
                          <text
                            x={pt.x}
                            y="156"
                            textAnchor="middle"
                            fontSize={payrollChart.points.length > 8 ? '10' : '11.5'}
                            fontWeight={isActive ? '700' : '500'}
                            fill="currentColor"
                            className="text-slate-500 dark:text-slate-400"
                          >
                            {pt.month}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Pending Leave Approvals (5 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 mb-2.5">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Pending Leave Approvals</h2>
              <button
                type="button"
                onClick={() => navigate('/manage-leaves')}
                className="text-xs font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--erp-primary, #2563eb)' }}
              >
                <span>View All</span>
                <span>→</span>
              </button>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[10px] uppercase font-bold text-slate-400 tracking-wider border-b border-slate-100 dark:border-slate-800">
                    <th className="pb-1.5 font-bold">EMPLOYEE</th>
                    <th className="pb-1.5 font-bold">LEAVE TYPE</th>
                    <th className="pb-1.5 font-bold">FROM</th>
                    <th className="pb-1.5 font-bold">TO</th>
                    <th className="pb-1.5 font-bold text-center">DAYS</th>
                    <th className="pb-1.5 font-bold text-center">ACTION</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingLeaves.length ? (
                    pendingLeaves.map((leave) => (
                      <tr key={leave.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {leave.avatar ? (
                              <img
                                src={leave.avatar}
                                alt=""
                                className="w-6 h-6 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                                {leave.name?.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span className="font-semibold text-slate-900 dark:text-white text-xs truncate">
                              {leave.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-300">{leave.leaveType}</td>
                        <td className="py-2 text-slate-500 whitespace-nowrap">{leave.from}</td>
                        <td className="py-2 text-slate-500 whitespace-nowrap">{leave.to}</td>
                        <td className="py-2 font-bold text-slate-800 dark:text-slate-200 text-center">{leave.days}</td>
                        <td className="py-2">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleLeaveDecision(leave.id, 'Approved')}
                              className="w-5.5 h-5.5 rounded-md bg-[#ecfdf5] hover:bg-emerald-100 text-[#10b981] flex items-center justify-center transition-colors cursor-pointer"
                              title="Approve"
                            >
                              <Check size={12} strokeWidth={2.5} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLeaveDecision(leave.id, 'Rejected')}
                              className="w-5.5 h-5.5 rounded-md bg-[#fef2f2] hover:bg-rose-100 text-[#ef4444] flex items-center justify-center transition-colors cursor-pointer"
                              title="Reject"
                            >
                              <X size={12} strokeWidth={2.5} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="py-6 text-center text-slate-400 text-xs">
                        No pending leave approvals
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Card 3: Recruitment Pipeline (3 cols) */}
        <div className="lg:col-span-3 bg-white dark:bg-[#111827] rounded-xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Recruitment Pipeline</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Live candidate tracking status</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/manage-interviews')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer transition-colors"
                title="Open Recruitment Management"
              >
                <span>Manage</span>
                <ArrowUpRight size={13} />
              </button>
            </div>

            {/* Pipeline Progress Bar */}
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex mb-2.5">
              {recTotal > 0 ? (
                <>
                  {dailyCount > 0 && (
                    <div
                      style={{ flex: dailyCount, backgroundColor: 'var(--erp-primary, #2563eb)' }}
                      className="h-full"
                      title={`Daily Intake: ${dailyCount}`}
                    />
                  )}
                  {assessmentCount > 0 && (
                    <div style={{ flex: assessmentCount }} className="bg-amber-500 h-full" title={`Assessment: ${assessmentCount}`} />
                  )}
                  {interviewCount > 0 && (
                    <div style={{ flex: interviewCount }} className="bg-purple-600 h-full" title={`Interview: ${interviewCount}`} />
                  )}
                  {trainingCount > 0 && (
                    <div style={{ flex: trainingCount }} className="bg-emerald-500 h-full" title={`Training: ${trainingCount}`} />
                  )}
                </>
              ) : (
                <div className="w-full bg-slate-200 dark:bg-slate-700 h-full" />
              )}
            </div>

            {/* 4 Vertical Metric Boxes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5 text-center">
              {/* Daily */}
              <button
                type="button"
                onClick={() => navigate('/manage-interviews?section=daily')}
                className="rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 10%, transparent)',
                }}
                title="Click to view daily candidate intake"
              >
                <div
                  className="w-6 h-6 rounded-md flex items-center justify-center mb-1"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 18%, transparent)',
                    color: 'var(--erp-primary, #2563eb)',
                  }}
                >
                  <Users size={13} />
                </div>
                <strong className="text-base font-bold text-slate-900 dark:text-white leading-tight">{dailyCount}</strong>
                <span className="text-[9px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">Daily</span>
              </button>

              {/* Assessment */}
              <button
                type="button"
                onClick={() => navigate('/manage-interviews?section=assessment')}
                className="bg-[#fffbeb] dark:bg-amber-950/40 rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
                title="Click to view candidates in assessment stage"
              >
                <div className="w-6 h-6 rounded-md bg-amber-100/60 text-[#f59e0b] flex items-center justify-center mb-1">
                  <UserCheck size={13} />
                </div>
                <strong className="text-base font-bold text-slate-900 dark:text-white leading-tight">{assessmentCount}</strong>
                <span className="text-[9px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">Assessment</span>
              </button>

              {/* Interview */}
              <button
                type="button"
                onClick={() => navigate('/manage-interviews?section=interview')}
                className="bg-[#f5f3ff] dark:bg-purple-950/40 rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
                title="Click to view candidates in 1st/2nd round interviews"
              >
                <div className="w-6 h-6 rounded-md bg-purple-100/60 text-[#7c3aed] flex items-center justify-center mb-1">
                  <Briefcase size={13} />
                </div>
                <strong className="text-base font-bold text-slate-900 dark:text-white leading-tight">{interviewCount}</strong>
                <span className="text-[9px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">Interview</span>
              </button>

              {/* Training */}
              <button
                type="button"
                onClick={() => navigate('/manage-interviews?section=training')}
                className="bg-[#ecfdf5] dark:bg-emerald-950/40 rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-all hover:scale-[1.03] active:scale-95"
                title="Click to view training and onboarded candidates"
              >
                <div className="w-6 h-6 rounded-md bg-emerald-100/60 text-[#10b981] flex items-center justify-center mb-1">
                  <GraduationCap size={13} />
                </div>
                <strong className="text-base font-bold text-emerald-600 dark:text-emerald-400 leading-tight">{trainingCount}</strong>
                <span className="text-[9px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">Training</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
