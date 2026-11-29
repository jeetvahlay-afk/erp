import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Building,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit,
  Edit3,
  FileText,
  GraduationCap,
  Hourglass,
  IdCard,
  Info,
  LayoutGrid,
  Mail,
  Moon,
  Phone,
  Power,
  ShieldAlert,
  Store,
  Sun,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  formatCurrency,
  formatDate,
  formatNumber,
  formatTime,
} from '../components/ui/EnterpriseUI';

const displayTime = (value) =>
  value
    ? new Date(`2000-01-01T${value}`).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : '—';

const calculateShiftDuration = (shift) => {
  if (!shift?.startTime || !shift?.endTime) return 0;
  const [sh, sm] = shift.startTime.split(':').map(Number);
  const [eh, em] = shift.endTime.split(':').map(Number);
  let minutes = eh * 60 + em - (sh * 60 + sm);
  const isNight = Boolean(shift.isNightShift || (shift.startTime && shift.endTime && shift.endTime <= shift.startTime));
  if (minutes <= 0 || isNight) minutes += 1440;
  return Number((minutes / 60).toFixed(1));
};

const getStatusBadge = (emp) => {
  if (emp?.employmentType === 'Probation' || emp?.probationStatus === 'In Probation') {
    return {
      label: 'In Probation',
      bg: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/60 dark:border-amber-800',
      dot: 'bg-amber-500',
    };
  }
  if (emp?.isActive) {
    return {
      label: 'Active',
      bg: 'bg-emerald-50 text-emerald-700 border-emerald-200/60',
      dot: 'bg-emerald-500',
    };
  }
  const reason = (emp?.separationType || emp?.exitReason || 'Inactive').trim();
  const lower = reason.toLowerCase();
  if (lower.includes('terminat')) {
    return {
      label: 'Terminated',
      bg: 'bg-rose-50 text-rose-700 border-rose-200/60',
      dot: 'bg-rose-500',
    };
  }
  if (lower.includes('absco')) {
    return {
      label: 'Absconded',
      bg: 'bg-purple-50 text-purple-700 border-purple-200/60',
      dot: 'bg-purple-500',
    };
  }
  if (lower.includes('resign')) {
    return {
      label: 'Resigned',
      bg: 'bg-amber-50 text-amber-700 border-amber-200/60',
      dot: 'bg-amber-500',
    };
  }
  if (lower.includes('retire')) {
    return {
      label: 'Retired',
      bg: 'bg-sky-50 text-sky-700 border-sky-200/60',
      dot: 'bg-sky-500',
    };
  }
  if (lower.includes('contract')) {
    return {
      label: 'Contract Ended',
      bg: 'bg-slate-100 text-slate-700 border-slate-200/60',
      dot: 'bg-slate-500',
    };
  }
  return {
    label: reason || 'Inactive',
    bg: 'bg-rose-50 text-rose-700 border-rose-200/60',
    dot: 'bg-rose-500',
  };
};

const EmployeeDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [now] = useState(() => Date.now());
  const [employee, setEmployee] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [payrolls, setPayrolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const docInputRef = useRef(null);
  const [offboardOpen, setOffboardOpen] = useState(false);
  const [offboardForm, setOffboardForm] = useState({
    exitDate: new Date().toISOString().slice(0, 10),
    reason: '',
    separationType: 'Resigned',
  });
  const [offboarding, setOffboarding] = useState(false);

  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [reactivateForm, setReactivateForm] = useState({
    reactivationDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [reactivating, setReactivating] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [probationDeciding, setProbationDeciding] = useState(false);
  const avatarInputRef = useRef(null);

  const handleProbationDecision = async (decision, durationMonths = 1, reason = '') => {
    const labelMap = {
      official: `convert ${employee?.name || 'this candidate'} to an Official Employee`,
      extend: `extend ${employee?.name || 'this candidate'}'s probation by ${durationMonths} month(s)`,
      terminate: `reject ${employee?.name || 'this candidate'} and mark them Ineligible`,
    };
    const accepted = await feedback.confirm(`Do you want to ${labelMap[decision] || 'proceed'}?`, {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: decision === 'terminate' ? 'danger' : 'warning',
    });
    if (!accepted) return;

    setProbationDeciding(true);
    try {
      const res = await api.post(`/api/users/${employee._id}/probation-decision`, {
        decision,
        durationMonths,
        reason,
      });
      feedback.success(res.data?.message || 'Decision recorded successfully');
      setEmployee(res.data?.user || {
        ...employee,
        isActive: decision === 'terminate' ? false : employee.isActive,
        employmentType: decision === 'official' ? 'Full Time' : employee.employmentType,
        probationStatus:
          decision === 'official' ? 'Completed' : decision === 'terminate' ? 'Terminated' : 'Extended',
      });
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to process probation decision'));
    } finally {
      setProbationDeciding(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      feedback.error('Profile photo must be under 4 MB');
      return;
    }
    const fd = new FormData();
    fd.append('profileImage', file);
    setUploadingAvatar(true);
    try {
      const res = await api.post(`/api/users/${employee._id}/avatar`, fd);
      feedback.success('Profile photo updated successfully');
      setEmployee((prev) => ({
        ...prev,
        profileImage: `${res.data.profileImage}?t=${Date.now()}`,
      }));
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to update profile photo'));
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [employeeResponse, shiftResponse] = await Promise.all([
        api.get(`/api/users/${id}`),
        api.get('/api/settings/shifts').catch(() => ({ data: [] })),
      ]);
      setEmployee(employeeResponse.data);
      setShifts(asArray(shiftResponse.data));

      try {
        const attendanceResponse = await api.get(`/api/attendance/user/${id}`);
        setAttendance(asArray(attendanceResponse.data));
      } catch (err) {
        console.warn('Unable to load employee attendance:', err);
        setAttendance([]);
      }

      try {
        const leaveResponse = await api.get(`/api/leaves?userId=${id}`);
        setLeaves(asArray(leaveResponse.data));
      } catch (err) {
        console.warn('Unable to load employee leaves:', err);
        setLeaves([]);
      }

      try {
        const payrollResponse = await api.get(`/api/payroll?userId=${id}`);
        setPayrolls(asArray(payrollResponse.data));
      } catch (err) {
        console.warn('Unable to load employee payroll:', err);
        setPayrolls([]);
      }
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to load employee details'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const uploadDoc = async (file) => {
    if (!file) return;
    const payload = new FormData();
    payload.append('document', file);
    try {
      await api.post(`/api/users/${id}/documents`, payload);
      feedback.success('Document uploaded successfully.');
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to upload document'));
    }
  };

  const downloadDoc = async (doc) => {
    try {
      const response = await api.get(`/api/users/${id}/documents/${doc._id}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', doc.name);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      feedback.error('Unable to download document');
    }
  };

  const deleteDoc = async (doc) => {
    const accepted = await feedback.confirm(`Are you sure you want to delete ${doc.name}?`, {
      title: 'Delete Document',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!accepted) return;
    try {
      await api.delete(`/api/users/${id}/documents/${doc._id}`);
      feedback.success('Document deleted successfully.');
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to delete document'));
    }
  };

  const offboard = async () => {
    if (!offboardForm.exitDate) {
      feedback.error('Exit date is required.');
      return;
    }
    if (!offboardForm.reason.trim()) {
      feedback.error('Please enter the reason for deactivation.');
      return;
    }
    setOffboarding(true);
    try {
      await api.patch(`/api/users/${id}/status`, {
        isActive: false,
        exitDate: offboardForm.exitDate,
        exitReason: offboardForm.reason.trim(),
        separationType: offboardForm.separationType,
      });
      feedback.success(`${employee.name} has been deactivated.`);
      setOffboardOpen(false);
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to deactivate employee'));
    } finally {
      setOffboarding(false);
    }
  };

  const reactivate = async () => {
    if (!reactivateForm.reactivationDate) {
      feedback.error('Reactivation date is required.');
      return;
    }
    if (!reactivateForm.reason.trim()) {
      feedback.error('Please enter the reason for reactivation.');
      return;
    }
    setReactivating(true);
    try {
      await api.patch(`/api/users/${id}/status`, {
        isActive: true,
        reactivationDate: reactivateForm.reactivationDate,
        reactivationReason: reactivateForm.reason.trim(),
      });
      feedback.success(`${employee.name} has been reactivated.`);
      setReactivateOpen(false);
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to reactivate employee'));
    } finally {
      setReactivating(false);
    }
  };

  const stats = useMemo(
    () => ({
      attendance: attendance.length,
      hours: attendance.reduce((total, item) => total + Number(item.totalHours || 0), 0),
      approvedLeaves: leaves.filter((item) => item.status === 'Approved').length,
      pendingLeaves: leaves.filter((item) => item.status === 'Pending').length,
    }),
    [attendance, leaves]
  );

  const initials = useMemo(() => {
    if (!employee?.name) return 'SS';
    const parts = employee.name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }, [employee?.name]);

  const employeeShift = useMemo(() => {
    if (!employee?.shift || !shifts.length) return null;
    return shifts.find((s) => s.id === employee.shift || s._id === employee.shift) || null;
  }, [employee?.shift, shifts]);

  if (loading) return <LoadingState label="Loading employee profile…" />;
  if (error) return <ErrorState message={error} retry={load} />;
  if (!employee) return <EmptyState title="Employee not found" />;

  const latestPayroll = payrolls[0];

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'personal', label: 'Personal', icon: User },
    { id: 'bank', label: 'Bank & Family', icon: Banknote },
    { id: 'education', label: 'Education', icon: GraduationCap },
    { id: 'experience', label: 'Experience', icon: CalendarDays },
    { id: 'documents', label: 'Documents', icon: FileText },
  ];

  const isProbation = employee?.employmentType === 'Probation' || employee?.probationStatus === 'In Probation';
  const probationStart = employee?.probationStartDate || employee?.joiningDate;
  const daysInProbation = probationStart
    ? Math.max(0, Math.floor((now - new Date(probationStart).getTime()) / (24 * 60 * 60 * 1000)))
    : 0;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* Page Header */}
      <PageHeader
        title="Employee Details"
        breadcrumbs={['Employees', employee.name]}
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate('/manage-employee')}
              className="border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs flex items-center gap-1.5 cursor-pointer transition"
            >
              <ArrowLeft size={14} className="text-slate-500" />
              <span>Back</span>
            </button>

            {employee.isActive ? (
              <button
                type="button"
                onClick={() => {
                  setOffboardForm({
                    exitDate: new Date().toISOString().slice(0, 10),
                    reason: '',
                    separationType: isProbation ? 'Ineligible' : 'Resigned',
                  });
                  setOffboardOpen(true);
                }}
                className="border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <Power size={14} />
                <span>Deactivate</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setReactivateForm({
                    reactivationDate: new Date().toISOString().slice(0, 10),
                    reason: '',
                  });
                  setReactivateOpen(true);
                }}
                className="border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-600 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <CheckCircle2 size={14} />
                <span>Reactivate</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate(`/edit-employee/${employee._id}`)}
              className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition active:scale-[0.98]"
            >
              <Edit size={14} />
              <span>Edit Employee</span>
            </button>
          </>
        }
      />

      {/* 3-Month Probation Milestone Decision Prompt Banner */}
      {isProbation && employee?.isActive !== false && employee?.probationStatus !== 'Terminated' && daysInProbation >= 90 && (
        <div className="mb-4 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border-2 border-amber-400 dark:border-amber-600 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white uppercase tracking-wider">
                Probation Milestone: 3 Months Completed
              </span>
              <span className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
                {daysInProbation} Days in Probation
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
              this <span className="text-amber-600 dark:text-amber-400 font-bold">{employee.name}</span> candidate completed 3 months of the probation period do you want to convert him/her into the official employee or not
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={probationDeciding}
              onClick={() => handleProbationDecision('official')}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              <span>{probationDeciding ? 'Saving…' : 'Convert to Official Employee'}</span>
            </button>
            <button
              type="button"
              disabled={probationDeciding}
              onClick={() => handleProbationDecision('extend')}
              className="px-3.5 py-2.5 rounded-xl border border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-semibold transition cursor-pointer"
            >
              Extend Probation
            </button>
            <button
              type="button"
              disabled={probationDeciding}
              onClick={() => handleProbationDecision('terminate')}
              className="px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
            >
              Reject / Ineligible
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Responsive Layout: Left Profile Column (4 cols) + Right Workspace (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-4.5 items-start">
        {/* ================= LEFT COLUMN: Profile + Key Info Cards ================= */}
        <div className="lg:col-span-4 space-y-4">
          {/* Card 1: Identity & Key Info */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
            {/* Theme-bound Cover Banner */}
            <div
              className="h-20 relative"
              style={{
                background:
                  'linear-gradient(135deg, var(--erp-primary, #2563eb) 0%, color-mix(in srgb, var(--erp-primary, #2563eb) 75%, black) 100%)',
              }}
            />

            {/* Profile Avatar & Info */}
            <div className="px-4 sm:px-5 pt-0 pb-4 text-center relative -mt-10">
              <div className="relative inline-flex group">
                <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 ring-4 ring-white dark:ring-slate-900 text-white font-bold text-xl flex items-center justify-center shadow-sm overflow-hidden">
                  {employee?.profileImage ? (
                    <img
                      key={employee.profileImage}
                      src={
                        /^(https?:|data:|blob:|\/)/.test(employee.profileImage)
                          ? employee.profileImage
                          : `/uploads/avatars/${employee.profileImage}`
                      }
                      alt={employee.name || ''}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        if (!e.currentTarget.dataset.retried) {
                          e.currentTarget.dataset.retried = 'true';
                          e.currentTarget.src = `/api/users/${employee._id}/avatar`;
                          return;
                        }
                        e.currentTarget.style.display = 'none';
                        const fallback = e.currentTarget.parentElement?.querySelector('.avatar-fallback');
                        if (fallback) {
                          fallback.classList.remove('hidden');
                          fallback.style.display = 'flex';
                        }
                      }}
                    />
                  ) : null}
                  <span className={`avatar-fallback w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-rose-500 text-white font-bold text-xl ${employee?.profileImage ? 'hidden' : 'flex'}`}>
                    {initials}
                  </span>
                </div>

                {/* Quick Avatar Change Overlay Button */}
                <button
                  type="button"
                  title="Change profile photo"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-opacity rounded-full cursor-pointer text-[10px] font-semibold"
                >
                  <Camera size={18} className="mb-0.5" />
                  <span>{uploadingAvatar ? '...' : 'Edit'}</span>
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleAvatarUpload}
                />
              </div>

              <h2 className="text-lg font-bold text-slate-900 mt-3 leading-snug truncate">
                {employee.name}
              </h2>
              <div className="text-xs text-slate-500 capitalize mt-0.5 font-medium">
                {employee.designation || employee.role || 'Super Admin'}
              </div>

              {/* Status Pill Badge */}
              <div className="mt-2.5">
                {(() => {
                  const badge = getStatusBadge(employee);
                  return (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${badge.bg}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                      <span>{badge.label}</span>
                    </span>
                  );
                })()}
                {!employee.isActive && (
                  <p className="text-xs text-rose-500 font-medium mt-1">
                    {employee.separationType || 'Separated'}
                    {employee.exitDate ? ` · Exited ${formatDate(employee.exitDate)}` : ''}
                    {employee.exitReason ? ` (${employee.exitReason})` : ''}
                  </p>
                )}

                {isProbation && (
                  <div className="mt-3.5 p-3 rounded-xl bg-amber-500/10 border border-amber-300/80 dark:border-amber-700/60 text-left">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
                      <span>Probation Progress</span>
                      <span>{daysInProbation} / 90 Days</span>
                    </div>
                    <div className="w-full bg-amber-200 dark:bg-amber-950 rounded-full h-1.5 mt-2 overflow-hidden">
                      <div
                        className="bg-amber-500 h-1.5 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.round((daysInProbation / 90) * 100))}%` }}
                      />
                    </div>
                    <span className="block text-[11px] text-amber-700 dark:text-amber-400 mt-1.5">
                      {daysInProbation >= 90
                        ? '3 months completed! Ready for official employee conversion.'
                        : `${Math.max(0, 90 - daysInProbation)} days remaining in 3-month probation.`}
                    </span>
                  </div>
                )}
              </div>

              {/* Key Attributes List */}
              <div className="mt-5 pt-1 border-t border-slate-100 text-xs text-slate-700 divide-y divide-slate-100 text-left">
                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <IdCard size={15} className="text-slate-400 shrink-0" />
                    Employee ID
                  </span>
                  <span className="font-semibold text-slate-900">{employee.employeeId || 'Vah0001'}</span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Building size={15} className="text-slate-400 shrink-0" />
                    Department
                  </span>
                  <span className="font-semibold text-slate-900">{employee.department || 'Unassigned'}</span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Briefcase size={15} className="text-slate-400 shrink-0" />
                    Employment Type
                  </span>
                  <span className="font-semibold text-slate-900">{employee.employmentType || 'Full Time'}</span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Clock size={15} className="text-slate-400 shrink-0" />
                    Shift Schedule
                  </span>
                  <span className="font-semibold text-slate-900 text-right">
                    {employeeShift ? (
                      <span className="inline-flex items-center gap-1.5 capitalize">
                        <span>{employeeShift.shiftName}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            employeeShift.isNightShift || (employeeShift.startTime && employeeShift.endTime && employeeShift.endTime <= employeeShift.startTime)
                              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
                              : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                          }`}
                        >
                          {employeeShift.isNightShift || (employeeShift.startTime && employeeShift.endTime && employeeShift.endTime <= employeeShift.startTime) ? 'Night' : 'Day'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">Not Assigned</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Calendar size={15} className="text-slate-400 shrink-0" />
                    Joining Date
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatDate(employee.joiningDate || employee.createdAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Store size={15} className="text-slate-400 shrink-0" />
                    Company
                  </span>
                  <span className="font-semibold text-slate-900">{employee.company || 'TeamHub ERP'}</span>
                </div>
              </div>

              {/* Action Buttons: Call & Send Email */}
              <div className="grid grid-cols-2 gap-2.5 mt-4 pt-2">
                <button
                  type="button"
                  onClick={() => employee.phone && (window.location.href = `tel:${employee.phone}`)}
                  className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-slate-200/90 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  <Phone size={14} className="text-slate-500" />
                  <span>Call</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (employee.email) {
                      navigate(`/mail/compose?to=${encodeURIComponent(employee.email)}`);
                    }
                  }}
                  className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                >
                  <Mail size={14} />
                  <span>Send Email</span>
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Basic Information */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <User size={15} className="text-blue-600" />
              <span>Basic Information</span>
            </div>

            <div className="text-xs text-slate-700 space-y-1 divide-y divide-slate-100">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Phone</span>
                <span className="font-semibold text-slate-900">{employee.phone || '—'}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Email</span>
                <span className="font-semibold text-slate-900 truncate max-w-[190px]">
                  {employee.email || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Gender</span>
                <span className="font-semibold text-slate-900">{employee.gender || '—'}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Birthday</span>
                <span className="font-semibold text-slate-900">{formatDate(employee.dob)}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Blood Group</span>
                <span className="font-semibold text-slate-900">{employee.bloodGroup || '—'}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Address</span>
                <span className="font-semibold text-slate-900 truncate max-w-[190px]">
                  {employee.currentAddress || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Emergency Contact */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Phone size={15} className="text-blue-600" />
              <span>Emergency Contact</span>
            </div>

            <div className="text-xs text-slate-700 space-y-1 divide-y divide-slate-100">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Name</span>
                <span className="font-semibold text-slate-900">{employee.emergencyName || '—'}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500">Phone</span>
                <span className="font-semibold text-slate-900">{employee.emergencyPhone || '—'}</span>
              </div>
            </div>
          </div>

          {/* Card 4: Employment Status & Action */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ShieldAlert size={15} className={employee.isActive ? 'text-emerald-600' : 'text-rose-600'} />
                <span>Account Status</span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  employee.isActive
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                    : 'bg-rose-50 text-rose-700 border border-rose-200/60'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${employee.isActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                {employee.isActive ? 'Active' : (employee.separationType || 'Deactivated')}
              </span>
            </div>

            {/* Deactivation Reason Details */}
            {(!employee.isActive || employee.exitReason || employee.separationType) && (
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/60 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-rose-800 font-bold">
                  <span className="flex items-center gap-1.5">
                    <Power size={13} className="text-rose-600" />
                    Deactivation Reason
                  </span>
                  <span className="text-[10px] font-medium text-rose-600">
                    {formatDate(employee.exitDate)}
                  </span>
                </div>
                {employee.separationType && (
                  <div className="text-slate-700">
                    <span className="text-slate-500 font-medium">Type: </span>
                    <span className="font-semibold text-rose-900">{employee.separationType}</span>
                  </div>
                )}
                <div className="text-slate-700">
                  <span className="text-slate-500 font-medium">Reason: </span>
                  <span className="italic text-slate-800">{employee.exitReason || 'No notes provided'}</span>
                </div>
              </div>
            )}

            {/* Reactivation Reason Details */}
            {employee.reactivationReason && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/60 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-emerald-800 font-bold">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-emerald-600" />
                    Reactivation Reason
                  </span>
                  <span className="text-[10px] font-medium text-emerald-600">
                    {formatDate(employee.reactivationDate)}
                  </span>
                </div>
                <div className="text-slate-700">
                  <span className="text-slate-500 font-medium">Reason: </span>
                  <span className="italic text-slate-800">{employee.reactivationReason}</span>
                </div>
              </div>
            )}

            {/* Status History (if multiple transitions exist) */}
            {employee.statusHistory && employee.statusHistory.length > 1 && (
              <details className="text-[11px] text-slate-500 pt-1">
                <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 select-none">
                  View Status History ({employee.statusHistory.length} events)
                </summary>
                <div className="mt-2 space-y-2 border-l-2 border-slate-200 pl-2.5">
                  {employee.statusHistory.slice().reverse().map((h, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className={`font-bold capitalize ${h.action === 'deactivated' ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {h.action}
                        </span>
                        <span className="text-[10px] text-slate-400">{formatDate(h.date)}</span>
                      </div>
                      {h.reason && <p className="italic text-slate-600 text-[10px]">{h.reason}</p>}
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Action Button: Deactivate or Reactivate */}
            <div className="pt-1">
              {employee.isActive ? (
                <button
                  type="button"
                  onClick={() => {
                    setOffboardForm({
                      exitDate: new Date().toISOString().slice(0, 10),
                      reason: '',
                      separationType: isProbation ? 'Ineligible' : 'Resigned',
                    });
                    setOffboardOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-semibold shadow-2xs transition cursor-pointer"
                >
                  <Power size={14} className="text-rose-600" />
                  <span>Deactivate Employee</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setReactivateForm({
                      reactivationDate: new Date().toISOString().slice(0, 10),
                      reason: '',
                    });
                    setReactivateOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  <span>Reactivate Employee</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: Tab Navigation + Content Sections ================= */}
        <div className="lg:col-span-8 space-y-5">
          {/* Top Horizontal Navigation Tab Bar - Full Width, No Horizontal Scroll */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs px-1 sm:px-2 pt-2 flex items-center justify-between w-full overflow-hidden">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  style={
                    isActive
                      ? {
                          borderColor: 'var(--erp-primary, #2563eb)',
                          color: 'var(--erp-primary, #2563eb)',
                        }
                      : undefined
                  }
                  className={`flex-1 min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 pb-2.5 px-1 sm:px-2 text-[11px] sm:text-xs font-semibold transition-all cursor-pointer border-b-2 ${
                    isActive
                      ? 'border-blue-600 text-blue-600 font-bold'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    size={14}
                    style={isActive ? { color: 'var(--erp-primary, #2563eb)' } : undefined}
                    className={isActive ? 'text-blue-600 shrink-0' : 'text-slate-400 shrink-0'}
                  />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: Overview Tab Content */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Box 1: About Employee */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Info size={15} />
                    </div>
                    <h3 className="font-bold text-xs text-slate-900">About Employee</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/edit-employee/${employee._id}`)}
                    className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-blue-600 transition cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed pt-1 font-normal">
                  {employee.bio || 'No employee biography has been added.'}
                </p>
              </div>

              {/* 3 Quick Horizontal Nav Cards: Bank, Family, Education */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div
                  onClick={() => setActiveTab('bank')}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex items-center justify-between hover:border-blue-500 transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <Banknote size={17} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 block truncate">
                        Bank Information
                      </span>
                      <span className="text-xs text-slate-400 block truncate mt-0.5">
                        {employee.bankInformation?.bankName || '—'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 group-hover:text-blue-600 transition shrink-0" />
                </div>

                <div
                  onClick={() => setActiveTab('bank')}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex items-center justify-between hover:border-blue-500 transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                      <Users size={17} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 block truncate">
                        Family Information
                      </span>
                      <span className="text-xs text-slate-400 block truncate mt-0.5">
                        {employee.familyInformation?.length
                          ? `${employee.familyInformation.length} members`
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 group-hover:text-blue-600 transition shrink-0" />
                </div>

                <div
                  onClick={() => setActiveTab('education')}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex items-center justify-between hover:border-blue-500 transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                      <GraduationCap size={17} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 block truncate">
                        Education Details
                      </span>
                      <span className="text-xs text-slate-400 block truncate mt-0.5">
                        {employee.education?.length ? employee.education[0]?.degree : '—'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 group-hover:text-blue-600 transition shrink-0" />
                </div>
              </div>

              {/* Assigned Shift Schedule Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
                <div className="flex items-center justify-between mb-3.5 flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Clock size={15} />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-900">Shift Details</h4>
                      <p className="text-[11px] text-slate-500">
                        Operational shift timings, daily duration target, and attendance grace policy
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/manage-shift')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer transition"
                  >
                    <span>Manage Shifts</span>
                    <ChevronRight size={13} />
                  </button>
                </div>

                {employeeShift ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {/* Shift Name & Classification */}
                    <div className="p-3 bg-slate-50/80 border border-slate-100 rounded-xl">
                      <span className="text-[11px] text-slate-500 font-medium block">Shift Name</span>
                      <div className="flex items-center gap-1.5 mt-1">
                        {employeeShift.isNightShift || (employeeShift.startTime && employeeShift.endTime && employeeShift.endTime <= employeeShift.startTime) ? (
                          <Moon size={14} className="text-indigo-600 shrink-0" />
                        ) : (
                          <Sun size={14} className="text-amber-500 shrink-0" />
                        )}
                        <strong className="text-xs font-bold text-slate-900 truncate capitalize">
                          {employeeShift.shiftName}
                        </strong>
                      </div>
                      <span
                        className={`inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          employeeShift.isNightShift || (employeeShift.startTime && employeeShift.endTime && employeeShift.endTime <= employeeShift.startTime)
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
                            : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                        }`}
                      >
                        {employeeShift.isNightShift || (employeeShift.startTime && employeeShift.endTime && employeeShift.endTime <= employeeShift.startTime)
                          ? 'Night Shift'
                          : 'Day Shift'}
                      </span>
                    </div>

                    {/* Working Hours */}
                    <div className="p-3 bg-slate-50/80 border border-slate-100 rounded-xl">
                      <span className="text-[11px] text-slate-500 font-medium block">Working Hours</span>
                      <strong className="text-xs font-bold text-slate-900 block mt-1">
                        {displayTime(employeeShift.startTime)} – {displayTime(employeeShift.endTime)}
                      </strong>
                      <span className="text-[10px] text-slate-500 font-medium block mt-1.5">
                        Scheduled operational window
                      </span>
                    </div>

                    {/* Daily Target Duration */}
                    <div className="p-3 bg-slate-50/80 border border-slate-100 rounded-xl">
                      <span className="text-[11px] text-slate-500 font-medium block">Daily Target</span>
                      <strong className="text-xs font-bold text-slate-900 block mt-1">
                        {calculateShiftDuration(employeeShift)} Hours
                      </strong>
                      <span className="text-[10px] text-slate-500 font-medium block mt-1.5">
                        Required shift duration
                      </span>
                    </div>

                    {/* Grace Period */}
                    <div className="p-3 bg-slate-50/80 border border-slate-100 rounded-xl">
                      <span className="text-[11px] text-slate-500 font-medium block">Grace Period</span>
                      <strong className="text-xs font-bold text-slate-900 block mt-1">
                        {employeeShift.gracePeriod !== undefined && employeeShift.gracePeriod !== null
                          ? employeeShift.gracePeriod
                          : 15}{' '}
                        Minutes
                      </strong>
                      <span className="text-[10px] text-emerald-600 font-medium block mt-1.5">
                        Punch-in late allowance
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Clock size={16} />
                      </div>
                      <div>
                        <strong className="font-semibold text-slate-800 block">No specific shift assigned</strong>
                        <span className="text-slate-500 text-[11px]">
                          Employee is currently on standard flexible working hours.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/manage-shift')}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 transition cursor-pointer shrink-0"
                    >
                      Assign Shift
                    </button>
                  </div>
                )}
              </div>

              {/* Row: Attendance & Leave (Left) + Experience (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {/* Attendance & Leave Card */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2.5 mb-3.5">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <CalendarCheck size={15} />
                      </div>
                      <h4 className="font-bold text-xs text-slate-900">Attendance &amp; Leave</h4>
                    </div>

                    {/* 2x2 Clean Metric Grid with Full Uncut Labels */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3">
                        <div className="flex items-center justify-between text-blue-600 mb-1">
                          <Users size={16} />
                          <strong className="text-base font-bold text-slate-900">
                            {formatNumber(stats.attendance)}
                          </strong>
                        </div>
                        <span className="text-xs text-slate-600 font-medium block">Attendance Days</span>
                      </div>

                      <div className="bg-sky-50/60 border border-sky-100 rounded-xl p-3">
                        <div className="flex items-center justify-between text-sky-600 mb-1">
                          <Clock size={16} />
                          <strong className="text-base font-bold text-slate-900">
                            {stats.hours.toFixed(1)} h
                          </strong>
                        </div>
                        <span className="text-xs text-slate-600 font-medium block">Total Hours</span>
                      </div>

                      <div className="bg-emerald-50/60 border border-emerald-100 rounded-xl p-3">
                        <div className="flex items-center justify-between text-emerald-600 mb-1">
                          <CheckCircle2 size={16} />
                          <strong className="text-base font-bold text-slate-900">
                            {formatNumber(stats.approvedLeaves)}
                          </strong>
                        </div>
                        <span className="text-xs text-slate-600 font-medium block">Approved Leaves</span>
                      </div>

                      <div className="bg-amber-50/60 border border-amber-100 rounded-xl p-3">
                        <div className="flex items-center justify-between text-amber-600 mb-1">
                          <Hourglass size={16} />
                          <strong className="text-base font-bold text-slate-900">
                            {formatNumber(stats.pendingLeaves)}
                          </strong>
                        </div>
                        <span className="text-xs text-slate-600 font-medium block">Pending Leaves</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Experience Card */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2.5 mb-3.5">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <Briefcase size={15} />
                      </div>
                      <h4 className="font-bold text-xs text-slate-900">Experience</h4>
                    </div>

                    <div className="pl-4 pt-1 border-l-2 border-blue-600 relative space-y-3">
                      <div className="relative">
                        <span className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-white" />
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <strong className="text-xs font-bold text-slate-900 block capitalize">
                              {employee.designation || employee.role || 'Super Admin'}
                            </strong>
                            <span className="text-xs text-slate-500 block mt-0.5">
                              {employee.company || 'TeamHub ERP'} · {employee.employmentType || 'Full Time'}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-slate-400 shrink-0">
                            {formatDate(employee.joiningDate || employee.createdAt, {
                              month: 'short',
                              year: 'numeric',
                            })}{' '}
                            – Present
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row: Recent Attendance (Left) + Latest Payroll (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {/* Recent Attendance Card */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between min-h-[190px]">
                  <div>
                    <div className="flex items-center justify-between mb-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                          <Calendar size={15} />
                        </div>
                        <h4 className="font-bold text-xs text-slate-900">Recent Attendance</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/attendance')}
                        className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        View All
                      </button>
                    </div>

                    {attendance.length ? (
                      <div className="divide-y divide-slate-100 text-xs">
                        {attendance.slice(0, 2).map((record) => (
                          <div key={record._id} className="py-2.5 flex items-center justify-between gap-2">
                            <div>
                              <strong className="text-slate-900 block text-xs font-semibold">
                                {formatDate(record.date)}
                              </strong>
                              <span className="text-xs text-slate-500 block mt-0.5">
                                {formatTime(record.loginTime)} – {formatTime(record.logoutTime)} ·{' '}
                                {Number(record.totalHours || 0).toFixed(2)} hrs
                              </span>
                            </div>
                            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/60 text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0">
                              {record.status || 'Present'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-6 text-xs text-slate-400">No attendance records found</div>
                    )}
                  </div>
                </div>

                {/* Latest Payroll Card */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between min-h-[190px]">
                  <div>
                    <div className="flex items-center gap-2.5 mb-3.5">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <CreditCard size={15} />
                      </div>
                      <h4 className="font-bold text-xs text-slate-900">Latest Payroll</h4>
                    </div>

                    {latestPayroll ? (
                      <div className="grid grid-cols-2 gap-3 text-center text-xs pt-1">
                        <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl">
                          <span className="text-xs text-slate-500 block">Month</span>
                          <strong className="text-sm font-bold text-slate-900 block mt-1">
                            {latestPayroll.month}
                          </strong>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl">
                          <span className="text-xs text-slate-500 block">Net Pay</span>
                          <strong className="text-sm font-bold text-slate-900 block mt-1">
                            {formatCurrency(latestPayroll.netSalary)}
                          </strong>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center py-5 px-2">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center mb-2">
                          <FileText size={18} className="text-blue-600" />
                        </div>
                        <h5 className="font-bold text-xs text-slate-900">No payroll records</h5>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          Payroll history will appear once processed.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Row: Employee Documents Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <FileText size={15} />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-900">Employee Documents</h4>
                      <p className="text-xs text-slate-500">
                        Employment contract, certificates, and ID proofs
                      </p>
                    </div>
                  </div>

                  <div>
                    <input
                      type="file"
                      ref={docInputRef}
                      hidden
                      accept=".pdf,.png,.jpg,.jpeg,.txt"
                      onChange={(event) => uploadDoc(event.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
                    >
                      <Upload size={14} />
                      <span>Upload Document</span>
                    </button>
                  </div>
                </div>

                {employee.documents && employee.documents.length ? (
                  <div className="divide-y divide-slate-100 text-xs">
                    {employee.documents.map((doc, idx) => (
                      <div
                        key={doc._id || idx}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText size={16} className="text-blue-600 shrink-0" />
                          <div className="min-w-0">
                            <strong className="text-xs text-slate-900 block truncate">
                              {doc.name}
                            </strong>
                            <span className="text-xs text-slate-500 block mt-0.5">
                              {doc.size ? `${(Number(doc.size) / 1024).toFixed(1)} KB` : 'Unknown size'} ·{' '}
                              {formatDate(doc.date)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => downloadDoc(doc)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition cursor-pointer"
                            title="Download"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteDoc(doc)}
                            className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-center py-6 px-2 rounded-xl bg-slate-50/50 border border-dashed border-slate-200">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mb-2">
                      <FileText size={18} className="text-slate-400" />
                    </div>
                    <h5 className="font-bold text-xs text-slate-900">No documents uploaded</h5>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      Employment documents will appear here once uploaded.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Personal Tab Content */}
          {activeTab === 'personal' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Personal Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div><span className="text-slate-500 block">Full Name</span><strong className="text-slate-900 text-sm">{employee.name}</strong></div>
                <div><span className="text-slate-500 block">Email</span><strong className="text-slate-900 text-sm">{employee.email}</strong></div>
                <div><span className="text-slate-500 block">Phone</span><strong className="text-slate-900 text-sm">{employee.phone || '—'}</strong></div>
                <div><span className="text-slate-500 block">Gender</span><strong className="text-slate-900 text-sm">{employee.gender || '—'}</strong></div>
                <div><span className="text-slate-500 block">Date of Birth</span><strong className="text-slate-900 text-sm">{formatDate(employee.dob)}</strong></div>
                <div><span className="text-slate-500 block">Blood Group</span><strong className="text-slate-900 text-sm">{employee.bloodGroup || '—'}</strong></div>
                <div className="sm:col-span-2"><span className="text-slate-500 block">Current Address</span><strong className="text-slate-900">{employee.currentAddress || '—'}</strong></div>
                <div className="sm:col-span-2"><span className="text-slate-500 block">Permanent Address</span><strong className="text-slate-900">{employee.permanentAddress || '—'}</strong></div>
              </div>
            </div>
          )}

          {/* Tab 3: Bank & Family Content */}
          {activeTab === 'bank' && (
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Bank Information</h3>
                {employee.bankInformation && (employee.bankInformation.bankName || employee.bankInformation.accountNumber) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div><span className="text-slate-500 block">Bank Name</span><strong className="text-slate-900 text-sm">{employee.bankInformation.bankName}</strong></div>
                    <div><span className="text-slate-500 block">Account Holder</span><strong className="text-slate-900 text-sm">{employee.bankInformation.accountName}</strong></div>
                    <div><span className="text-slate-500 block">Account Number</span><strong className="text-slate-900 text-sm">{employee.bankInformation.accountNumber}</strong></div>
                    <div><span className="text-slate-500 block">IFSC Code</span><strong className="text-slate-900 text-sm">{employee.bankInformation.ifscCode}</strong></div>
                    <div><span className="text-slate-500 block">Branch</span><strong className="text-slate-900 text-sm">{employee.bankInformation.branchName}</strong></div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No bank information recorded.</p>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Family Information</h3>
                {employee.familyInformation?.length ? (
                  <div className="overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-2.5">Name</th>
                          <th className="py-2.5">Relationship</th>
                          <th className="py-2.5">Phone</th>
                          <th className="py-2.5">DOB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {employee.familyInformation.map((item, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 font-semibold text-slate-900">{item.name}</td>
                            <td className="py-2.5 text-slate-600">{item.relationship}</td>
                            <td className="py-2.5 text-slate-600">{item.phone || '—'}</td>
                            <td className="py-2.5 text-slate-600">{item.dob ? formatDate(item.dob) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No family information recorded.</p>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Education Tab Content */}
          {activeTab === 'education' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Education Details</h3>
              {employee.education?.length ? (
                <div className="space-y-3">
                  {employee.education.map((item, idx) => (
                    <div key={idx} className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 flex items-start justify-between">
                      <div>
                        <strong className="text-xs text-slate-900 block font-bold">{item.degree} {item.fieldOfStudy ? `in ${item.fieldOfStudy}` : ''}</strong>
                        <span className="text-xs text-slate-500 block mt-0.5">{item.institution}</span>
                        <span className="text-xs text-slate-400 block mt-1">
                          {item.startDate ? formatDate(item.startDate) : '—'} – {item.endDate ? formatDate(item.endDate) : 'Present'}
                        </span>
                      </div>
                      {item.grade && (
                        <div className="text-right">
                          <span className="text-xs text-slate-400 block">Grade/GPA</span>
                          <strong className="text-xs text-slate-900 font-bold">{item.grade}</strong>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">No education details recorded.</p>
              )}
            </div>
          )}

          {/* Tab 5: Experience Tab Content */}
          {activeTab === 'experience' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Past Work Experience</h3>
              {employee.experience?.length ? (
                <div className="space-y-3">
                  {employee.experience.map((item, idx) => (
                    <div key={idx} className="p-4 rounded-xl border border-slate-100 bg-slate-50/50">
                      <strong className="text-xs text-slate-900 block font-bold">{item.designation}</strong>
                      <span className="text-xs text-slate-500 block mt-0.5">{item.company}</span>
                      <span className="text-xs text-slate-400 block mt-1">
                        {item.startDate ? formatDate(item.startDate) : '—'} – {item.endDate ? formatDate(item.endDate) : 'Present'}
                      </span>
                      {item.description && <p className="text-xs text-slate-600 mt-2 leading-relaxed">{item.description}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">No past experience details recorded.</p>
              )}
            </div>
          )}

          {/* Tab 6: Documents Tab Content */}
          {activeTab === 'documents' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-slate-900">All Uploaded Documents</h3>
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-xs cursor-pointer transition"
                >
                  <Upload size={14} /> <span>Upload Document</span>
                </button>
              </div>

              {employee.documents?.length ? (
                <div className="divide-y divide-slate-100 text-xs">
                  {employee.documents.map((doc, idx) => (
                    <div key={doc._id || idx} className="py-3 flex items-center justify-between">
                      <div>
                        <strong className="text-xs text-slate-900 block font-semibold">{doc.name}</strong>
                        <span className="text-xs text-slate-500">
                          {doc.size ? `${(Number(doc.size) / 1024).toFixed(1)} KB` : 'Unknown size'} · {formatDate(doc.date)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => downloadDoc(doc)} className="text-blue-600 hover:text-blue-800 p-1 cursor-pointer">
                          <Download size={15} />
                        </button>
                        <button type="button" onClick={() => deleteDoc(doc)} className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">No documents uploaded.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Deactivate Employee / Trainee Modal */}
      <Modal
        open={offboardOpen}
        title={isProbation ? 'Deactivate Trainee' : 'Deactivate Employee'}
        subtitle={`Mark ${employee?.name} as inactive/separated from the organization.`}
        onClose={() => !offboarding && setOffboardOpen(false)}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={offboarding}
              onClick={() => setOffboardOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={offboarding}
              onClick={offboard}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              {offboarding ? 'Processing…' : 'Confirm Deactivation'}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {isProbation ? 'Trainee / Candidate Stage' : 'Separation Type / Deactivation Type'}
            </label>
            <select
              value={offboardForm.separationType}
              onChange={(e) => setOffboardForm({ ...offboardForm, separationType: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200/90 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            >
              {(isProbation
                ? ['Ineligible', 'Left', 'Discontinued']
                : [
                    'Resigned',
                    'Terminated',
                    'Absconded',
                    'Retired',
                    'Contract Ended',
                    'Personal Reasons',
                    'Performance Issue',
                    'Other',
                  ]
              ).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Deactivation Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={offboardForm.exitDate}
              onChange={(e) => setOffboardForm({ ...offboardForm, exitDate: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200/90 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reason / Remarks <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              value={offboardForm.reason}
              onChange={(e) => setOffboardForm({ ...offboardForm, reason: e.target.value })}
              placeholder="Provide official deactivation reason (e.g. Resigned with notice, probation exit, contract completed)..."
              className="w-full px-3.5 py-2.5 border border-slate-200/90 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 resize-none"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200/80 text-xs text-rose-700 leading-relaxed flex items-start gap-2.5">
            <ShieldAlert size={16} className="text-rose-500 shrink-0 mt-0.5" />
            <span>
              This will mark the employee as <strong>Inactive</strong> and revoke their system access. You can reactivate them at any time.
            </span>
          </div>
        </div>
      </Modal>

      {/* Reactivate Employee Modal */}
      <Modal
        open={reactivateOpen}
        title="Reactivate Employee"
        subtitle={`Restore ${employee?.name} as an active team member.`}
        onClose={() => !reactivating && setReactivateOpen(false)}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={reactivating}
              onClick={() => setReactivateOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={reactivating}
              onClick={reactivate}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              {reactivating ? 'Reactivating…' : 'Confirm Reactivation'}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reactivation Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={reactivateForm.reactivationDate}
              onChange={(e) => setReactivateForm({ ...reactivateForm, reactivationDate: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200/90 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reason for Reactivation <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              value={reactivateForm.reason}
              onChange={(e) => setReactivateForm({ ...reactivateForm, reason: e.target.value })}
              placeholder="Enter the reason why this employee is being reactivated (e.g. Rehired, contract renewed, returned from sabbatical)…"
              className="w-full px-3.5 py-2.5 border border-slate-200/90 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs text-emerald-800 leading-relaxed flex items-start gap-2.5">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            <span>
              This will restore the employee as <strong>Active</strong>, restoring their system login and access across modules.
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default EmployeeDetails;
