import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calculator,
  CheckCircle2,
  CircleDollarSign,
  CreditCard,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Mail,
  Plus,
  Printer,
  ReceiptText,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  WalletCards,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import SalarySlipModal from '../components/SalarySlipModal';
import {
  DEFAULT_LETTERHEAD,
  MONTH_NAMES,
  calcFromCtc,
} from '../utils/payrollUtils';
import {
  Avatar,
  EmptyState,
  ErrorState,
  formatCurrency,
  LoadingState,
  MetricCard,
  Modal,
  PageHeader,
  TableShell,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const STANDARD_EARNINGS = [
  ['baseSalary', 'Basic Salary'],
  ['da', 'Dearness Allowance (DA)'],
  ['hra', 'House Rent Allowance (HRA)'],
  ['conveyance', 'Conveyance Allowance'],
  ['transportAllowance', 'Transport Allowance'],
  ['medical', 'Medical Allowance'],
  ['securityAllowance', 'Security Allowance'],
  ['special', 'Night / Special Allowance'],
  ['otherAllowances', 'Other Allowances'],
];

const STANDARD_DEDUCTIONS = [
  ['pfDeduction', 'Provident Fund (PF)'],
  ['ptDeduction', 'Profession Tax (PT)'],
  ['taxDeduction', 'Income Tax (TDS)'],
  ['securityDeposit', 'Security Deposit'],
  ['otherDeductions', 'Other Deductions'],
];

const ALL_STANDARD_KEYS = [
  ...STANDARD_EARNINGS.map(([k]) => k),
  ...STANDARD_DEDUCTIONS.map(([k]) => k),
];

const emptyStructure = {
  monthlyCtc: 0,
  baseSalary: 0,
  da: 0,
  hra: 0,
  conveyance: 0,
  transportAllowance: 0,
  medical: 0,
  securityAllowance: 0,
  special: 0,
  otherAllowances: 0,
  pfDeduction: 0,
  ptDeduction: 0,
  taxDeduction: 0,
  securityDeposit: 0,
  otherDeductions: 0,
  enabledFields: ALL_STANDARD_KEYS,
  customFields: [],
  pan: '',
  designation: '',
};

const currentMonthIso = () => new Date().toISOString().slice(0, 7);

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
    salaryDays: 30,
    presentDays: 30,
    leavesTaken: 0,
    allowedLeaves: 0,
    lopDays: 0,
  });
  const [advance, setAdvance] = useState(0);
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

  // Admin password modal for adding/removing fields
  const [fieldActionModal, setFieldActionModal] = useState(null); // { mode: 'add' | 'remove', category, key?, label?, amount? }
  const [fieldActionPassword, setFieldActionPassword] = useState('');
  const [fieldActionLabel, setFieldActionLabel] = useState('');
  const [fieldActionAmount, setFieldActionAmount] = useState(0);
  const [fieldActionError, setFieldActionError] = useState('');
  const [verifyingFieldAction, setVerifyingFieldAction] = useState(false);

  // Batch generation state
  const [batchMonth, setBatchMonth] = useState(currentMonthIso());
  const [batchSelectedIds, setBatchSelectedIds] = useState(new Set());
  const [batchProgress, setBatchProgress] = useState(null);

  // Company letterhead state
  const [letterhead, setLetterhead] = useState(DEFAULT_LETTERHEAD);
  const [savingLetterhead, setSavingLetterhead] = useState(false);

  const load = async () => {
    setState({ loading: true, error: '', saving: false });
    try {
      const [{ data }, letterheadRes, accessRes] = await Promise.all([
        api.get('/api/users'),
        api.get('/api/payroll/letterhead').catch(() => ({ data: DEFAULT_LETTERHEAD })),
        api.get('/api/salary/access/status').catch(() => ({ data: { configured: false, adminId: '' } })),
      ]);
      const list = asArray(data)
        .filter((u) => u.isActive !== false && !u.deletedAt)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setEmployees(list);
      setBatchSelectedIds(new Set(list.map((u) => u._id)));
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
      setStructure({
        ...emptyStructure,
        ...(data || {}),
        enabledFields: Array.isArray(data?.enabledFields) ? data.enabledFields : ALL_STANDARD_KEYS,
        customFields: Array.isArray(data?.customFields) ? data.customFields : [],
        monthlyCtc: Number(data?.monthlyCtc || employee.baseSalary || 0),
        pan: data?.pan || employee.pan || '',
        designation: data?.designation || employee.designation || '',
      });
    } catch {
      setStructure({
        ...emptyStructure,
        monthlyCtc: Number(employee.baseSalary || 0),
        baseSalary: Number(employee.baseSalary || 0),
        pan: employee.pan || '',
        designation: employee.designation || '',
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

  const enabledSet = useMemo(
    () => new Set(Array.isArray(structure.enabledFields) ? structure.enabledFields : ALL_STANDARD_KEYS),
    [structure.enabledFields]
  );

  const customEarnings = useMemo(
    () => (structure.customFields || []).filter((f) => f.category === 'earning'),
    [structure.customFields]
  );

  const customDeductions = useMemo(
    () => (structure.customFields || []).filter((f) => f.category === 'deduction'),
    [structure.customFields]
  );

  const totals = useMemo(() => {
    const stdGross = STANDARD_EARNINGS.reduce(
      (sum, [key]) => sum + (enabledSet.has(key) ? Number(structure[key] || 0) : 0),
      0
    );
    const custGross = customEarnings.reduce(
      (sum, f) => sum + (f.enabled !== false ? Number(f.amount || 0) : 0),
      0
    );
    const stdDed = STANDARD_DEDUCTIONS.reduce(
      (sum, [key]) => sum + (enabledSet.has(key) ? Number(structure[key] || 0) : 0),
      0
    );
    const custDed = customDeductions.reduce(
      (sum, f) => sum + (f.enabled !== false ? Number(f.amount || 0) : 0),
      0
    );
    const gross = stdGross + custGross;
    const deduction = stdDed + custDed;
    return { gross, deduction, net: Math.max(0, gross - deduction) };
  }, [structure, enabledSet, customEarnings, customDeductions]);

  const toggleStandardField = (key) => {
    setStructure((prev) => {
      const current = new Set(Array.isArray(prev.enabledFields) ? prev.enabledFields : ALL_STANDARD_KEYS);
      if (current.has(key)) current.delete(key);
      else current.add(key);
      return { ...prev, enabledFields: [...current] };
    });
  };

  const toggleCustomField = (key) => {
    setStructure((prev) => ({
      ...prev,
      customFields: (prev.customFields || []).map((f) =>
        f.key === key ? { ...f, enabled: f.enabled === false } : f
      ),
    }));
  };

  const updateCustomFieldAmount = (key, value) => {
    setStructure((prev) => ({
      ...prev,
      customFields: (prev.customFields || []).map((f) =>
        f.key === key ? { ...f, amount: Math.max(0, Number(value) || 0) } : f
      ),
    }));
  };

  const openFieldActionModal = (modalConfig) => {
    setFieldActionModal(modalConfig);
    setFieldActionPassword('');
    setFieldActionLabel('');
    setFieldActionAmount(0);
    setFieldActionError('');
  };

  const handleFieldActionConfirm = async (e) => {
    e.preventDefault();
    if (!fieldActionModal) return;
    if (!fieldActionPassword) {
      setFieldActionError('Admin password is required.');
      return;
    }
    if (fieldActionModal.mode === 'add' && !fieldActionLabel.trim()) {
      setFieldActionError('Field label is required.');
      return;
    }

    setVerifyingFieldAction(true);
    setFieldActionError('');
    try {
      await api.post('/api/salary/access/verify', {
        adminId: gateAdminId.trim() || accessStatus.adminId || undefined,
        password: fieldActionPassword,
      });

      if (fieldActionModal.mode === 'add') {
        const cleanLabel = fieldActionLabel.trim();
        const key = `custom_${Date.now()}`;
        setStructure((prev) => ({
          ...prev,
          customFields: [
            ...(prev.customFields || []),
            {
              key,
              label: cleanLabel,
              category: fieldActionModal.category,
              amount: Math.max(0, Number(fieldActionAmount) || 0),
              enabled: true,
            },
          ],
        }));
        feedback.success(`Added field "${cleanLabel}". Save Structure to persist.`);
      } else if (fieldActionModal.mode === 'remove') {
        setStructure((prev) => ({
          ...prev,
          customFields: (prev.customFields || []).filter((f) => f.key !== fieldActionModal.key),
        }));
        feedback.success(`Removed field "${fieldActionModal.label}". Save Structure to persist.`);
      }
      setFieldActionModal(null);
    } catch (error) {
      setFieldActionError(getApiError(error, 'Invalid admin password.'));
    } finally {
      setVerifyingFieldAction(false);
    }
  };

  const applyCtcBreakdown = () => {
    const ctc = Number(structure.monthlyCtc || 0);
    if (ctc <= 0) {
      feedback.warning('Enter a Monthly CTC greater than 0 to auto-calculate components.');
      return;
    }
    const split = calcFromCtc(ctc);
    setStructure((prev) => ({
      ...prev,
      baseSalary: split.basic,
      da: split.da,
      hra: split.hra,
      conveyance: split.conveyance,
      medical: split.medical,
      special: split.special,
    }));
    feedback.info('Applied 50% Basic, 10% DA, 20% HRA, 10% Conveyance, 5% Medical, 5% Special split.');
  };

  const save = async () => {
    if (!selected) return;
    setState((current) => ({ ...current, saving: true }));
    try {
      const { data } = await api.post('/api/salary', {
        userId: selected._id,
        ...structure,
        monthlyCtc: Number(structure.monthlyCtc || totals.gross || 0),
      });
      setEmployees((prev) =>
        prev.map((emp) =>
          emp._id === selected._id
            ? {
                ...emp,
                baseSalary: data.monthlyCtc || data.baseSalary || emp.baseSalary,
                pan: data.pan ?? structure.pan,
                designation: structure.designation || emp.designation,
              }
            : emp
        )
      );
      feedback.success('Salary structure saved.');
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to save salary structure'));
    } finally {
      setState((current) => ({ ...current, saving: false }));
    }
  };

  const saveBatchRowCtc = async (emp, nextCtc) => {
    const numCtc = Math.max(0, Number(nextCtc) || 0);
    if (!numCtc) return;
    const split = calcFromCtc(numCtc);
    try {
      await api.post('/api/salary', {
        userId: emp._id,
        monthlyCtc: numCtc,
        baseSalary: split.basic,
        da: split.da,
        hra: split.hra,
        conveyance: split.conveyance,
        medical: split.medical,
        special: split.special,
      });
      setEmployees((prev) =>
        prev.map((item) => (item._id === emp._id ? { ...item, baseSalary: numCtc } : item))
      );
      feedback.success(`Updated Monthly CTC for ${emp.name}`);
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
    }

    setBatchProgress({ current: 0, total: selectedIds.length, status: 'Processing payroll batch…' });
    try {
      const { data } = await api.post('/api/payroll/generate', {
        month: batchMonth,
        userIds: selectedIds,
        sendEmail,
      });
      setBatchProgress({
        current: selectedIds.length,
        total: selectedIds.length,
        status: `Completed: ${data.count} created, ${data.skipped} skipped${sendEmail ? `, ${data.emailedCount || 0} emailed` : ''}.`,
      });
      if (data.emailFailures?.length) {
        feedback.warning(`${data.emailFailures.length} emails failed: ${data.emailFailures.map((f) => f.user).join(', ')}`);
      } else {
        feedback.success(data.message || 'Batch payroll processed.');
      }
    } catch (error) {
      setBatchProgress(null);
      feedback.error(getApiError(error, 'Batch payroll generation failed'));
    }
  };

  const handleSaveLetterhead = async (e) => {
    e.preventDefault();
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

  const updateAmount = (key, value) =>
    setStructure((current) => ({ ...current, [key]: Math.max(0, Number(value) || 0) }));

  if (state.loading) return <LoadingState label="Loading salary configuration…" />;
  if (state.error) return <ErrorState message={state.error} retry={load} />;

  // LOCKED GATE VIEW: Without ID & Password, Salary Structure options do not open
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

      {/* Sub Navigation Tabs (4 Sections) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'structure', label: 'Salary Structure', icon: Calculator },
            { id: 'batch', label: `Batch Generator (${employees.length})`, icon: Layers },
            { id: 'letterhead', label: 'Letterhead Settings', icon: Building2 },
            { id: 'access', label: 'Access Control', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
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

        {(activeTab === 'structure' || activeTab === 'batch') && (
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
                  return (
                    <button
                      type="button"
                      key={emp._id}
                      onClick={() => choose(emp)}
                      className={`w-full text-left p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        isCurrent ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-3 border-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Avatar user={emp} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-semibold truncate ${isCurrent ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'}`}>
                          {emp.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {emp.designation || 'Staff'} · {emp.department || 'General'}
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
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar user={selected} size="md" />
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">{selected.name}</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selected.employeeId || 'ID Pending'} · {selected.department || 'General'} · {selected.email}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Net Take-Home</p>
                      <p className="text-xl font-bold text-emerald-600">{formatCurrency(totals.net)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Monthly CTC (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={structure.monthlyCtc || 0}
                        onChange={(e) => updateAmount('monthlyCtc', e.target.value)}
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold"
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
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Designation</label>
                      <input
                        type="text"
                        value={structure.designation || ''}
                        onChange={(e) => setStructure((c) => ({ ...c, designation: e.target.value }))}
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={applyCtcBreakdown}
                        className="w-full py-1.5 px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Auto-Split CTC
                      </button>
                    </div>
                  </div>
                </div>

                {/* KPI Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <MetricCard
                    label="Gross Earnings"
                    value={formatCurrency(totals.gross)}
                    helper="Selected earnings & allowances"
                    icon={WalletCards}
                    tone="blue"
                  />
                  <MetricCard
                    label="Total Deductions"
                    value={formatCurrency(totals.deduction)}
                    helper="Selected deductions"
                    icon={ReceiptText}
                    tone="red"
                  />
                  <MetricCard
                    label="Net Monthly Salary"
                    value={formatCurrency(totals.net)}
                    helper="Take-home bank transfer"
                    icon={CircleDollarSign}
                    tone="green"
                  />
                </div>

                {/* Earnings & Allowances (with Checkboxes + Add/Remove Custom Fields) */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Earnings &amp; Allowances</h3>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-blue-600">{formatCurrency(totals.gross)}</span>
                      <button
                        type="button"
                        onClick={() => openFieldActionModal({ mode: 'add', category: 'earning' })}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={12} /> Add Field
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {STANDARD_EARNINGS.map(([key, label]) => {
                      const checked = enabledSet.has(key);
                      return (
                        <div key={key} className={`space-y-1 transition-opacity ${checked ? '' : 'opacity-50'}`}>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStandardField(key)}
                              className="rounded text-blue-600"
                            />
                            <span className="truncate">{label}</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              disabled={!checked}
                              value={structure[key] || 0}
                              onChange={(e) => updateAmount(key, e.target.value)}
                              className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {customEarnings.map((field) => {
                      const checked = field.enabled !== false;
                      return (
                        <div key={field.key} className={`space-y-1 transition-opacity ${checked ? '' : 'opacity-50'}`}>
                          <div className="flex items-center justify-between gap-1">
                            <label className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 cursor-pointer select-none min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCustomField(field.key)}
                                className="rounded text-blue-600"
                              />
                              <span className="truncate">{field.label}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                openFieldActionModal({
                                  mode: 'remove',
                                  category: 'earning',
                                  key: field.key,
                                  label: field.label,
                                })
                              }
                              title="Remove custom field"
                              className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer shrink-0"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              disabled={!checked}
                              value={field.amount || 0}
                              onChange={(e) => updateCustomFieldAmount(field.key, e.target.value)}
                              className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Statutory & Other Deductions (with Checkboxes + Add/Remove Custom Fields) */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Statutory &amp; Other Deductions</h3>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-rose-600">{formatCurrency(totals.deduction)}</span>
                      <button
                        type="button"
                        onClick={() => openFieldActionModal({ mode: 'add', category: 'deduction' })}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={12} /> Add Field
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {STANDARD_DEDUCTIONS.map(([key, label]) => {
                      const checked = enabledSet.has(key);
                      return (
                        <div key={key} className={`space-y-1 transition-opacity ${checked ? '' : 'opacity-50'}`}>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStandardField(key)}
                              className="rounded text-blue-600"
                            />
                            <span className="truncate">{label}</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              disabled={!checked}
                              value={structure[key] || 0}
                              onChange={(e) => updateAmount(key, e.target.value)}
                              className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {customDeductions.map((field) => {
                      const checked = field.enabled !== false;
                      return (
                        <div key={field.key} className={`space-y-1 transition-opacity ${checked ? '' : 'opacity-50'}`}>
                          <div className="flex items-center justify-between gap-1">
                            <label className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400 cursor-pointer select-none min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCustomField(field.key)}
                                className="rounded text-blue-600"
                              />
                              <span className="truncate">{field.label}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                openFieldActionModal({
                                  mode: 'remove',
                                  category: 'deduction',
                                  key: field.key,
                                  label: field.label,
                                })
                              }
                              title="Remove custom field"
                              className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer shrink-0"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              disabled={!checked}
                              value={field.amount || 0}
                              onChange={(e) => updateCustomFieldAmount(field.key, e.target.value)}
                              className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Payslip Period, Attendance & Advance */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Payslip Period, Attendance &amp; Advance
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">
                      {MONTH_NAMES[slipMonth]} {slipYear}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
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
                        onChange={(e) => setAttendance((a) => ({ ...a, salaryDays: Math.max(0, Number(e.target.value) || 0) }))}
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
                        onChange={(e) => setAttendance((a) => ({ ...a, presentDays: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Leaves Taken</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.leavesTaken}
                        onChange={(e) => setAttendance((a) => ({ ...a, leavesTaken: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Allowed Leaves</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.allowedLeaves}
                        onChange={(e) => setAttendance((a) => ({ ...a, allowedLeaves: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-rose-600 mb-1">Loss of Pay (LOP)</label>
                      <input
                        type="number"
                        min="0"
                        value={attendance.lopDays}
                        onChange={(e) => setAttendance((a) => ({ ...a, lopDays: Math.max(0, Number(e.target.value) || 0) }))}
                        className="w-full px-3 py-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl font-mono font-bold text-rose-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Salary Advance (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={advance}
                        onChange={(e) => setAdvance(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-semibold"
                      />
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
            title="Batch Payroll Generation"
            summary={`${batchSelectedIds.size} of ${employees.length} active employees selected`}
            toolbar={
              <>
                <input
                  type="month"
                  value={batchMonth}
                  onChange={(e) => setBatchMonth(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold"
                />
                <button
                  type="button"
                  onClick={() => setBatchSelectedIds(new Set(employees.map((e) => e._id)))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSelectedIds(new Set())}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Deselect All
                </button>
              </>
            }
          >
            <table className="w-full text-left border-collapse min-w-[720px]">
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
                  <th className="py-2.5 px-2.5">DESIGNATION</th>
                  <th className="py-2.5 px-2.5">EMAIL</th>
                  <th className="py-2.5 px-2.5">PAN</th>
                  <th className="py-2.5 px-2.5 text-right">MONTHLY CTC (₹)</th>
                  <th className="py-2.5 pr-4 pl-2.5 text-right">ESTIMATED GROSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {employees.map((emp) => {
                  const checked = batchSelectedIds.has(emp._id);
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
                      <td className="py-2.5 px-2.5 font-semibold text-slate-900 dark:text-white">{emp.name}</td>
                      <td className="py-2.5 px-2.5 text-slate-600">{emp.designation || 'Staff'}</td>
                      <td className="py-2.5 px-2.5 text-slate-500 font-mono text-[11px]">{emp.email}</td>
                      <td className="py-2.5 px-2.5 font-mono uppercase">{emp.pan || '—'}</td>
                      <td className="py-2.5 px-2.5 text-right">
                        <input
                          type="number"
                          min="0"
                          value={emp.baseSalary || 0}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setEmployees((prev) =>
                              prev.map((item) => (item._id === emp._id ? { ...item, baseSalary: val } : item))
                            );
                          }}
                          onBlur={(e) => saveBatchRowCtc(emp, e.target.value)}
                          className="w-28 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-right font-mono font-semibold text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-4 pl-2.5 text-right font-mono font-bold text-emerald-600">
                        {formatCurrency(emp.baseSalary || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
        </div>
      )}

      {/* TAB 3: COMPANY LETTERHEAD SETTINGS */}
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

      {/* Admin Password Verification Modal for Adding / Removing Fields */}
      <Modal
        open={Boolean(fieldActionModal)}
        onClose={() => setFieldActionModal(null)}
        title={fieldActionModal?.mode === 'add' ? 'Add Salary Structure Field' : 'Remove Salary Structure Field'}
        subtitle={
          fieldActionModal?.mode === 'add'
            ? `Category: ${fieldActionModal?.category === 'earning' ? 'Earnings & Allowances' : 'Deductions'}`
            : `Remove "${fieldActionModal?.label}"`
        }
        footer={
          <>
            <ToolbarButton onClick={() => setFieldActionModal(null)}>Cancel</ToolbarButton>
            <ToolbarButton
              primary
              disabled={verifyingFieldAction}
              onClick={handleFieldActionConfirm}
            >
              {verifyingFieldAction
                ? 'Verifying…'
                : fieldActionModal?.mode === 'add'
                ? 'Verify & Add'
                : 'Verify & Remove'}
            </ToolbarButton>
          </>
        }
      >
        <form onSubmit={handleFieldActionConfirm} className="space-y-4 text-xs">
          {fieldActionModal?.mode === 'add' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Field Label
                </label>
                <input
                  type="text"
                  required
                  value={fieldActionLabel}
                  onChange={(e) => setFieldActionLabel(e.target.value)}
                  placeholder="e.g. Performance Bonus"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={fieldActionAmount}
                  onChange={(e) => setFieldActionAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Admin Password
            </label>
            <PasswordField
              required
              autoComplete="new-password"
              value={fieldActionPassword}
              onChange={(e) => setFieldActionPassword(e.target.value)}
              placeholder="Enter Salary Structure password to confirm"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
            />
          </div>

          {fieldActionError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {fieldActionError}
            </div>
          )}
        </form>
      </Modal>

      {selected && (
        <SalarySlipModal
          open={slipModalOpen}
          onClose={() => setSlipModalOpen(false)}
          employee={{
            ...selected,
            pan: structure.pan || selected.pan,
            designation: structure.designation || selected.designation,
          }}
          structure={{
            ...structure,
            month: `${slipYear}-${String(slipMonth + 1).padStart(2, '0')}`,
            attendance,
            advance,
          }}
          employees={employees}
          initialTab={slipInitialTab}
        />
      )}
    </div>
  );
};

export default SalaryConfiguration;
