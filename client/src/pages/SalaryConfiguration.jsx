import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Layers,
  Lock,
  Mail,
  MapPin,
  Printer,
  ReceiptText,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
  WalletCards,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { downloadExcel } from '../lib/export';
import { feedback } from '../lib/feedback';
import SalarySlipModal from '../components/SalarySlipModal';
import {
  DEFAULT_LETTERHEAD,
  DEFAULT_MONTHLY_CTC,
  DEFAULT_SALARY_DAYS,
  MONTH_NAMES,
  calcFromCtc,
  calculateSalarySlip,
  round2,
} from '../utils/payrollUtils';
import {
  Avatar,
  EmptyState,
  ErrorState,
  formatCurrency,
  formatDate,
  LoadingState,
  MetricCard,
  PageHeader,
  StatusBadge,
  TableShell,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const CORE_EARNINGS = [
  ['baseSalary', 'Basic Payment', '50%'],
  ['da', 'Dearness Allowance (DA)', '10%'],
  ['hra', 'House Rent Allowance (HRA)', '20%'],
  ['conveyance', 'Conveyance Allowance', '10%'],
  ['medical', 'Medical Allowance', '5%'],
  ['special', 'Night / Special Allowance', '5%'],
];

const CORE_DEDUCTIONS = [
  ['pfDeduction', 'Contribution to PF'],
  ['ptDeduction', 'Profession Tax (PT)'],
  ['taxDeduction', 'TDS / Income Tax'],
];

const emptyStructure = {
  monthlyCtc: DEFAULT_MONTHLY_CTC,
  ctcType: 'monthly',
  ctcSource: 'default_25000',
  hasExplicitSalary: false,
  autoSplitApplied: true,
  baseSalary: 0,
  da: 0,
  hra: 0,
  conveyance: 0,
  medical: 0,
  special: 0,
  pfDeduction: 0,
  ptDeduction: 0,
  taxDeduction: 0,
  advance: 0,
  salaryDays: DEFAULT_SALARY_DAYS,
  officeLocation: 'Ahmedabad',
  pan: '',
  designation: 'Executive',
  empNameOverride: '',
  empEmail: '',
};

const currentMonthIso = () => new Date().toISOString().slice(0, 7);

const SpecTag = ({ children, tone = 'blue' }) => {
  const styles = {
    blue: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    emerald: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    amber: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    purple: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
    slate: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold tracking-wide whitespace-nowrap ${
        styles[tone] || styles.blue
      }`}
    >
      <Sparkles size={9} />
      {children}
    </span>
  );
};

const formatCtcSourceBadge = (ctcSource) => {
  if (ctcSource === 'default_25000') return { label: 'Added · Default ₹25,000 Fallback', tone: 'amber' };
  if (ctcSource === 'slip') return { label: 'Added · Adopted from Latest Slip', tone: 'purple' };
  if (ctcSource === 'structure') return { label: 'Saved Structure', tone: 'emerald' };
  return { label: `CTC Source: ${ctcSource || 'Explicit'}`, tone: 'blue' };
};

const PasswordField = ({ className = '', ...props }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
      >
        {visible ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
};

const SalaryConfiguration = () => {
  const [activeTab, setActiveTab] = useState('structure'); // 'structure' | 'batch' | 'letterhead' | 'access'
  const [employees, setEmployees] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [structure, setStructure] = useState(emptyStructure);
  const [slipModalOpen, setSlipModalOpen] = useState(false);
  const [slipInitialTab, setSlipInitialTab] = useState('slip');
  const [slipMonth, setSlipMonth] = useState(new Date().getMonth());
  const [slipYear, setSlipYear] = useState(new Date().getFullYear());
  const [attendance, setAttendance] = useState({
    salaryDays: DEFAULT_SALARY_DAYS,
    presentDays: DEFAULT_SALARY_DAYS,
    leavesTaken: 0,
    allowedLeaves: 0,
    lopDays: 0,
  });
  const [state, setState] = useState({ loading: true, error: '', saving: false });

  // Salary structure access lock gate
  const [accessStatus, setAccessStatus] = useState({ configured: false, adminId: '' });
  const [unlocked, setUnlocked] = useState(false);
  const [gateAdminId, setGateAdminId] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gateError, setGateError] = useState('');
  const [verifyingGate, setVerifyingGate] = useState(false);

  // Access credentials form (Tab 4)
  const [credForm, setCredForm] = useState({
    currentPassword: '',
    adminId: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingCreds, setSavingCreds] = useState(false);

  // Batch generation state
  const [batchMonth, setBatchMonth] = useState(currentMonthIso());
  const [batchSelectedIds, setBatchSelectedIds] = useState(new Set());
  const [batchUseApprovedLeaves, setBatchUseApprovedLeaves] = useState(false);
  const [batchOverwriteExisting, setBatchOverwriteExisting] = useState(false);
  const [batchProgress, setBatchProgress] = useState(null);

  // Company letterhead state
  const [letterhead, setLetterhead] = useState(DEFAULT_LETTERHEAD);
  const [savingLetterhead, setSavingLetterhead] = useState(false);

  // Generated salary slip history state (Tab: history)
  const [slipHistory, setSlipHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyMonth, setHistoryMonth] = useState('');
  const [historyEmpId, setHistoryEmpId] = useState('');
  const [historyExpandedId, setHistoryExpandedId] = useState(null);
  const [historyEmailingId, setHistoryEmailingId] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);

  const loadSlipHistory = async ({ showLoader = false } = {}) => {
    if (showLoader) setHistoryLoading(true);
    try {
      const { data } = await api.get('/api/payroll');
      setSlipHistory(asArray(data));
    } catch {
      // Keep page functional even if user has salary access without payroll list read
    } finally {
      if (showLoader) setHistoryLoading(false);
    }
  };

  const load = async () => {
    setState({ loading: true, error: '', saving: false });
    try {
      const [{ data }, letterheadRes, accessRes, historyRes] = await Promise.all([
        api.get('/api/salary/roster'),
        api.get('/api/payroll/letterhead').catch(() => ({ data: DEFAULT_LETTERHEAD })),
        api.get('/api/salary/access/status').catch(() => ({ data: { configured: false, adminId: '' } })),
        api.get('/api/payroll').catch(() => ({ data: [] })),
      ]);
      const list = asArray(data).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setEmployees(list);
      setBatchSelectedIds(new Set(list.map((u) => u._id)));
      setSlipHistory(asArray(historyRes?.data));
      if (letterheadRes?.data) setLetterhead({ ...DEFAULT_LETTERHEAD, ...letterheadRes.data });
      if (accessRes?.data) {
        setAccessStatus(accessRes.data);
        setCredForm((prev) => ({ ...prev, adminId: accessRes.data.adminId || prev.adminId }));
      }
      setState({ loading: false, error: '', saving: false });
    } catch (error) {
      setState({ loading: false, error: getApiError(error, 'Unable to load employees'), saving: false });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    setGateError('');
    if (!accessStatus.configured) {
      if (!gateAdminId.trim() || gateAdminId.trim().length < 3) {
        setGateError('Admin ID must be at least 3 characters.');
        return;
      }
      if (!gatePassword || gatePassword.length < 6) {
        setGateError('Password must be at least 6 characters.');
        return;
      }
      setVerifyingGate(true);
      try {
        const { data } = await api.put('/api/salary/access/credentials', {
          adminId: gateAdminId.trim(),
          newPassword: gatePassword,
        });
        setAccessStatus({ configured: true, adminId: data.adminId });
        setCredForm((prev) => ({ ...prev, adminId: data.adminId }));
        setUnlocked(true);
        setGatePassword('');
        feedback.success('Salary Structure ID & Password created and unlocked.');
      } catch (error) {
        setGateError(getApiError(error, 'Unable to set Salary Structure credentials.'));
      } finally {
        setVerifyingGate(false);
      }
      return;
    }

    if (!gateAdminId.trim() || !gatePassword) {
      setGateError('Enter both Admin ID and Password.');
      return;
    }
    setVerifyingGate(true);
    try {
      await api.post('/api/salary/access/verify', {
        adminId: gateAdminId.trim(),
        password: gatePassword,
      });
      setUnlocked(true);
      setGatePassword('');
      feedback.success('Salary Structure unlocked.');
    } catch (error) {
      setGateError(getApiError(error, 'Invalid Admin ID or Password.'));
    } finally {
      setVerifyingGate(false);
    }
  };

  const handleSaveCredentials = async (e) => {
    e.preventDefault();
    if (credForm.newPassword !== credForm.confirmPassword) {
      feedback.error('New password and confirm password do not match.');
      return;
    }
    setSavingCreds(true);
    try {
      const { data } = await api.put('/api/salary/access/credentials', {
        currentPassword: credForm.currentPassword,
        adminId: credForm.adminId.trim(),
        newPassword: credForm.newPassword,
      });
      setAccessStatus({ configured: true, adminId: data.adminId });
      setGateAdminId(data.adminId);
      setCredForm((prev) => ({
        ...prev,
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      }));
      feedback.success('Salary Structure Admin ID & Password saved.');
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to update access credentials'));
    } finally {
      setSavingCreds(false);
    }
  };

  const choose = async (employee) => {
    setSelected(employee);
    try {
      const { data } = await api.get(`/api/salary/${employee._id}`);
      const sDays = Number(data?.salaryDays ?? employee.salaryDays ?? DEFAULT_SALARY_DAYS) || DEFAULT_SALARY_DAYS;
      const rawCtc = data?.monthlyCtc;
      const resolvedCtc = rawCtc !== undefined && rawCtc !== null && rawCtc !== '' && Number.isFinite(Number(rawCtc))
        ? Math.max(0, Number(rawCtc))
        : DEFAULT_MONTHLY_CTC;
      setStructure({
        ...emptyStructure,
        ...(data || {}),
        monthlyCtc: resolvedCtc,
        ctcType: data?.ctcType === 'annual' ? 'annual' : 'monthly',
        salaryDays: sDays,
        officeLocation: data?.officeLocation || employee.officeLocation || 'Ahmedabad',
        pan: (data?.pan || employee.pan || '').toUpperCase(),
        designation: data?.designation || employee.designation || 'Executive',
        empNameOverride: data?.empNameOverride || employee.name || '',
        empEmail: data?.empEmail || employee.email || '',
      });
      setAttendance({
        salaryDays: sDays,
        presentDays: sDays,
        leavesTaken: 0,
        allowedLeaves: 0,
        lopDays: 0,
      });
    } catch {
      const fallback = employee.resolvedSalary || {};
      const fallbackCtc = fallback.monthlyCtc !== undefined && fallback.monthlyCtc !== null && fallback.monthlyCtc !== '' && Number.isFinite(Number(fallback.monthlyCtc))
        ? Math.max(0, Number(fallback.monthlyCtc))
        : DEFAULT_MONTHLY_CTC;
      const split = calcFromCtc(fallbackCtc, fallback.ctcType || 'monthly');
      const sDays = Number(employee.salaryDays ?? DEFAULT_SALARY_DAYS) || DEFAULT_SALARY_DAYS;
      setStructure({
        ...emptyStructure,
        monthlyCtc: fallbackCtc,
        ctcType: fallback.ctcType || 'monthly',
        ctcSource: fallback.ctcSource || 'default_25000',
        baseSalary: split.basic,
        da: split.da,
        hra: split.hra,
        conveyance: split.conveyance,
        medical: split.medical,
        special: split.special,
        salaryDays: sDays,
        officeLocation: employee.officeLocation || 'Ahmedabad',
        pan: (employee.pan || '').toUpperCase(),
        designation: employee.designation || 'Executive',
        empNameOverride: employee.name || '',
        empEmail: employee.email || '',
      });
      setAttendance({
        salaryDays: sDays,
        presentDays: sDays,
        leavesTaken: 0,
        allowedLeaves: 0,
        lopDays: 0,
      });
    }
  };

  useEffect(() => {
    if (!unlocked) return;
    if (!selected && employees.length) {
      choose(employees[0]);
    } else if (selected && employees.length && !employees.some((e) => e._id === selected._id)) {
      choose(employees[0]);
    }
  }, [employees, selected, unlocked]);

  // Live spec calculation including LOP proration & separate Salary Advance step
  const liveCalc = useMemo(() => {
    return calculateSalarySlip({
      ctc: structure.monthlyCtc,
      ctcType: structure.ctcType,
      baseComponents: {
        basic: structure.baseSalary,
        da: structure.da,
        hra: structure.hra,
        conveyance: structure.conveyance,
        medical: structure.medical,
        special: structure.special,
      },
      year: slipYear,
      monthIndex: slipMonth,
      salaryDays: attendance.salaryDays,
      presentDays: attendance.presentDays,
      leavesTaken: attendance.leavesTaken,
      allowedLeaves: attendance.allowedLeaves,
      lopDays: attendance.lopDays,
      pf: structure.pfDeduction,
      pt: structure.ptDeduction,
      tds: structure.taxDeduction,
      advance: structure.advance,
    });
  }, [structure, attendance, slipYear, slipMonth]);

  const applyCtcBreakdown = (overrideCtc = structure.monthlyCtc, overrideType = structure.ctcType, silent = false) => {
    const raw = overrideCtc === '' ? 0 : overrideCtc;
    const numericCtc = Math.max(0, Number(raw ?? 0) || 0);
    const split = calcFromCtc(numericCtc, overrideType);
    setStructure((prev) => ({
      ...prev,
      monthlyCtc: overrideCtc === '' ? '' : numericCtc,
      ctcType: split.ctcType,
      ctcSource: silent ? (prev.ctcSource === 'default_25000' ? 'custom' : prev.ctcSource) : prev.ctcSource,
      baseSalary: split.basic,
      da: split.da,
      hra: split.hra,
      conveyance: split.conveyance,
      medical: split.medical,
      special: split.special,
      autoSplitApplied: true,
    }));
    if (!silent) {
      feedback.info(
        `Applied 50/10/20/10/5/5 split on ${split.ctcType === 'annual' ? 'Annual ÷ 12' : 'Monthly'} Gross ${formatCurrency(split.gross)}.`
      );
    }
  };

  const handleCtcChange = (rawValue) => {
    if (rawValue === '') {
      applyCtcBreakdown('', structure.ctcType, true);
      return;
    }
    const parsed = Number(rawValue);
    const nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    applyCtcBreakdown(nextVal, structure.ctcType, true);
  };

  const save = async () => {
    if (!selected) return;
    const confirmed = await feedback.confirm(
      `Save salary structure changes for "${selected.name}"?`,
      { title: 'Save Salary Structure', confirmLabel: 'Save', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setState((current) => ({ ...current, saving: true }));
    const cleanDesignation = (structure.designation || '').trim() || selected.designation || 'Executive';
    const cleanOfficeLocation = (structure.officeLocation || '').trim() || 'Ahmedabad';
    const cleanPan = (structure.pan || '').trim().toUpperCase();
    const numericCtc = Math.max(0, Number(structure.monthlyCtc === '' ? 0 : (structure.monthlyCtc ?? 0)) || 0);
    try {
      const { data } = await api.post('/api/salary', {
        userId: selected._id,
        monthlyCtc: numericCtc,
        ctcType: structure.ctcType,
        baseSalary: round2(structure.baseSalary),
        da: round2(structure.da),
        hra: round2(structure.hra),
        conveyance: round2(structure.conveyance),
        medical: round2(structure.medical),
        special: round2(structure.special),
        pfDeduction: round2(structure.pfDeduction),
        ptDeduction: round2(structure.ptDeduction),
        taxDeduction: round2(structure.taxDeduction),
        advance: round2(structure.advance),
        salaryDays: Number(attendance.salaryDays ?? 30),
        officeLocation: cleanOfficeLocation,
        pan: cleanPan,
        designation: cleanDesignation,
      });
      const updatedResolved = {
        ...(selected.resolvedSalary || {}),
        monthlyCtc: data.monthlyCtc,
        ctcType: data.ctcType,
        ctcSource: 'structure',
        hasExplicitSalary: true,
        grossSalary: data.grossSalary,
        netSalary: data.netSalary,
        salaryDays: data.salaryDays,
        officeLocation: data.officeLocation,
      };
      setEmployees((prev) =>
        prev.map((emp) =>
          emp._id === selected._id
            ? {
                ...emp,
                baseSalary: data.ctcType === 'annual' ? calcFromCtc(data.monthlyCtc, 'annual').gross : data.monthlyCtc,
                pan: data.pan ?? structure.pan,
                designation: data.designation || structure.designation || emp.designation,
                officeLocation: data.officeLocation ?? structure.officeLocation,
                salaryDays: data.salaryDays ?? attendance.salaryDays,
                resolvedSalary: updatedResolved,
              }
            : emp
        )
      );
      setStructure((prev) => ({ ...prev, ctcSource: 'structure', hasExplicitSalary: true }));
      feedback.success('Salary structure saved.');
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to save salary structure'));
    } finally {
      setState((current) => ({ ...current, saving: false }));
    }
  };

  const saveBatchRowCtc = async (emp, nextCtc) => {
    const numCtc = Math.max(0, Number(nextCtc ?? 0) || 0);
    const empType = emp.resolvedSalary?.ctcType === 'annual' ? 'annual' : 'monthly';
    const split = calcFromCtc(numCtc, empType);
    try {
      await api.post('/api/salary', {
        userId: emp._id,
        monthlyCtc: numCtc,
        ctcType: empType,
        baseSalary: split.basic,
        da: split.da,
        hra: split.hra,
        conveyance: split.conveyance,
        medical: split.medical,
        special: split.special,
        pfDeduction: emp.resolvedSalary?.pfDeduction || 0,
        ptDeduction: emp.resolvedSalary?.ptDeduction || 0,
        taxDeduction: emp.resolvedSalary?.taxDeduction || 0,
        advance: emp.resolvedSalary?.advance || 0,
        salaryDays: emp.salaryDays || DEFAULT_SALARY_DAYS,
        officeLocation: emp.officeLocation || '',
      });
      setEmployees((prev) =>
        prev.map((item) =>
          item._id === emp._id
            ? {
                ...item,
                baseSalary: split.gross,
                resolvedSalary: {
                  ...(item.resolvedSalary || {}),
                  monthlyCtc: numCtc,
                  ctcType: empType,
                  ctcSource: 'structure',
                  hasExplicitSalary: true,
                  grossSalary: split.gross,
                  netSalary: split.gross,
                },
              }
            : item
        )
      );
      feedback.success(`Updated ${empType === 'annual' ? 'Annual' : 'Monthly'} CTC for ${emp.name}`);
    } catch (error) {
      feedback.error(getApiError(error, `Unable to update CTC for ${emp.name}`));
    }
  };

  const handleBatchGenerate = async (sendEmail = false) => {
    const selectedIds = [...batchSelectedIds];
    if (!selectedIds.length) {
      feedback.warning('Select at least one employee.');
      return;
    }
    if (sendEmail) {
      const confirmed = await feedback.confirm(
        `Generate and email payroll statements to ${selectedIds.length} employees for ${batchMonth}?`,
        { title: 'Confirm Batch Email', confirmLabel: 'Generate & Email', tone: 'warning' }
      );
      if (!confirmed) return;
    } else {
      const confirmed = await feedback.confirm(
        `Generate payroll statements for ${selectedIds.length} employee(s) for ${batchMonth}?`,
        { title: 'Generate Payroll Batch', confirmLabel: 'Generate', cancelLabel: 'Cancel', tone: 'warning' }
      );
      if (!confirmed) return;
    }

    setBatchProgress({ current: 0, total: selectedIds.length, status: 'Processing payroll batch…' });
    try {
      const { data } = await api.post('/api/payroll/generate', {
        month: batchMonth,
        userIds: selectedIds,
        sendEmail,
        applyApprovedLeaves: batchUseApprovedLeaves,
        overwriteExisting: batchOverwriteExisting,
      });
      setBatchProgress({
        current: selectedIds.length,
        total: selectedIds.length,
        status: `Completed: ${data.created ?? data.count ?? 0} created${data.updated ? `, ${data.updated} updated` : ''}, ${data.skipped ?? 0} skipped${sendEmail ? `, ${data.emailedCount || 0} emailed` : ''}.`,
      });
      if (data.emailFailures?.length) {
        feedback.warning(`${data.emailFailures.length} emails failed: ${data.emailFailures.map((f) => f.user).join(', ')}`);
      } else {
        feedback.success(data.message || 'Batch payroll processed.');
      }
      loadSlipHistory();
    } catch (error) {
      setBatchProgress(null);
      feedback.error(getApiError(error, 'Batch payroll generation failed'));
    }
  };

  const filteredSlipHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return slipHistory.filter((record) => {
      if (historyEmpId && String(record.user?._id || record.user || '') !== historyEmpId) return false;
      if (historyMonth && record.month !== historyMonth) return false;
      if (!q) return true;
      return `${record.empNameOverride || ''} ${record.user?.name || ''} ${record.user?.employeeId || ''} ${record.user?.email || ''} ${record.empPan || record.user?.pan || ''} ${record.empDesignationOverride || record.user?.designation || ''} ${record.month || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [slipHistory, historyEmpId, historyMonth, historySearch]);

  const handleHistoryEmail = async (record) => {
    const confirmed = await feedback.confirm(
      `Send generated salary slip (${record.month}) to ${record.user?.email || record.empNameOverride || record.user?.name}?`,
      { title: 'Email Salary Slip', confirmLabel: 'Send Email', tone: 'warning' }
    );
    if (!confirmed) return;
    setHistoryEmailingId(record._id);
    try {
      await api.post(`/api/payroll/${record._id}/email`);
      feedback.success(`Salary slip emailed to ${record.user?.email || record.user?.name}`);
      await loadSlipHistory();
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to send salary slip email'));
    } finally {
      setHistoryEmailingId(null);
    }
  };

  const handleHistoryDelete = async (record) => {
    const confirmed = await feedback.confirm(
      `Delete generated salary slip for ${record.empNameOverride || record.user?.name} (${record.month})?`,
      { title: 'Delete Salary Slip', confirmLabel: 'Delete', tone: 'danger' }
    );
    if (!confirmed) return;
    try {
      await api.delete(`/api/payroll/${record._id}`);
      feedback.success('Salary slip removed from history');
      setSlipHistory((prev) => prev.filter((item) => item._id !== record._id));
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to delete salary slip'));
    }
  };

  const handleExportHistoryExcel = () => {
    if (!filteredSlipHistory.length) {
      feedback.warning('No generated salary slips match the current filters.');
      return;
    }
    const rows = filteredSlipHistory.map((r) => {
      const da = Number(r.allowances?.da || 0);
      const hra = Number(r.allowances?.housing || 0);
      const conveyance = Number(r.allowances?.conveyance || 0);
      const medical = Number(r.allowances?.medical || 0);
      const special = Number(r.allowances?.special || 0);
      const gross = r.grossSalary || ((r.baseSalary || 0) + da + hra + conveyance + medical + special);
      const deductionsTotal = Object.values(r.deductions || {}).reduce((s, v) => s + Number(v || 0), 0);
      return {
        'Employee Name': r.empNameOverride || r.user?.name || '',
        Email: r.user?.email || '',
        Designation: r.empDesignationOverride || r.user?.designation || '',
        'Office Location': r.empOfficeLocation || r.user?.officeLocation || '',
        PAN: r.empPan || r.user?.pan || '',
        Period: r.month || '',
        'Total Gross': gross,
        'Total Deductions': deductionsTotal,
        'Net Pay': r.netSalary || 0,
        'Payment Status': r.paymentStatus || 'unpaid',
        'Email Status': r.emailed ? 'Emailed' : 'Not Emailed',
        'Generated At': r.createdAt ? new Date(r.createdAt).toLocaleString('en-IN') : '',
      };
    });
    downloadExcel(`salary-slip-history-${historyMonth || 'all'}.xml`, rows);
  };

  const handleSaveLetterhead = async (e) => {
    e.preventDefault();
    const confirmed = await feedback.confirm(
      'Save updates to the payroll letterhead settings?',
      { title: 'Save Letterhead Settings', confirmLabel: 'Save', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setSavingLetterhead(true);
    try {
      const { data } = await api.put('/api/payroll/letterhead', letterhead);
      setLetterhead({ ...DEFAULT_LETTERHEAD, ...data });
      feedback.success('Letterhead settings saved.');
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to save letterhead settings'));
    } finally {
      setSavingLetterhead(false);
    }
  };

  const handleImageUpload = (field, file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setLetterhead((prev) => ({ ...prev, [field]: String(ev.target?.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return employees.filter(
      (employee) =>
        !q ||
        `${employee.name} ${employee.employeeId || ''} ${employee.department || ''} ${employee.designation || ''} ${employee.email || ''}`
          .toLowerCase()
          .includes(q)
    );
  }, [employees, search]);

  const updateAmount = (key, value) => {
    const num = value === '' ? 0 : Math.max(0, Number(value) || 0);
    setStructure((current) => ({ ...current, [key]: num }));
  };

  if (state.loading) return <LoadingState label="Loading salary configuration…" />;
  if (state.error) return <ErrorState message={state.error} retry={load} />;

  // LOCKED GATE VIEW
  if (!unlocked) {
    return (
      <div className="p-3.5 sm:p-5 lg:p-6 space-y-6 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100">
        <PageHeader
          title="Salary Configuration"
          breadcrumbs={['Payroll', 'Salary Configuration']}
        />

        <div className="max-w-md mx-auto mt-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <span className="size-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-600 grid place-items-center shrink-0">
              <Lock size={18} />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {accessStatus.configured ? 'Salary Structure Locked' : 'Set Salary Structure Access'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {accessStatus.configured
                  ? 'Enter your Salary Structure Admin ID and Password.'
                  : 'Create a separate Admin ID and Password for Salary Structure.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockSubmit} autoComplete="off" className="p-6 space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Salary Structure Admin ID
              </label>
              <input
                type="text"
                name="salary_structure_admin_id"
                autoComplete="off"
                required
                value={gateAdminId}
                onChange={(e) => setGateAdminId(e.target.value)}
                placeholder="Enter dedicated Admin ID"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Salary Structure Password
              </label>
              <PasswordField
                name="salary_structure_password"
                autoComplete="new-password"
                required
                value={gatePassword}
                onChange={(e) => setGatePassword(e.target.value)}
                placeholder={accessStatus.configured ? 'Enter structure password' : 'Create password (min 6 chars)'}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>

            {gateError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
                {gateError}
              </div>
            )}

            <ToolbarButton primary type="submit" icon={Unlock} disabled={verifyingGate} className="w-full justify-center">
              {verifyingGate
                ? 'Verifying…'
                : accessStatus.configured
                ? 'Unlock Salary Structure'
                : 'Save & Unlock Salary Structure'}
            </ToolbarButton>
          </form>
        </div>
      </div>
    );
  }

  const sourceMeta = formatCtcSourceBadge(structure.ctcSource);
  const monthlyEquivalent = structure.ctcType === 'annual'
    ? calcFromCtc(structure.monthlyCtc, 'annual').gross
    : round2(structure.monthlyCtc);

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      <PageHeader
        title="Salary Configuration"
        breadcrumbs={['Payroll', 'Salary Configuration']}
        actions={
          activeTab === 'structure' && selected ? (
            <>
              <ToolbarButton
                icon={Printer}
                onClick={() => {
                  setSlipInitialTab('slip');
                  setSlipModalOpen(true);
                }}
              >
                Generate Slip
              </ToolbarButton>
              <ToolbarButton
                icon={CreditCard}
                onClick={() => {
                  setSlipInitialTab('cheque');
                  setSlipModalOpen(true);
                }}
              >
                Print Cheque
              </ToolbarButton>
              <ToolbarButton primary icon={Save} disabled={state.saving} onClick={save}>
                {state.saving ? 'Saving…' : 'Save Structure'}
              </ToolbarButton>
            </>
          ) : activeTab === 'batch' ? (
            <>
              <ToolbarButton
                icon={CheckCircle2}
                disabled={batchProgress && batchProgress.current < batchProgress.total}
                onClick={() => handleBatchGenerate(false)}
              >
                Generate &amp; Save
              </ToolbarButton>
              <ToolbarButton
                primary
                icon={Mail}
                disabled={batchProgress && batchProgress.current < batchProgress.total}
                onClick={() => handleBatchGenerate(true)}
              >
                Generate &amp; Email
              </ToolbarButton>
            </>
          ) : activeTab === 'history' ? (
            <>
              <ToolbarButton
                icon={RefreshCw}
                disabled={historyLoading}
                onClick={() => loadSlipHistory({ showLoader: true })}
              >
                {historyLoading ? 'Refreshing…' : 'Refresh'}
              </ToolbarButton>
              <ToolbarButton primary icon={FileSpreadsheet} onClick={handleExportHistoryExcel}>
                Export Excel
              </ToolbarButton>
            </>
          ) : (
            <ToolbarButton
              icon={Lock}
              onClick={() => {
                setUnlocked(false);
                setGatePassword('');
              }}
            >
              Lock Structure
            </ToolbarButton>
          )
        }
      />

      {/* Sub Navigation Tabs */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'structure', label: 'Salary Structure', icon: Calculator },
            { id: 'batch', label: `Batch Generator (${employees.length})`, icon: Layers },
            { id: 'history', label: `Slip History (${slipHistory.length})`, icon: History },
            { id: 'letterhead', label: 'Letterhead Settings', icon: Building2 },
            { id: 'access', label: 'Access Control', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'history') loadSlipHistory();
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 shrink-0 transition cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {(activeTab === 'structure' || activeTab === 'batch' || activeTab === 'history') && (
          <button
            type="button"
            onClick={() => {
              setUnlocked(false);
              setGatePassword('');
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Lock size={12} /> Lock
          </button>
        )}
      </div>

      {/* TAB 1: INDIVIDUAL SALARY STRUCTURE */}
      {activeTab === 'structure' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-4.5 items-start">
          {/* Left: Active Employee Directory */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden flex flex-col h-[680px]">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users size={16} className="text-blue-600" />
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">Employees</span>
                </div>
                <span className="text-xs text-slate-500 font-medium">{filtered.length} active</span>
              </div>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, ID, email, or designation…"
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 no-scrollbar">
              {filtered.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">No active employees match search.</div>
              ) : (
                filtered.map((emp) => {
                  const isCurrent = selected?._id === emp._id;
                  const empResolved = emp.resolvedSalary || {};
                  return (
                    <button
                      type="button"
                      key={emp._id}
                      onClick={() => choose(emp)}
                      className={`w-full text-left p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        isCurrent ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-3 border-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className={`text-xs font-semibold truncate ${isCurrent ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'}`}>
                            {emp.name}
                          </p>
                          <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                            {formatCurrency(
                              empResolved.hasExplicitSalary
                                ? (empResolved.grossSalary ?? 0)
                                : (empResolved.grossSalary || emp.baseSalary || DEFAULT_MONTHLY_CTC)
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {emp.designation || 'Staff'} · {emp.officeLocation || emp.department || 'General'}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Salary Configuration Panels */}
          <div className="lg:col-span-8 space-y-4">
            {selected ? (
              <>
                {/* Employee Identity & CTC Quick-Split */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar user={selected} size="md" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-white">{selected.name}</h2>
                          <SpecTag tone={sourceMeta.tone}>{sourceMeta.label}</SpecTag>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selected.employeeId || 'ID Pending'} · {selected.department || 'General'} · {selected.email}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Net Salary Payable</p>
                      <p className="text-xl font-bold text-emerald-600">{formatCurrency(liveCalc.netPay)}</p>
                    </div>
                  </div>

                  {/* Employee & Tax Info + Master CTC Input (Auto-Split) */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Employee &amp; Tax Info · Master CTC
                        </span>
                        <SpecTag tone="blue">Auto-Split · Monthly / Annual CTC</SpecTag>
                        <SpecTag tone="purple">Tax &amp; Slip Identity</SpecTag>
                      </div>
                      {structure.ctcType === 'annual' && (
                        <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                          Annual ÷ 12 = {formatCurrency(monthlyEquivalent)} / month
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Active Employee</label>
                        <select
                          value={selected._id}
                          onChange={(e) => {
                            const nextEmp = employees.find((item) => item._id === e.target.value);
                            if (nextEmp) choose(nextEmp);
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          {employees.map((emp) => (
                            <option key={emp._id} value={emp._id}>
                              {emp.name} {emp.employeeId ? `(${emp.employeeId})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Employee Name (Payslip)</label>
                        <input
                          type="text"
                          value={structure.empNameOverride ?? ''}
                          onChange={(e) => setStructure((c) => ({ ...c, empNameOverride: e.target.value }))}
                          placeholder={selected.name || 'Employee Name'}
                          className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Designation</label>
                        <input
                          type="text"
                          value={structure.designation ?? ''}
                          onChange={(e) => setStructure((c) => ({ ...c, designation: e.target.value }))}
                          placeholder="Executive"
                          className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Employee PAN</label>
                        <input
                          type="text"
                          value={structure.pan || ''}
                          onChange={(e) => setStructure((c) => ({ ...c, pan: e.target.value.toUpperCase() }))}
                          placeholder="AAAPL1234K"
                          className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono uppercase"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Employee Email</label>
                        <input
                          type="email"
                          value={structure.empEmail ?? ''}
                          onChange={(e) => setStructure((c) => ({ ...c, empEmail: e.target.value }))}
                          placeholder={selected.email || 'employee@company.com'}
                          className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Office Location</label>
                        <div className="relative">
                          <MapPin size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={structure.officeLocation ?? ''}
                            onChange={(e) => setStructure((c) => ({ ...c, officeLocation: e.target.value }))}
                            placeholder="Ahmedabad"
                            className="w-full pl-7 pr-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">Employer PAN (Company)</label>
                        <input
                          type="text"
                          readOnly
                          value={letterhead?.employerPan || DEFAULT_LETTERHEAD.employerPan || 'AAXFV8943Q'}
                          className="w-full px-3 py-1.5 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono uppercase text-slate-600 dark:text-slate-300 cursor-default"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">CTC Cycle</label>
                          <select
                            value={structure.ctcType}
                            onChange={(e) => applyCtcBreakdown(structure.monthlyCtc === '' ? 0 : structure.monthlyCtc, e.target.value, true)}
                            className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            <option value="monthly">Monthly</option>
                            <option value="annual">Annual (÷12)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            {structure.ctcType === 'annual' ? 'Annual CTC (₹)' : 'Monthly CTC (₹)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={structure.monthlyCtc === '' ? '' : (structure.monthlyCtc ?? 0)}
                            onChange={(e) => handleCtcChange(e.target.value)}
                            onBlur={() => {
                              if (structure.monthlyCtc === '') {
                                applyCtcBreakdown(0, structure.ctcType, true);
                              }
                            }}
                            className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Editing Monthly CTC automatically recalculates the 50 / 10 / 20 / 10 / 5 / 5 baseline split below; individual components stay editable.
                      </span>
                      <button
                        type="button"
                        onClick={() => applyCtcBreakdown()}
                        className="py-1.5 px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Auto-Split CTC
                      </button>
                    </div>
                  </div>
                </div>

                {/* KPI Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <MetricCard
                    label={liveCalc.prorateFactor < 1 ? 'Prorated Gross Salary' : 'Total Gross Salary'}
                    value={formatCurrency(liveCalc.totalGross)}
                    helper={
                      liveCalc.prorateFactor < 1
                        ? `Baseline ${formatCurrency(liveCalc.baseline.gross)} × ${(liveCalc.prorateFactor * 100).toFixed(1)}%`
                        : 'Sum of 6 core components (100%)'
                    }
                    icon={WalletCards}
                    tone="blue"
                  />
                  <MetricCard
                    label="Displayed Total Deductions"
                    value={formatCurrency(liveCalc.displayedTotalDeductions)}
                    helper={`Statutory ${formatCurrency(liveCalc.totalDed)} + Advance ${formatCurrency(liveCalc.advance)}`}
                    icon={ReceiptText}
                    tone="red"
                  />
                  <MetricCard
                    label="Net Salary Payable"
                    value={formatCurrency(liveCalc.netPay)}
                    helper={`After statutory ded: ${formatCurrency(liveCalc.salaryAfterDed)}`}
                    icon={CircleDollarSign}
                    tone="green"
                  />
                </div>

                {/* Earnings Structure (Strict 6 Components totaling 100%) */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Earnings Structure (100% CTC Baseline)
                      </h3>
                      <SpecTag tone="emerald">Added · 6 Core Components (50/10/20/10/5/5)</SpecTag>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {liveCalc.prorateFactor < 1 && (
                        <SpecTag tone="amber">
                          Payable ({(liveCalc.prorateFactor * 100).toFixed(2)}%): {formatCurrency(liveCalc.totalGross)}
                        </SpecTag>
                      )}
                      <span className="text-sm font-bold text-blue-600">{formatCurrency(liveCalc.baseline.gross)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {CORE_EARNINGS.map(([key, label, pct]) => (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <span className="truncate">{label}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500">
                            {pct}
                          </span>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={structure[key] ?? 0}
                            onChange={(e) => updateAmount(key, e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Statutory Deductions & Salary Advance (Strict 4 items) */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Deductions &amp; Salary Advance
                      </h3>
                      <SpecTag tone="amber">Manual Entry · PF · PT · TDS + Advance</SpecTag>
                    </div>
                    <span className="text-sm font-bold text-rose-600">
                      {formatCurrency(liveCalc.displayedTotalDeductions)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                    {CORE_DEDUCTIONS.map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                          {label}
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={structure[key] ?? 0}
                            onChange={(e) => updateAmount(key, e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                        </div>
                      </div>
                    ))}

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-purple-700 dark:text-purple-400 truncate">
                        Salary Advance Adjusted
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-purple-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={structure.advance ?? 0}
                          onChange={(e) => updateAmount('advance', e.target.value)}
                          className="w-full pl-7 pr-3 py-2 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-mono font-semibold text-purple-800 dark:text-purple-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Attendance, LOP Proration & Live Net-Pay Formula Breakdown */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Payslip Period, Attendance &amp; LOP Proration
                      </h3>
                      <SpecTag tone="emerald">Added · LOP Proration</SpecTag>
                      <SpecTag tone="blue">Fixed · Paid ÷ Salary Days</SpecTag>
                    </div>
                    <span className="text-xs font-semibold text-slate-500">
                      {MONTH_NAMES[slipMonth]} {slipYear} ({liveCalc.daysInMonth} days)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Month</label>
                      <select
                        value={slipMonth}
                        onChange={(e) => setSlipMonth(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
                      >
                        {MONTH_NAMES.map((m, idx) => (
                          <option key={m} value={idx}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Year</label>
                      <input
                        type="number"
                        value={slipYear}
                        onChange={(e) => setSlipYear(Number(e.target.value) || new Date().getFullYear())}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Salary Days</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={attendance.salaryDays}
                        onChange={(e) =>
                          setAttendance((a) => ({ ...a, salaryDays: Math.max(0, Number(e.target.value) || 0) }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Days Present</label>
                      <input
                        type="number"
                        min="0"
                        max="31"
                        value={attendance.presentDays}
                        onChange={(e) =>
                          setAttendance((a) => ({ ...a, presentDays: Math.max(0, Number(e.target.value) || 0) }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Leaves Taken</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.leavesTaken}
                        onChange={(e) =>
                          setAttendance((a) => ({ ...a, leavesTaken: Math.max(0, Number(e.target.value) || 0) }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Allowed Leave</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.allowedLeaves}
                        onChange={(e) =>
                          setAttendance((a) => ({ ...a, allowedLeaves: Math.max(0, Number(e.target.value) || 0) }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-rose-600 mb-1">Loss of Pay (LOP)</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.lopDays}
                        onChange={(e) =>
                          setAttendance((a) => ({ ...a, lopDays: Math.max(0, Number(e.target.value) || 0) }))
                        }
                        className="w-full px-3 py-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl font-mono font-bold text-rose-700"
                      />
                    </div>
                  </div>

                  {/* Step-by-Step Formula Preview */}
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Paid Days: <strong className="font-mono">{liveCalc.paidDays} / {attendance.salaryDays || liveCalc.daysInMonth}</strong>
                        {' '}· Proration Factor:{' '}
                        <strong className="font-mono text-blue-600 dark:text-blue-400">
                          {(liveCalc.prorateFactor * 100).toFixed(2)}%
                        </strong>
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        Gross ({formatCurrency(liveCalc.totalGross)}) − Statutory ({formatCurrency(liveCalc.totalDed)}) ={' '}
                        {formatCurrency(liveCalc.salaryAfterDed)} − Advance ({formatCurrency(liveCalc.advance)}) ={' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">{formatCurrency(liveCalc.netPay)}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <p>
                        Net in Words: <strong className="text-slate-700 dark:text-slate-200">{liveCalc.netWords}</strong>
                      </p>
                      {liveCalc.prorateFactor < 1 && (
                        <span>
                          Prorated Payable Gross: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(liveCalc.totalGross)}</strong> vs. 100% Baseline <strong className="font-mono">{formatCurrency(liveCalc.baseline.gross)}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-12 text-center shadow-2xs">
                <EmptyState
                  title="Select an Employee"
                  message="Choose an active employee from the directory to configure salary components."
                  action={<Calculator size={28} className="text-blue-600 mx-auto" />}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BATCH GENERATOR */}
      {activeTab === 'batch' && (
        <div className="space-y-4">
          {batchProgress && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>{batchProgress.status}</span>
                <span className="font-mono">
                  {batchProgress.current} / {batchProgress.total} (
                  {Math.round((batchProgress.current / batchProgress.total) * 100)}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          <TableShell
            title={
              <span className="inline-flex flex-wrap items-center gap-2">
                <span>Batch Payroll Generation</span>
                <SpecTag tone="emerald">Added · CTC Precedence + ₹25k Default + 50/10/20/10/5/5 Split</SpecTag>
              </span>
            }
            summary={`${batchSelectedIds.size} of ${employees.length} active employees selected`}
            toolbar={
              <>
                <input
                  type="month"
                  value={batchMonth}
                  onChange={(e) => setBatchMonth(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={batchUseApprovedLeaves}
                    onChange={(e) => setBatchUseApprovedLeaves(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span>Apply Approved Unpaid Leaves</span>
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={batchOverwriteExisting}
                    onChange={(e) => setBatchOverwriteExisting(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span>Update Existing Slips</span>
                </label>
                <button
                  type="button"
                  onClick={() => setBatchSelectedIds(new Set(employees.map((e) => e._id)))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSelectedIds(new Set())}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Deselect All
                </button>
              </>
            }
          >
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 pl-4 w-10">
                    <input
                      type="checkbox"
                      checked={batchSelectedIds.size === employees.length && employees.length > 0}
                      onChange={(e) =>
                        setBatchSelectedIds(e.target.checked ? new Set(employees.map((x) => x._id)) : new Set())
                      }
                    />
                  </th>
                  <th className="py-2.5 px-2.5">EMPLOYEE</th>
                  <th className="py-2.5 px-2.5">OFFICE</th>
                  <th className="py-2.5 px-2.5">PAN</th>
                  <th className="py-2.5 px-2.5">CTC SOURCE</th>
                  <th className="py-2.5 px-2.5 text-right">SALARY DAYS</th>
                  <th className="py-2.5 px-2.5 text-right">ENTERED CTC (₹)</th>
                  <th className="py-2.5 pr-4 pl-2.5 text-right">MONTHLY GROSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {employees.map((emp) => {
                  const checked = batchSelectedIds.has(emp._id);
                  const r = emp.resolvedSalary || {};
                  const ctcDisplay = r.monthlyCtc ?? (emp.baseSalary || DEFAULT_MONTHLY_CTC);
                  const ctcTypeDisplay = r.ctcType === 'annual' ? 'annual' : 'monthly';
                  const splitPreview = calcFromCtc(ctcDisplay, ctcTypeDisplay);
                  const badge = formatCtcSourceBadge(r.ctcSource || (emp.baseSalary > 0 ? 'baseSalary' : 'default_25000'));
                  return (
                    <tr key={emp._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 pl-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = new Set(batchSelectedIds);
                            if (e.target.checked) next.add(emp._id);
                            else next.delete(emp._id);
                            setBatchSelectedIds(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-2.5">
                        <strong className="block text-slate-900 dark:text-white">{emp.name}</strong>
                        <span className="text-[11px] text-slate-500">
                          {emp.designation || 'Staff'} · {emp.email}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-600">{emp.officeLocation || '—'}</td>
                      <td className="py-2.5 px-2.5 font-mono uppercase">{emp.pan || '—'}</td>
                      <td className="py-2.5 px-2.5">
                        <SpecTag tone={badge.tone}>{badge.label}</SpecTag>
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-600">
                        {emp.salaryDays || DEFAULT_SALARY_DAYS}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">
                        <input
                          type="number"
                          min="0"
                          value={ctcDisplay}
                          onChange={(e) => {
                            const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0);
                            setEmployees((prev) =>
                              prev.map((item) =>
                                item._id === emp._id
                                  ? {
                                      ...item,
                                      resolvedSalary: {
                                        ...(item.resolvedSalary || {}),
                                        monthlyCtc: val,
                                      },
                                    }
                                  : item
                              )
                            );
                          }}
                          onBlur={(e) => saveBatchRowCtc(emp, e.target.value)}
                          className="w-28 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-right font-mono font-semibold text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-4 pl-2.5 text-right font-mono font-bold text-emerald-600">
                        {formatCurrency(r.grossSalary ?? splitPreview.gross)}
                        {ctcTypeDisplay === 'annual' && (
                          <span className="block text-[10px] font-normal text-slate-400">Annual ÷ 12</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
        </div>
      )}

      {/* TAB 3: GENERATED SALARY SLIP HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <TableShell
            title={
              <span className="inline-flex flex-wrap items-center gap-2">
                <span>Generated Salary Slip History</span>
                <SpecTag tone="blue">Saved Slips &amp; Batch Runs</SpecTag>
              </span>
            }
            summary={`${filteredSlipHistory.length} of ${slipHistory.length} generated slips`}
            toolbar={
              <>
                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search employee, ID, PAN, period…"
                    className="w-56 pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
                <select
                  value={historyEmpId}
                  onChange={(e) => setHistoryEmpId(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <option value="">All Employees</option>
                  {employees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
                <input
                  type="month"
                  value={historyMonth}
                  onChange={(e) => setHistoryMonth(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold"
                />
                {(historySearch || historyEmpId || historyMonth) && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch('');
                      setHistoryEmpId('');
                      setHistoryMonth('');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    Clear Filters
                  </button>
                )}
              </>
            }
            footer={<span>Showing {filteredSlipHistory.length} generated salary slips</span>}
          >
            {filteredSlipHistory.length ? (
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">EMPLOYEE</th>
                    <th className="py-2.5 px-2.5">PERIOD</th>
                    <th className="py-2.5 px-2.5">GROSS</th>
                    <th className="py-2.5 px-2.5">DEDUCTIONS</th>
                    <th className="py-2.5 px-2.5">NET PAY</th>
                    <th className="py-2.5 px-2.5">EMAIL</th>
                    <th className="py-2.5 px-2.5">GENERATED</th>
                    <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSlipHistory.map((record) => {
                    const allowancesTotal = Object.values(record.allowances || {}).reduce(
                      (sum, v) => sum + Number(v || 0),
                      0
                    );
                    const deductionsTotal = Object.values(record.deductions || {}).reduce(
                      (sum, v) => sum + Number(v || 0),
                      0
                    );
                    const gross = record.grossSalary ?? ((record.baseSalary || 0) + allowancesTotal);
                    const lopDays = Number(record.attendance?.lopDays || 0);
                    const isExpanded = historyExpandedId === record._id;
                    const [yPart, mPart] = String(record.month || '').split('-');
                    const periodLabel = mPart && MONTH_NAMES[Number(mPart) - 1]
                      ? `${MONTH_NAMES[Number(mPart) - 1]} ${yPart}`
                      : record.month;

                    return (
                      <Fragment key={record._id}>
                        <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                            <div>
                              <div className="flex items-center gap-1.5">
                                  <strong className="text-slate-900 dark:text-white font-semibold">
                                    {record.empNameOverride || record.user?.name || 'Employee'}
                                  </strong>
                                  {lopDays > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-bold">
                                      LOP {lopDays}d
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-500 block">
                                  {record.user?.employeeId ? `${record.user.employeeId} · ` : ''}
                                  {record.empDesignationOverride || record.user?.designation || 'Executive'}
                                  {record.empPan || record.user?.pan
                                    ? ` · ${String(record.empPan || record.user?.pan).toUpperCase()}`
                                    : ''}
                                </span>
                              </div>
                          </td>
                          <td className="py-2.5 px-2.5 font-semibold text-slate-700 dark:text-slate-200">
                            <span>{periodLabel}</span>
                            <span className="block text-[10px] font-mono text-slate-400">{record.month}</span>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-slate-700 dark:text-slate-200">
                            {formatCurrency(gross)}
                            {Number(record.prorateFactor ?? 1) < 1 && (
                              <span className="block text-[10px] text-amber-600">
                                {(Number(record.prorateFactor) * 100).toFixed(0)}% prorated
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-rose-600 font-medium">
                            -{formatCurrency(deductionsTotal)}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono font-bold text-emerald-600">
                            {formatCurrency(record.netSalary || 0)}
                          </td>
                          <td className="py-2.5 px-2.5">
                            <StatusBadge tone={record.emailed ? 'success' : 'neutral'}>
                              {record.emailed ? 'Emailed' : 'Not Emailed'}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-500 whitespace-nowrap">
                            {formatDate(record.updatedAt || record.createdAt)}
                          </td>
                          <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setHistoryModal({ record, tab: 'slip' })}
                                title="View / Print Slip"
                                className="p-1.5 rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                              >
                                <Printer size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryModal({ record, tab: 'cheque' })}
                                title="Print Cheque"
                                className="p-1.5 rounded-lg border border-slate-200 text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                              >
                                <CreditCard size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={historyEmailingId === record._id}
                                onClick={() => handleHistoryEmail(record)}
                                title="Email Slip"
                                className="p-1.5 rounded-lg border border-slate-200 text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer disabled:opacity-40"
                              >
                                <Mail size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryExpandedId(isExpanded ? null : record._id)}
                                title="Toggle Breakdown"
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors cursor-pointer"
                              >
                                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleHistoryDelete(record)}
                                title="Delete Slip"
                                className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                            <td colSpan={8} className="py-3.5 px-6">
                              <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-600 dark:text-slate-300">
                                <div className="space-y-1.5">
                                  <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block mb-2">
                                    Earnings Breakdown
                                  </span>
                                  <div className="flex justify-between"><span>Basic Payment:</span><strong>{formatCurrency(record.baseSalary || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Dearness Allowance (DA):</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.da || 0)}</strong></div>
                                  <div className="flex justify-between"><span>House Rent Allowance (HRA):</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.housing || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Conveyance Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.conveyance || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Medical Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.medical || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Night / Special Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.special || 0)}</strong></div>
                                </div>
                                <div className="space-y-1.5">
                                  <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block mb-2">
                                    Deductions &amp; Attendance
                                  </span>
                                  <div className="flex justify-between"><span>Contribution to PF:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.pf || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Profession Tax (PT):</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.pt || 0)}</strong></div>
                                  <div className="flex justify-between"><span>TDS / Income Tax:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.tax || 0)}</strong></div>
                                  <div className="flex justify-between"><span>Salary Advance Adjusted:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.advance || 0)}</strong></div>
                                  <div className="flex justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                                    <span>Paid / Salary Days (LOP):</span>
                                    <strong className="font-mono">
                                      {Math.max(0, (record.attendance?.salaryDays ?? 30) - lopDays)} / {record.attendance?.salaryDays ?? 30} ({lopDays}d LOP)
                                    </strong>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <EmptyState
                title="No generated salary slips yet"
                message="Generate a slip from Salary Structure or run Batch Generator to see slip history here."
              />
            )}
          </TableShell>
        </div>
      )}

      {/* TAB 4: COMPANY LETTERHEAD SETTINGS */}
      {activeTab === 'letterhead' && (
        <form
          onSubmit={handleSaveLetterhead}
          className="max-w-4xl mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-6"
        >
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Company Letterhead &amp; Signatory
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Company Name</label>
              <input
                type="text"
                value={letterhead.companyName}
                onChange={(e) => setLetterhead({ ...letterhead, companyName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Employer PAN</label>
              <input
                type="text"
                value={letterhead.employerPan}
                onChange={(e) => setLetterhead({ ...letterhead, employerPan: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Regions Line</label>
              <input
                type="text"
                value={letterhead.regions}
                onChange={(e) => setLetterhead({ ...letterhead, regions: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Authorised Manager Name</label>
              <input
                type="text"
                value={letterhead.managerName}
                onChange={(e) => setLetterhead({ ...letterhead, managerName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Manager Title</label>
              <input
                type="text"
                value={letterhead.managerTitle}
                onChange={(e) => setLetterhead({ ...letterhead, managerTitle: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Official Payroll Email</label>
              <input
                type="email"
                value={letterhead.email}
                onChange={(e) => setLetterhead({ ...letterhead, email: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Company Registered Address</label>
              <input
                type="text"
                value={letterhead.address}
                onChange={(e) => setLetterhead({ ...letterhead, address: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            {[
              ['logoData', 'Company Logo'],
              ['signatureData', 'Manager Signature'],
              ['stampData', 'Official Stamp'],
            ].map(([field, label]) => (
              <div key={field} className="space-y-2">
                <label className="block font-semibold text-slate-600">{label}</label>
                <div className="flex items-center gap-3">
                  <div className="w-16 h-14 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                    {letterhead[field] ? (
                      <img src={letterhead[field]} alt={label} className="max-w-full max-h-full object-contain" />
                    ) : (
                      <span className="text-[10px] text-slate-400">None</span>
                    )}
                  </div>
                  <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload size={12} /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(field, e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <ToolbarButton primary type="submit" icon={Save} disabled={savingLetterhead}>
              {savingLetterhead ? 'Saving…' : 'Save Letterhead Settings'}
            </ToolbarButton>
          </div>
        </form>
      )}

      {/* TAB 4: SALARY STRUCTURE ACCESS CONTROL */}
      {activeTab === 'access' && (
        <form
          onSubmit={handleSaveCredentials}
          autoComplete="off"
          className="max-w-xl mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-5"
        >
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Salary Structure Access Control
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {accessStatus.configured
                  ? `Dedicated Admin ID active: ${accessStatus.adminId}`
                  : 'Set a separate Admin ID and Password for Salary Structure.'}
              </p>
            </div>
            <ShieldCheck size={20} className="text-blue-600 shrink-0" />
          </div>

          <div className="space-y-4 text-xs">
            {accessStatus.configured && (
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Current Structure Password
                </label>
                <PasswordField
                  name="salary_current_pass"
                  autoComplete="new-password"
                  required
                  value={credForm.currentPassword}
                  onChange={(e) => setCredForm((c) => ({ ...c, currentPassword: e.target.value }))}
                  placeholder="Enter current structure password"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Salary Structure Admin ID
              </label>
              <input
                type="text"
                name="salary_admin_id_update"
                autoComplete="off"
                required
                minLength={3}
                value={credForm.adminId}
                onChange={(e) => setCredForm((c) => ({ ...c, adminId: e.target.value }))}
                placeholder="e.g. payroll-admin"
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  New Password
                </label>
                <PasswordField
                  name="salary_new_pass"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={credForm.newPassword}
                  onChange={(e) => setCredForm((c) => ({ ...c, newPassword: e.target.value }))}
                  placeholder="Min 6 characters"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Confirm Password
                </label>
                <PasswordField
                  name="salary_confirm_pass"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={credForm.confirmPassword}
                  onChange={(e) => setCredForm((c) => ({ ...c, confirmPassword: e.target.value }))}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <ToolbarButton primary type="submit" icon={Save} disabled={savingCreds}>
              {savingCreds ? 'Saving…' : 'Save Access Credentials'}
            </ToolbarButton>
          </div>
        </form>
      )}

      {selected && (
        <SalarySlipModal
          open={slipModalOpen}
          onClose={() => setSlipModalOpen(false)}
          employee={{
            ...selected,
            name: (structure.empNameOverride || '').trim() || selected.name,
            email: (structure.empEmail || '').trim() || selected.email,
            pan: (structure.pan || '').trim().toUpperCase() || selected.pan,
            designation: (structure.designation || '').trim() || selected.designation || 'Executive',
            officeLocation: (structure.officeLocation || '').trim() || selected.officeLocation || 'Ahmedabad',
          }}
          structure={{
            ...structure,
            monthlyCtc: Math.max(0, Number(structure.monthlyCtc === '' ? 0 : (structure.monthlyCtc ?? 0)) || 0),
            empNameOverride: (structure.empNameOverride || '').trim() || selected.name,
            empDesignationOverride: (structure.designation || '').trim() || selected.designation || 'Executive',
            empPan: (structure.pan || '').trim().toUpperCase(),
            empOfficeLocation: (structure.officeLocation || '').trim() || selected.officeLocation || 'Ahmedabad',
            month: `${slipYear}-${String(slipMonth + 1).padStart(2, '0')}`,
            attendance,
            advance: structure.advance,
          }}
          employees={employees}
          initialTab={slipInitialTab}
          onSaved={loadSlipHistory}
        />
      )}

      {historyModal?.record && (
        <SalarySlipModal
          open={Boolean(historyModal?.record)}
          onClose={() => setHistoryModal(null)}
          employee={historyModal.record.user || { name: historyModal.record.empNameOverride || 'Employee' }}
          employees={employees}
          initialTab={historyModal.tab || 'slip'}
          onSaved={loadSlipHistory}
          structure={{
            payrollId: historyModal.record._id,
            alreadyProrated: true,
            monthlyCtc: historyModal.record.monthlyCtc,
            ctcType: historyModal.record.ctcType || 'monthly',
            ctcSource: historyModal.record.ctcSource || 'structure',
            unprorated: historyModal.record.unprorated,
            prorateFactor: historyModal.record.prorateFactor ?? 1,
            month: historyModal.record.month,
            empPan: historyModal.record.empPan || historyModal.record.user?.pan,
            empNameOverride: historyModal.record.empNameOverride,
            empDesignationOverride: historyModal.record.empDesignationOverride,
            empOfficeLocation: historyModal.record.empOfficeLocation || historyModal.record.user?.officeLocation,
            attendance: historyModal.record.attendance,
            baseSalary: historyModal.record.baseSalary || 0,
            da: historyModal.record.allowances?.da || 0,
            hra: historyModal.record.allowances?.housing || 0,
            conveyance: historyModal.record.allowances?.conveyance || 0,
            medical: historyModal.record.allowances?.medical || 0,
            special: historyModal.record.allowances?.special || 0,
            pfDeduction: historyModal.record.deductions?.pf || 0,
            ptDeduction: historyModal.record.deductions?.pt || 0,
            taxDeduction: historyModal.record.deductions?.tax || 0,
            advance: historyModal.record.deductions?.advance || 0,
          }}
        />
      )}
    </div>
  );
};

export default SalaryConfiguration;
