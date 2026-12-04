import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DOCUMENT_FILE_ACCEPT } from '../constants/fileAccept';
import {
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Edit2,
  ExternalLink,
  FileText,
  IndianRupee,
  Layers,
  Paperclip,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import api, { asArray, getApiError, openProtectedFile } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetricCard,
  Modal,
  PageHeader,
  StatusBadge,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const STREAMS = [
  { id: 'vahlay_consulting', section: 'vahlay-consulting-expense', label: 'Vahlay Consulting Expense' },
  { id: 'pg_expense', section: 'pg-expense', label: 'Pg Expense' },
  { id: 'other_expense', section: 'other-expense', label: 'Other Expense' },
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const todayIso = () => new Date().toISOString().slice(0, 10);
const dateOnly = (val) => (val ? new Date(val).toISOString().slice(0, 10) : '—');
const cardStyle = { borderRadius: 'var(--erp-radius, 10px)' };
const inputCls =
  'w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-500 transition-colors';

const formatCurrency = (amount, currency = 'INR') => {
  const num = Number(amount || 0);
  if (currency === 'USD') {
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const downloadCsv = (filename, rows) => {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map((row) =>
      headers.map((h) => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(',')
    ),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const ExpenseManagement = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const section = searchParams.get('section') || 'vahlay-consulting-expense';

  const activeStream = useMemo(
    () => STREAMS.find((s) => s.section === section) || STREAMS[0],
    [section]
  );
  const isPgRentView = section === 'pg-rent-deposits';
  const isCategoryView = section === 'category-history';
  const isTransactionTypeView = section === 'transaction-types';

  const now = useMemo(() => new Date(), []);
  const [yearFilter, setYearFilter] = useState(String(now.getFullYear()));
  const [monthFilter, setMonthFilter] = useState(String(now.getMonth() + 1));
  const [search, setSearch] = useState('');
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({ totalInr: 0, totalUsd: 0, count: 0 });
  const [categories, setCategories] = useState([]);
  const [transactionTypes, setTransactionTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingExpenseId, setEditingExpenseId] = useState('');
  const [expenseForm, setExpenseForm] = useState({
    date: todayIso(),
    category: '',
    transactionType: '',
    userId: '',
    currency: 'INR',
    amount: '',
    description: '',
    notes: '',
    receipt: null,
  });

  // User Monthly Data Modal
  const [userModal, setUserModal] = useState(null); // { id, name }
  const [userModalYear, setUserModalYear] = useState(String(now.getFullYear()));
  const [userModalMonth, setUserModalMonth] = useState(String(now.getMonth() + 1));
  const [userModalStream, setUserModalStream] = useState('');
  const [userModalSearch, setUserModalSearch] = useState('');
  const [userMonthlyItems, setUserMonthlyItems] = useState([]);
  const [userMonthlySummary, setUserMonthlySummary] = useState({ totalInr: 0, totalUsd: 0, count: 0 });
  const [userMonthlyLoading, setUserMonthlyLoading] = useState(false);

  // Config (Category / Transaction Type) state
  const [configStream, setConfigStream] = useState('vahlay_consulting');
  const [configName, setConfigName] = useState('');
  const [configSearch, setConfigSearch] = useState('');

  // PG Rent & Deposits state
  const [pgResidents, setPgResidents] = useState([]);
  const [pgPayments, setPgPayments] = useState([]);
  const [pgSummary, setPgSummary] = useState({
    totalResidents: 0,
    activeResidents: 0,
    monthlyRentBase: 0,
    depositsHeld: 0,
    totalCollections: 0,
    paymentDone: 0,
    paymentPending: 0,
  });
  const [pgStatusFilter, setPgStatusFilter] = useState('active');
  const [pgSearch, setPgSearch] = useState('');
  const [residentModalOpen, setResidentModalOpen] = useState(false);
  const [residentForm, setResidentForm] = useState({
    fullName: '',
    phone: '',
    monthlyRent: '',
    isFreeStay: false,
    securityDeposit: '',
    noDepositRequired: false,
    emergencyContact: '',
    aadhaar: null,
  });
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    residentId: '',
    paymentType: 'Monthly Rent',
    paymentDate: todayIso(),
    amount: '',
    periodDescription: `Rent for ${MONTHS[now.getMonth()].slice(0, 3)} ${now.getFullYear()}`,
    paymentMethod: 'Cash',
    receipt: null,
  });
  const [historyResident, setHistoryResident] = useState(null);
  const [residentModalYear, setResidentModalYear] = useState(String(now.getFullYear()));
  const [residentModalMonth, setResidentModalMonth] = useState(String(now.getMonth() + 1));

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isPgRentView) {
        const res = await api.get('/api/expenses/pg/residents', {
          params: pgStatusFilter === 'all' ? {} : { status: pgStatusFilter },
        });
        setPgResidents(asArray(res.data?.items));
        setPgPayments(asArray(res.data?.payments));
        setPgSummary(
          res.data?.summary || {
            totalResidents: 0,
            activeResidents: 0,
            monthlyRentBase: 0,
            depositsHeld: 0,
            totalCollections: 0,
            paymentDone: 0,
            paymentPending: 0,
          }
        );
      } else if (isCategoryView || isTransactionTypeView) {
        const kind = isCategoryView ? 'category' : 'transaction_type';
        const res = await api.get('/api/expenses/configs', { params: { kind } });
        if (isCategoryView) setCategories(asArray(res.data));
        else setTransactionTypes(asArray(res.data));
      } else {
        const [expRes, catRes, txRes, pgRes] = await Promise.all([
          api.get('/api/expenses', {
            params: {
              stream: activeStream.id,
              year: yearFilter,
              ...(monthFilter ? { month: monthFilter } : {}),
              ...(search.trim() ? { search: search.trim() } : {}),
            },
          }),
          api.get('/api/expenses/configs', { params: { kind: 'category', stream: activeStream.id } }),
          api.get('/api/expenses/configs', { params: { kind: 'transaction_type', stream: activeStream.id } }),
          api.get('/api/expenses/pg/residents').catch(() => ({ data: { items: [] } })),
        ]);
        setExpenses(asArray(expRes.data?.items));
        setSummary(expRes.data?.summary || { totalInr: 0, totalUsd: 0, count: 0 });
        setCategories(asArray(catRes.data));
        setTransactionTypes(asArray(txRes.data));
        setPgResidents(asArray(pgRes.data?.items));
      }
    } catch (err) {
      setError(getApiError(err, 'Unable to load expense data'));
    } finally {
      setLoading(false);
    }
  }, [
    isPgRentView,
    isCategoryView,
    isTransactionTypeView,
    pgStatusFilter,
    activeStream.id,
    yearFilter,
    monthFilter,
    search,
  ]);

  useEffect(() => {
    setUserModal(null);
    setEditingExpenseId('');
  }, [section]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load User Monthly Data whenever userModal / year / month changes
  useEffect(() => {
    if (!userModal?.id) return;
    let active = true;
    setUserMonthlyLoading(true);
    api
      .get('/api/expenses', {
        params: {
          ...(userModal.isResident ? { residentId: userModal.id } : { userId: userModal.id }),
          year: userModalYear,
          ...(userModalMonth ? { month: userModalMonth } : {}),
          ...(userModalStream ? { stream: userModalStream } : {}),
        },
      })
      .then((res) => {
        if (!active) return;
        setUserMonthlyItems(asArray(res.data?.items));
        setUserMonthlySummary(res.data?.summary || { totalInr: 0, totalUsd: 0, count: 0 });
      })
      .catch(() => {
        if (!active) return;
        setUserMonthlyItems([]);
        setUserMonthlySummary({ totalInr: 0, totalUsd: 0, count: 0 });
      })
      .finally(() => {
        if (active) setUserMonthlyLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userModal, userModalYear, userModalMonth, userModalStream]);

  const openUserMonthlyModal = (userId, name, isResident = false) => {
    setUserModalYear(yearFilter || String(now.getFullYear()));
    setUserModalMonth(monthFilter || String(now.getMonth() + 1));
    setUserModalStream('');
    setUserModal({ id: userId || 'company', name: name || 'Company / General', isResident });
  };

  const resetExpenseForm = () => {
    setEditingExpenseId('');
    setExpenseForm({
      date: todayIso(),
      category: '',
      transactionType: '',
      userId: '',
      currency: 'INR',
      amount: '',
      description: '',
      notes: '',
      receipt: null,
    });
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    if (!expenseForm.category || !expenseForm.transactionType || expenseForm.amount === '') {
      feedback.error('Date, Category, Method, and Amount are required.');
      return;
    }
    const ok = await feedback.confirm(
      editingExpenseId ? 'Do you want to update this expense record?' : 'Record this new expense?',
      {
        title: editingExpenseId ? 'Confirm Action' : 'Record Expense',
        confirmLabel: editingExpenseId ? 'Yes' : 'Record',
        cancelLabel: editingExpenseId ? 'No' : 'Cancel',
        tone: 'warning',
      }
    );
    if (!ok) return;

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('stream', activeStream.id);
      fd.append('date', expenseForm.date);
      fd.append('category', expenseForm.category);
      fd.append('transactionType', expenseForm.transactionType);
      fd.append('residentId', expenseForm.userId || '');
      fd.append('currency', expenseForm.currency);
      fd.append('amount', expenseForm.amount);
      fd.append('description', expenseForm.description);
      fd.append('notes', expenseForm.notes);
      if (expenseForm.receipt) fd.append('receipt', expenseForm.receipt);

      if (editingExpenseId) {
        await api.put(`/api/expenses/${editingExpenseId}`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        feedback.success('Expense updated.');
      } else {
        await api.post('/api/expenses', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        feedback.success('Expense recorded.');
      }
      resetExpenseForm();
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to save expense'));
    } finally {
      setSaving(false);
    }
  };

  const handleEditExpense = (item) => {
    setEditingExpenseId(item._id);
    setExpenseForm({
      date: dateOnly(item.date),
      category: item.category || '',
      transactionType: item.transactionType || '',
      userId: item.resident?._id || item.resident || item.user?._id || item.user || '',
      currency: item.currency || 'INR',
      amount: String(item.amount ?? ''),
      description: item.description || '',
      notes: item.notes || '',
      receipt: null,
    });
  };

  const handleDeleteExpense = async (item) => {
    const ok = await feedback.confirm('Do you want to delete this expense record?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/api/expenses/${item._id}`);
      feedback.success('Expense deleted.');
      if (editingExpenseId === item._id) resetExpenseForm();
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to delete expense'));
    }
  };

  const handleExportExpenses = () => {
    if (!expenses.length) {
      feedback.warning('No expenses to export.');
      return;
    }
    downloadCsv(
      `${activeStream.section}_${yearFilter}_${monthFilter || 'all'}.csv`,
      expenses.map((item) => ({
        Date: dateOnly(item.date),
        Stream: activeStream.label,
        Employee: item.user?.name || item.userName || 'Company / General',
        Transaction: item.transactionType,
        Category: item.category,
        Currency: item.currency,
        Amount: item.amount,
        Description: item.description || '',
        Notes: item.notes || '',
      }))
    );
  };

  // Handlers — Categories & Transaction Types
  const handleCreateConfig = async (e) => {
    e.preventDefault();
    if (!configName.trim()) {
      feedback.error('Name is required.');
      return;
    }
    const kind = isCategoryView ? 'category' : 'transaction_type';
    const confirmed = await feedback.confirm(
      `Create ${isCategoryView ? 'category' : 'transaction type'} "${configName.trim()}"?`,
      {
        title: isCategoryView ? 'Create Category' : 'Create Transaction Type',
        confirmLabel: 'Create',
        cancelLabel: 'Cancel',
        tone: 'warning',
      }
    );
    if (!confirmed) return;
    setSaving(true);
    try {
      await api.post('/api/expenses/configs', {
        kind,
        stream: configStream,
        name: configName.trim(),
      });
      feedback.success(isCategoryView ? 'Category created.' : 'Transaction type created.');
      setConfigName('');
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to create item'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfig = async (item) => {
    const ok = await feedback.confirm(`Do you want to delete "${item.name}"?`, {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/api/expenses/configs/${item._id}`);
      feedback.success('Removed.');
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to remove item'));
    }
  };

  // Handlers — PG Residents & Payments
  const handleRegisterResident = async (e) => {
    e.preventDefault();
    if (!residentForm.fullName.trim()) {
      feedback.error('Full Name is required.');
      return;
    }
    const confirmed = await feedback.confirm(
      `Register PG resident "${residentForm.fullName.trim()}"?`,
      { title: 'Register Resident', confirmLabel: 'Register', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('fullName', residentForm.fullName.trim());
      fd.append('phone', residentForm.phone.trim());
      fd.append('monthlyRent', residentForm.isFreeStay ? '0' : residentForm.monthlyRent || '0');
      fd.append('isFreeStay', String(residentForm.isFreeStay));
      fd.append('securityDeposit', residentForm.noDepositRequired ? '0' : residentForm.securityDeposit || '0');
      fd.append('noDepositRequired', String(residentForm.noDepositRequired));
      fd.append('emergencyContact', residentForm.emergencyContact.trim());
      if (residentForm.aadhaar) fd.append('aadhaar', residentForm.aadhaar);

      await api.post('/api/expenses/pg/residents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      feedback.success('Resident registered.');
      setResidentModalOpen(false);
      setResidentForm({
        fullName: '',
        phone: '',
        monthlyRent: '',
        isFreeStay: false,
        securityDeposit: '',
        noDepositRequired: false,
        emergencyContact: '',
        aadhaar: null,
      });
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to register resident'));
    } finally {
      setSaving(false);
    }
  };

  const openPaymentModal = (resident = null) => {
    const target = resident || pgResidents[0] || null;
    const defaultAmt = target && !target.isFreeStay
      ? Number(target.paymentPending ?? target.monthlyRent ?? 0) || Number(target.monthlyRent || 0)
      : '';
    setPaymentForm({
      residentId: target?._id || '',
      paymentType: 'Monthly Rent',
      paymentDate: todayIso(),
      amount: defaultAmt ? String(defaultAmt) : '',
      periodDescription: `Rent for ${MONTHS[now.getMonth()].slice(0, 3)} ${now.getFullYear()}`,
      paymentMethod: 'Cash',
      receipt: null,
    });
    setPaymentModalOpen(true);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentForm.residentId || !paymentForm.amount || Number(paymentForm.amount) <= 0) {
      feedback.error('Resident and a valid Amount are required.');
      return;
    }
    const confirmed = await feedback.confirm(
      `Record PG payment of ₹${Number(paymentForm.amount).toLocaleString('en-IN')} (${paymentForm.paymentType})?`,
      { title: 'Record PG Payment', confirmLabel: 'Record Payment', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('residentId', paymentForm.residentId);
      fd.append('paymentType', paymentForm.paymentType);
      fd.append('paymentDate', paymentForm.paymentDate);
      fd.append('amount', paymentForm.amount);
      fd.append('periodDescription', paymentForm.periodDescription);
      fd.append('paymentMethod', paymentForm.paymentMethod);
      if (paymentForm.receipt) fd.append('receipt', paymentForm.receipt);

      await api.post('/api/expenses/pg/payments', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      feedback.success('PG payment recorded.');
      setPaymentModalOpen(false);
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to record payment'));
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaymentStatus = async (payment) => {
    const nextStatus = payment.paymentStatus === 'Pending' ? 'Done' : 'Pending';
    try {
      await api.patch(`/api/expenses/pg/payments/${payment._id}`, { paymentStatus: nextStatus });
      feedback.success(`Payment marked ${nextStatus}.`);
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to update payment status'));
    }
  };

  const handleToggleResidentStatus = async (resident) => {
    const nextStatus = resident.status === 'active' ? 'vacated' : 'active';
    const ok = await feedback.confirm(
      `Do you want to mark ${resident.fullName} as ${nextStatus}?`,
      { title: 'Confirm Action', confirmLabel: 'Yes', cancelLabel: 'No', tone: 'warning' }
    );
    if (!ok) return;
    try {
      await api.put(`/api/expenses/pg/residents/${resident._id}`, { status: nextStatus });
      feedback.success(`Resident marked ${nextStatus}.`);
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to update resident status'));
    }
  };

  const handleDeleteResident = async (resident) => {
    const ok = await feedback.confirm(
      `Do you want to delete ${resident.fullName} and all their payment records?`,
      { title: 'Confirm Action', confirmLabel: 'Yes', cancelLabel: 'No', tone: 'danger' }
    );
    if (!ok) return;
    try {
      await api.delete(`/api/expenses/pg/residents/${resident._id}`);
      feedback.success('Resident deleted.');
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to delete resident'));
    }
  };

  const handleDeletePayment = async (payment) => {
    const ok = await feedback.confirm('Do you want to delete this payment entry?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/api/expenses/pg/payments/${payment._id}`);
      feedback.success('Payment deleted.');
      loadData();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to delete payment'));
    }
  };

  const filteredPgResidents = useMemo(() => {
    const q = pgSearch.trim().toLowerCase();
    return pgResidents.filter((r) =>
      !q ||
      r.fullName.toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q)
    );
  }, [pgResidents, pgSearch]);

  const filteredConfigItems = useMemo(() => {
    const list = isCategoryView ? categories : transactionTypes;
    const q = configSearch.trim().toLowerCase();
    return list.filter(
      (item) =>
        item.stream === configStream &&
        (!q || item.name.toLowerCase().includes(q))
    );
  }, [isCategoryView, categories, transactionTypes, configStream, configSearch]);

  if (loading) return <LoadingState label="Loading expense management…" />;
  if (error) return <ErrorState message={error} retry={loadData} />;

  // ============================================================================
  // VIEW 0: FULL-PAGE USER / RESIDENT MONTHLY DATA (2nd-image format)
  // ============================================================================
  if (userModal) {
    return (
      <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
        <PageHeader
          title={`${userModal.name} — Monthly Expense Ledger`}
          breadcrumbs={['Expense Management', activeStream.label, userModal.name]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton onClick={() => setUserModal(null)}>← Back</ToolbarButton>
              {userMonthlyItems.length > 0 && (
                <ToolbarButton
                  primary
                  icon={Download}
                  onClick={() =>
                    downloadCsv(
                      `${(userModal?.name || 'user').toLowerCase().replace(/\s+/g, '_')}_${userModalYear}_${userModalMonth || 'all'}.csv`,
                      userMonthlyItems.map((exp) => ({
                        Date: dateOnly(exp.date),
                        User: userModal?.name || 'Company / General',
                        Stream: STREAMS.find((s) => s.id === exp.stream)?.label || exp.stream,
                        Category: exp.category,
                        Method: exp.transactionType,
                        Currency: exp.currency,
                        Amount: exp.amount,
                        Description: exp.description || '',
                        Notes: exp.notes || '',
                      }))
                    )
                  }
                >
                  Export CSV
                </ToolbarButton>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricCard
            label="TOTAL SPEND (INR)"
            value={formatCurrency(userMonthlySummary.totalInr, 'INR')}
            helper="Indian Rupee expenses"
            icon={IndianRupee}
          />
          <MetricCard
            label="TOTAL SPEND (USD)"
            value={formatCurrency(userMonthlySummary.totalUsd, 'USD')}
            helper="US Dollar expenses"
            icon={Wallet}
          />
          <MetricCard
            label="TRANSACTIONS"
            value={userMonthlySummary.count}
            helper="Matching records"
            icon={FileText}
          />
          <MetricCard
            label="SELECTED PERIOD"
            value={`${userModalMonth ? MONTHS[Number(userModalMonth) - 1] : 'All Months'} ${userModalYear}`}
            helper="Monthly filter window"
            tone="emerald"
            icon={CheckCircle2}
          />
        </div>

        <div style={cardStyle} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            <div className="relative lg:col-span-4">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={userModalSearch}
                onChange={(e) => setUserModalSearch(e.target.value)}
                placeholder="Search category, method, description..."
                className={`${inputCls} pl-8`}
              />
            </div>

            <div className="lg:col-span-3">
              <select
                value={userModalStream}
                onChange={(e) => setUserModalStream(e.target.value)}
                className={inputCls}
              >
                <option value="">All Streams</option>
                {STREAMS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={userModal?.id || 'company'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'company') setUserModal({ id: 'company', name: 'Company / General', isResident: false });
                  else {
                    const r = pgResidents.find((item) => item._id === val);
                    if (r) setUserModal({ id: r._id, name: r.fullName, isResident: true });
                  }
                }}
                className={inputCls}
              >
                <option value="company">Company / General</option>
                {pgResidents.map((r) => (
                  <option key={r._id} value={r._id}>{r.fullName}</option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3 flex items-center gap-2">
              <select
                value={userModalYear}
                onChange={(e) => setUserModalYear(e.target.value)}
                className={inputCls}
              >
                {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
              <select
                value={userModalMonth}
                onChange={(e) => setUserModalMonth(e.target.value)}
                className={inputCls}
              >
                <option value="">All Months</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>{m}</option>
                ))}
              </select>
              {(userModalStream || userModalSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setUserModalStream('');
                    setUserModalSearch('');
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {userMonthlyLoading ? (
            <LoadingState label="Loading monthly expenses…" size="sm" />
          ) : userMonthlyItems.length === 0 ? (
            <EmptyState title="No expenses found" message="No expenses recorded for this user in the selected period." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-400">
                    <th className="py-2.5 px-4">DATE</th>
                    <th className="py-2.5 px-3">STREAM</th>
                    <th className="py-2.5 px-3">CATEGORY</th>
                    <th className="py-2.5 px-3">METHOD</th>
                    <th className="py-2.5 px-3">AMOUNT</th>
                    <th className="py-2.5 px-3">PROOF</th>
                    <th className="py-2.5 px-3">DESCRIPTION</th>
                    <th className="py-2.5 px-4">COMMENTS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {userMonthlyItems
                    .filter((exp) => {
                      const q = userModalSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${exp.category} ${exp.transactionType} ${exp.description || ''} ${exp.notes || ''}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((exp) => {
                    const streamLabel = STREAMS.find((s) => s.id === exp.stream)?.label || exp.stream;
                    return (
                      <tr key={exp._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-medium whitespace-nowrap">{dateOnly(exp.date)}</td>
                        <td className="py-3 px-3 whitespace-nowrap">{streamLabel}</td>
                        <td className="py-3 px-3 font-semibold whitespace-nowrap">{exp.category}</td>
                        <td className="py-3 px-3 whitespace-nowrap">{exp.transactionType}</td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(exp.amount, exp.currency)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {exp.receiptUrl ? (
                            <button
                              type="button"
                              onClick={() => openProtectedFile(exp.receiptUrl, exp.receiptName || 'receipt.pdf').catch((err) => feedback.error(getApiError(err, 'Unable to open receipt')))}
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline cursor-pointer"
                            >
                              View <ExternalLink size={11} />
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[200px] truncate">{exp.description || '—'}</td>
                        <td className="py-3 px-4 max-w-[180px] truncate text-slate-500">{exp.notes || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 1: PG RENT & DEPOSITS
  // ============================================================================
  if (isPgRentView) {
    const residentPaymentsAll = historyResident
      ? pgPayments.filter((p) => String(p.resident) === String(historyResident._id))
      : [];
    const residentMonthPayments = residentPaymentsAll.filter((p) => {
      const d = new Date(p.paymentDate);
      const matchYear = !residentModalYear || String(d.getUTCFullYear()) === residentModalYear;
      const matchMonth = !residentModalMonth || String(d.getUTCMonth() + 1) === residentModalMonth;
      return matchYear && matchMonth;
    });
    const residentMonthDone = residentMonthPayments
      .filter((p) => (p.paymentStatus || 'Done') === 'Done')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const residentMonthRentDone = residentMonthPayments
      .filter((p) => (p.paymentStatus || 'Done') === 'Done' && (!p.paymentType || p.paymentType === 'Monthly Rent'))
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const residentMonthExplicitPending = residentMonthPayments
      .filter((p) => p.paymentStatus === 'Pending')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const residentMonthRentDue =
      residentModalMonth && historyResident && !historyResident.isFreeStay
        ? Math.max(0, Number(historyResident.monthlyRent || 0) - residentMonthRentDone)
        : 0;
    const residentMonthPending = Math.max(residentMonthRentDue, residentMonthExplicitPending);

    const selectedPayResident = pgResidents.find((item) => item._id === paymentForm.residentId) || null;
    const payDateObj = paymentForm.paymentDate ? new Date(`${paymentForm.paymentDate}T00:00:00Z`) : now;
    const payYear = Number.isNaN(payDateObj.getTime()) ? now.getUTCFullYear() : payDateObj.getUTCFullYear();
    const payMonth = Number.isNaN(payDateObj.getTime()) ? now.getUTCMonth() : payDateObj.getUTCMonth();
    const selectedMonthRentPaidSoFar = selectedPayResident
      ? pgPayments
          .filter((p) => {
            if (String(p.resident) !== String(selectedPayResident._id)) return false;
            if ((p.paymentStatus || 'Done') === 'Pending') return false;
            if (p.paymentType && p.paymentType !== 'Monthly Rent') return false;
            const d = new Date(p.paymentDate);
            return d.getUTCFullYear() === payYear && d.getUTCMonth() === payMonth;
          })
          .reduce((s, p) => s + Number(p.amount || 0), 0)
      : 0;
    const selectedMonthLabel = `${MONTHS[payMonth]?.slice(0, 3) || ''} ${payYear}`;
    const selectedMonthlyRentTarget = selectedPayResident && !selectedPayResident.isFreeStay
      ? Number(selectedPayResident.monthlyRent || 0)
      : 0;
    const enteredPayAmt = Math.max(0, Number(paymentForm.amount || 0));
    const projectedMonthPending = Math.max(0, selectedMonthlyRentTarget - selectedMonthRentPaidSoFar - enteredPayAmt);

    return (
      <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
        <PageHeader
          title="PG Residents & Rent Management"
          breadcrumbs={['Expense Management', 'PG Rent & Deposits']}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton icon={RefreshCw} onClick={loadData}>Refresh</ToolbarButton>
              <ToolbarButton primary icon={UserPlus} onClick={() => setResidentModalOpen(true)}>
                Register Resident
              </ToolbarButton>
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <MetricCard
            label="TOTAL RESIDENTS"
            value={pgSummary.totalResidents}
            icon={Users}
            className="py-3 px-3.5"
          />
          <MetricCard
            label="MONTHLY RENT BASE"
            value={`₹${Number(pgSummary.monthlyRentBase || 0).toLocaleString('en-IN')}`}
            icon={Building2}
            className="py-3 px-3.5"
          />
          <MetricCard
            label="DEPOSITS HELD"
            value={`₹${Number(pgSummary.depositsHeld || 0).toLocaleString('en-IN')}`}
            icon={Wallet}
            className="py-3 px-3.5"
          />
          <MetricCard
            label="PAYMENT DONE"
            value={`₹${Number(pgSummary.paymentDone || 0).toLocaleString('en-IN')}`}
            tone="green"
            icon={CheckCircle2}
            className="py-3 px-3.5"
          />
          <MetricCard
            label="PAYMENT PENDING"
            value={`₹${Number(pgSummary.paymentPending || 0).toLocaleString('en-IN')}`}
            tone="amber"
            icon={Clock}
            className="py-3 px-3.5"
          />
          <MetricCard
            label="TOTAL COLLECTIONS"
            value={`₹${Number(pgSummary.totalCollections || 0).toLocaleString('en-IN')}`}
            tone="green"
            icon={IndianRupee}
            className="py-3 px-3.5"
          />
        </div>

        <div style={cardStyle} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'active', label: 'Active Residents' },
                { id: 'all', label: 'All' },
                { id: 'vacated', label: 'Vacated' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPgStatusFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    pgStatusFilter === t.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={pgSearch}
                onChange={(e) => setPgSearch(e.target.value)}
                placeholder="Search resident or phone..."
                className={`${inputCls} pl-8`}
              />
            </div>
          </div>

          {filteredPgResidents.length === 0 ? (
            <EmptyState
              title="No residents found"
              message="Register your first PG resident to track monthly rent and deposits."
              action={
                <ToolbarButton primary icon={Plus} onClick={() => setResidentModalOpen(true)}>
                  Register First Resident
                </ToolbarButton>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-400">
                    <th className="py-2.5 px-4">RESIDENT NAME &amp; CONTACT</th>
                    <th className="py-2.5 px-3">MONTHLY RENT</th>
                    <th className="py-2.5 px-3">PAYMENT DONE</th>
                    <th className="py-2.5 px-3">PAYMENT PENDING</th>
                    <th className="py-2.5 px-3">SECURITY DEPOSIT</th>
                    <th className="py-2.5 px-3">TOTAL PAID</th>
                    <th className="py-2.5 px-4 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPgResidents.map((r) => {
                    const paymentDone = Number(r.paymentDone ?? r.paidThisMonth ?? 0);
                    const paymentPending = Number(
                      r.paymentPending ??
                        (r.isFreeStay ? 0 : Math.max(0, Number(r.monthlyRent || 0) - paymentDone))
                    );
                    return (
                      <tr key={r._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setResidentModalYear(String(now.getFullYear()));
                                setResidentModalMonth(String(now.getMonth() + 1));
                                setHistoryResident(r);
                              }}
                              className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer text-left"
                              title="View monthly rent & payment data"
                            >
                              {r.fullName}
                            </button>
                            <StatusBadge tone={r.status === 'active' ? 'success' : 'neutral'}>
                              {r.status}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {r.phone || '—'}
                            {r.aadhaarUrl && (
                              <button
                                type="button"
                                onClick={() => openProtectedFile(r.aadhaarUrl, r.aadhaarName || 'aadhaar.pdf').catch((err) => feedback.error(getApiError(err, 'Unable to open Aadhaar document')))}
                                className="text-blue-600 ml-2 underline cursor-pointer"
                              >
                                Aadhaar
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-semibold whitespace-nowrap">
                          {r.isFreeStay ? 'Free (Staff)' : `₹${Number(r.monthlyRent || 0).toLocaleString('en-IN')}`}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {r.isFreeStay && paymentDone === 0 ? (
                            <StatusBadge tone="neutral">Free</StatusBadge>
                          ) : paymentDone > 0 ? (
                            <StatusBadge tone="success">₹{paymentDone.toLocaleString('en-IN')}</StatusBadge>
                          ) : (
                            <span className="font-semibold text-slate-500 dark:text-slate-400">₹0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {paymentPending > 0 ? (
                            <StatusBadge tone="warning">Pending ₹{paymentPending.toLocaleString('en-IN')}</StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Cleared (₹0)</StatusBadge>
                          )}
                        </td>
                        <td className="py-3 px-3 font-semibold whitespace-nowrap">
                          {r.noDepositRequired ? 'No Deposit' : `₹${Number(r.securityDeposit || 0).toLocaleString('en-IN')}`}
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          ₹{Number(r.totalPaid || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPaymentModal(r)}
                              className="px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-100 cursor-pointer"
                            >
                              + Payment
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResidentModalYear(String(now.getFullYear()));
                                setResidentModalMonth(String(now.getMonth() + 1));
                                setHistoryResident(r);
                              }}
                              className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-200 cursor-pointer"
                            >
                              Monthly
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleResidentStatus(r)}
                              className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-200 cursor-pointer"
                            >
                              {r.status === 'active' ? 'Vacate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteResident(r)}
                              className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Register New Resident Modal */}
        <Modal
          open={residentModalOpen}
          title="Register New Resident"
          onClose={() => setResidentModalOpen(false)}
          footer={
            <>
              <ToolbarButton onClick={() => setResidentModalOpen(false)}>Cancel</ToolbarButton>
              <ToolbarButton primary disabled={saving} onClick={handleRegisterResident}>
                {saving ? 'Saving…' : 'Register Resident'}
              </ToolbarButton>
            </>
          }
        >
          <form onSubmit={handleRegisterResident} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold">Full Name *</label>
                <input
                  value={residentForm.fullName}
                  onChange={(e) => setResidentForm({ ...residentForm, fullName: e.target.value })}
                  placeholder="e.g. John Doe"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Phone Number</label>
                <input
                  value={residentForm.phone}
                  onChange={(e) => setResidentForm({ ...residentForm, phone: e.target.value })}
                  placeholder="e.g. +91 9876543210"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div className="space-y-1.5">
                <label className="font-semibold">Monthly Rent (₹ INR)</label>
                <input
                  type="number"
                  disabled={residentForm.isFreeStay}
                  value={residentForm.isFreeStay ? '' : residentForm.monthlyRent}
                  onChange={(e) => setResidentForm({ ...residentForm, monthlyRent: e.target.value })}
                  placeholder="e.g. 10000"
                  className={inputCls}
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={residentForm.isFreeStay}
                    onChange={(e) => setResidentForm({ ...residentForm, isFreeStay: e.target.checked })}
                  />
                  Free (Cook / Staff)
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold">Security Deposit (₹ INR)</label>
                <input
                  type="number"
                  disabled={residentForm.noDepositRequired}
                  value={residentForm.noDepositRequired ? '' : residentForm.securityDeposit}
                  onChange={(e) => setResidentForm({ ...residentForm, securityDeposit: e.target.value })}
                  placeholder="e.g. 15000"
                  className={inputCls}
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={residentForm.noDepositRequired}
                    onChange={(e) => setResidentForm({ ...residentForm, noDepositRequired: e.target.checked })}
                  />
                  No Deposit Required
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Emergency Contact (Optional)</label>
              <input
                value={residentForm.emergencyContact}
                onChange={(e) => setResidentForm({ ...residentForm, emergencyContact: e.target.value })}
                placeholder="Name & Phone Number"
                className={inputCls}
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Aadhaar Card (PDF, Docs, Images → PDF)</label>
              <input
                type="file"
                accept={DOCUMENT_FILE_ACCEPT}
                onChange={(e) => setResidentForm({ ...residentForm, aadhaar: e.target.files?.[0] || null })}
                className={inputCls}
              />
            </div>
          </form>
        </Modal>

        {/* Record PG Payment Modal */}
        <Modal
          open={paymentModalOpen}
          title="Record PG Payment (₹ INR)"
          onClose={() => setPaymentModalOpen(false)}
          footer={
            <>
              <ToolbarButton onClick={() => setPaymentModalOpen(false)}>Cancel</ToolbarButton>
              <ToolbarButton primary disabled={saving} onClick={handleRecordPayment}>
                {saving ? 'Saving…' : 'Record Payment'}
              </ToolbarButton>
            </>
          }
        >
          <form onSubmit={handleRecordPayment} className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <label className="font-semibold">Select Resident *</label>
              <select
                value={paymentForm.residentId}
                onChange={(e) => {
                  const r = pgResidents.find((item) => item._id === e.target.value);
                  let nextAmt = paymentForm.amount;
                  if (r) {
                    if (paymentForm.paymentType === 'Security Deposit') {
                      nextAmt = r.noDepositRequired ? '' : String(r.securityDeposit || '');
                    } else if (paymentForm.paymentType === 'Monthly Rent') {
                      nextAmt = r.isFreeStay ? '' : String(r.paymentPending || r.monthlyRent || '');
                    }
                  }
                  setPaymentForm({
                    ...paymentForm,
                    residentId: e.target.value,
                    amount: nextAmt,
                  });
                }}
                className={inputCls}
              >
                <option value="">Select Resident…</option>
                {pgResidents.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.fullName} · Rent: ₹{Number(r.monthlyRent || 0).toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold">Payment Type *</label>
                <select
                  value={paymentForm.paymentType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    const d = paymentForm.paymentDate ? new Date(`${paymentForm.paymentDate}T00:00:00Z`) : now;
                    const mLabel = `${MONTHS[Number.isNaN(d.getTime()) ? now.getMonth() : d.getUTCMonth()].slice(0, 3)} ${Number.isNaN(d.getTime()) ? now.getFullYear() : d.getUTCFullYear()}`;
                    let nextAmt = paymentForm.amount;
                    let nextDesc;
                    if (nextType === 'Monthly Rent') {
                      nextAmt = selectedPayResident && !selectedPayResident.isFreeStay
                        ? String(selectedPayResident.paymentPending || selectedPayResident.monthlyRent || '')
                        : '';
                      nextDesc = `Rent for ${mLabel}`;
                    } else if (nextType === 'Security Deposit') {
                      nextAmt = selectedPayResident && !selectedPayResident.noDepositRequired
                        ? String(selectedPayResident.securityDeposit || '')
                        : '';
                      nextDesc = 'Security Deposit';
                    } else {
                      nextDesc = '';
                    }
                    setPaymentForm({
                      ...paymentForm,
                      paymentType: nextType,
                      amount: nextAmt,
                      periodDescription: nextDesc,
                    });
                  }}
                  className={inputCls}
                >
                  <option value="Monthly Rent">Monthly Rent</option>
                  <option value="Security Deposit">Security Deposit</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Payment Date *</label>
                <input
                  type="date"
                  value={paymentForm.paymentDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    let nextDesc = paymentForm.periodDescription;
                    if (paymentForm.paymentType === 'Monthly Rent' && nextDate) {
                      const d = new Date(`${nextDate}T00:00:00Z`);
                      if (!Number.isNaN(d.getTime())) {
                        nextDesc = `Rent for ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
                      }
                    }
                    setPaymentForm({ ...paymentForm, paymentDate: nextDate, periodDescription: nextDesc });
                  }}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold">Amount (₹ INR) *</label>
              <input
                type="number"
                min="0"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                placeholder="e.g. 10000"
                className={inputCls}
              />
              {paymentForm.paymentType === 'Monthly Rent' && selectedPayResident && !selectedPayResident.isFreeStay && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">
                    {selectedMonthLabel} Rent: <strong>₹{selectedMonthlyRentTarget.toLocaleString('en-IN')}</strong> · Paid: <strong className="text-emerald-600 dark:text-emerald-400">₹{selectedMonthRentPaidSoFar.toLocaleString('en-IN')}</strong>
                  </span>
                  <span className={projectedMonthPending > 0 ? 'font-bold text-amber-600 dark:text-amber-400' : 'font-bold text-emerald-600 dark:text-emerald-400'}>
                    {projectedMonthPending > 0 ? `Pending: ₹${projectedMonthPending.toLocaleString('en-IN')}` : 'Month Cleared'}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-semibold">For Month / Period Description</label>
              <input
                value={paymentForm.periodDescription}
                onChange={(e) => setPaymentForm({ ...paymentForm, periodDescription: e.target.value })}
                placeholder="Rent for Nov 2026"
                className={inputCls}
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Payment Method *</label>
              <select
                value={paymentForm.paymentMethod}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                className={inputCls}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Receipt Attachment (Optional)</label>
              <input
                type="file"
                accept={DOCUMENT_FILE_ACCEPT}
                onChange={(e) => setPaymentForm({ ...paymentForm, receipt: e.target.files?.[0] || null })}
                className={inputCls}
              />
            </div>
          </form>
        </Modal>

        {/* Resident Monthly Ledger Modal */}
        <Modal
          open={Boolean(historyResident)}
          title={historyResident ? `${historyResident.fullName} — Monthly Data` : ''}
          onClose={() => setHistoryResident(null)}
          footer={<ToolbarButton onClick={() => setHistoryResident(null)}>Close</ToolbarButton>}
        >
          {historyResident && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={residentModalYear}
                  onChange={(e) => setResidentModalYear(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
                    <option key={y} value={String(y)}>{y}</option>
                  ))}
                </select>
                <select
                  value={residentModalMonth}
                  onChange={(e) => setResidentModalMonth(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  <option value="">All Months</option>
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={String(idx + 1)}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Monthly Rent</div>
                  <div className="text-sm font-bold mt-0.5">
                    {historyResident.isFreeStay ? 'Free' : `₹${Number(historyResident.monthlyRent || 0).toLocaleString('en-IN')}`}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Payment Done</div>
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    ₹{residentMonthDone.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                  <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Payment Pending</div>
                  <div className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                    ₹{residentMonthPending.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Lifetime Paid</div>
                  <div className="text-sm font-bold mt-0.5">
                    ₹{Number(historyResident.totalPaid || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {residentMonthPayments.length === 0 ? (
                <EmptyState title="No payments in selected period" message="Try another month or record a new payment." />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {residentMonthPayments.map((p) => {
                    const isPending = p.paymentStatus === 'Pending';
                    return (
                      <div key={p._id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                            <span>₹{Number(p.amount || 0).toLocaleString('en-IN')} · {p.paymentType}</span>
                            <StatusBadge tone={isPending ? 'warning' : 'success'}>
                              {isPending ? 'Pending' : 'Done'}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {dateOnly(p.paymentDate)} · {p.paymentMethod}
                            {p.periodDescription ? ` · ${p.periodDescription}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentStatus(p)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              isPending
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300'
                            }`}
                          >
                            {isPending ? 'Mark Done' : 'Mark Pending'}
                          </button>
                          {p.receiptUrl && (
                            <button
                              type="button"
                              onClick={() => openProtectedFile(p.receiptUrl, p.receiptName || 'payment-receipt.pdf').catch((err) => feedback.error(getApiError(err, 'Unable to open receipt')))}
                              className="text-blue-600 underline cursor-pointer"
                            >
                              Receipt
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeletePayment(p)}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: CATEGORY HISTORY & TRANSACTION TYPES
  // ============================================================================
  if (isCategoryView || isTransactionTypeView) {
    const title = isCategoryView ? 'Category History' : 'Transaction Types';
    const streamLabel = STREAMS.find((s) => s.id === configStream)?.label || '';

    return (
      <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
        <PageHeader title={title} breadcrumbs={['Expense Management', title]} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div style={cardStyle} className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs p-4 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              {isCategoryView ? 'Create a new category' : 'Create new transaction type'}
            </h2>
            <form onSubmit={handleCreateConfig} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Name *</label>
                <input
                  value={configName}
                  onChange={(e) => setConfigName(e.target.value)}
                  placeholder={isCategoryView ? 'category name' : 'transaction type name'}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Type / Stream</label>
                <select
                  value={configStream}
                  onChange={(e) => setConfigStream(e.target.value)}
                  className={inputCls}
                >
                  {STREAMS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>

              <ToolbarButton primary icon={Plus} disabled={saving} onClick={handleCreateConfig}>
                {saving ? 'Saving…' : isCategoryView ? 'Create Category' : 'Create Transaction Type'}
              </ToolbarButton>
            </form>
          </div>

          <div style={cardStyle} className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isCategoryView ? 'Categories' : 'Transaction Types & Payment Methods'}
                </h2>
                <p className="text-xs text-slate-500">
                  Configured for {streamLabel} ({filteredConfigItems.length})
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={configSearch}
                  onChange={(e) => setConfigSearch(e.target.value)}
                  placeholder={isCategoryView ? 'Search categories...' : 'Search transaction types...'}
                  className={`${inputCls} pl-8`}
                />
              </div>
            </div>

            {filteredConfigItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No {isCategoryView ? 'categories' : 'transaction types'} found matching filter.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredConfigItems.map((item) => (
                  <div key={item._id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                    <div className="flex items-center gap-2.5">
                      <Layers size={14} className="text-blue-600" />
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteConfig(item)}
                      className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: EXPENSE LEDGER (Vahlay Consulting / Pg Expense / Other Expense)
  // ============================================================================
  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      <PageHeader
        title={activeStream.label}
        breadcrumbs={['Expense Management', activeStream.label]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeStream.id === 'pg_expense' && (
              <ToolbarButton
                primary
                icon={Building2}
                onClick={() => navigate('/expense-management?section=pg-rent-deposits')}
              >
                PG Rent &amp; Deposits
              </ToolbarButton>
            )}
            <ToolbarButton icon={Download} onClick={handleExportExpenses}>Export CSV</ToolbarButton>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Record / Edit Expense */}
        <div style={cardStyle} className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt size={16} className="text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingExpenseId ? 'Edit Expense' : 'Record New Expense'}
              </h2>
            </div>
            {editingExpenseId ? (
              <button
                type="button"
                onClick={resetExpenseForm}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            ) : (
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 truncate">
                {activeStream.label}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveExpense} className="p-4 space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold">Date *</label>
                <input
                  type="date"
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold">Category *</label>
                  {categories.length === 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/expense-management?section=category-history')}
                      className="text-[10px] text-blue-600 hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  )}
                </div>
                <select
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select Category…</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold">Card / Method *</label>
                  {transactionTypes.length === 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/expense-management?section=transaction-types')}
                      className="text-[10px] text-blue-600 hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  )}
                </div>
                <select
                  value={expenseForm.transactionType}
                  onChange={(e) => setExpenseForm({ ...expenseForm, transactionType: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select Method…</option>
                  {transactionTypes.map((t) => (
                    <option key={t._id} value={t.name}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold">Amount *</label>
                  <div className="inline-flex rounded overflow-hidden border border-slate-200 dark:border-slate-700">
                    {['INR', 'USD'].map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setExpenseForm({ ...expenseForm, currency: cur })}
                        className={`px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                          expenseForm.currency === cur
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {cur === 'INR' ? '₹ INR' : '$ USD'}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  placeholder="0.00"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Resident / User (Optional)</label>
              <select
                value={expenseForm.userId}
                onChange={(e) => setExpenseForm({ ...expenseForm, userId: e.target.value })}
                className={inputCls}
              >
                <option value="">Company / General</option>
                {pgResidents.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.fullName}{r.phone ? ` (${r.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold">Description</label>
              <input
                value={expenseForm.description}
                onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                placeholder="e.g. Monthly server fees, office supplies"
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold">Notes (Optional)</label>
                <input
                  value={expenseForm.notes}
                  onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                  placeholder="Invoice ID, notes"
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold">Receipt (Optional)</label>
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 cursor-pointer hover:border-blue-500 truncate">
                  <Paperclip size={13} />
                  <span className="truncate">{expenseForm.receipt ? expenseForm.receipt.name : 'Attach file'}</span>
                  <input
                    type="file"
                    accept={DOCUMENT_FILE_ACCEPT}
                    className="hidden"
                    onChange={(e) => setExpenseForm({ ...expenseForm, receipt: e.target.files?.[0] || null })}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} />
              {saving ? 'Saving…' : editingExpenseId ? 'Update Expense' : 'Record New Expense'}
            </button>
          </form>
        </div>

        {/* Right: Filters, Totals, Transactions */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
          <div style={cardStyle} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>

              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <option value="">All Months</option>
                {MONTHS.map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>{m}</option>
                ))}
              </select>
            </div>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, description, notes..."
                className={`${inputCls} pl-8`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <MetricCard
              label="TOTAL SPEND"
              value={
                summary.totalInr > 0 && summary.totalUsd > 0
                  ? `${formatCurrency(summary.totalInr, 'INR')} · ${formatCurrency(summary.totalUsd, 'USD')}`
                  : summary.totalUsd > 0
                    ? formatCurrency(summary.totalUsd, 'USD')
                    : formatCurrency(summary.totalInr, 'INR')
              }
              icon={IndianRupee}
            />
            <MetricCard
              label="TRANSACTIONS"
              value={summary.count}
              icon={FileText}
            />
          </div>

          <div style={cardStyle} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Recorded Transactions ({expenses.length})
              </h3>
              <ToolbarButton icon={RefreshCw} onClick={loadData}>Refresh</ToolbarButton>
            </div>

            {expenses.length === 0 ? (
              <EmptyState
                title="No expenses found matching current filters."
                message="Use the form on the left to record a new transaction."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-400">
                      <th className="py-2.5 px-3.5">Date</th>
                      <th className="py-2.5 px-3">User</th>
                      <th className="py-2.5 px-3">Transaction</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Amount</th>
                      <th className="py-2.5 px-3">Proof</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3">Comments</th>
                      <th className="py-2.5 px-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {expenses.map((item) => {
                      const rId = item.resident?._id || item.resident;
                      const uId = item.user?._id || item.user;
                      const uName = item.resident?.fullName || item.user?.name || item.userName;
                      return (
                        <tr
                          key={item._id}
                          onClick={() =>
                            openUserMonthlyModal(
                              rId || uId || 'company',
                              uName || (activeStream.id === 'pg_expense' ? 'General / PG Common' : 'Company / General'),
                              Boolean(rId)
                            )
                          }
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                          title="Click to view monthly expense ledger"
                        >
                          <td className="py-2.5 px-3.5 font-medium whitespace-nowrap">
                            {dateOnly(item.date)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                              {uName || (activeStream.id === 'pg_expense' ? 'PG Common' : 'Company')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{item.transactionType}</td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">{item.category}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatCurrency(item.amount, item.currency)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {item.receiptUrl ? (
                              <button
                                type="button"
                                onClick={() => openProtectedFile(item.receiptUrl, item.receiptName || 'receipt.pdf').catch((err) => feedback.error(getApiError(err, 'Unable to open receipt')))}
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline cursor-pointer"
                              >
                                View <ExternalLink size={11} />
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 max-w-[160px] truncate">{item.description || '—'}</td>
                          <td className="py-2.5 px-3 max-w-[140px] truncate text-slate-500">{item.notes || '—'}</td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditExpense(item)}
                                className="p-1.5 rounded text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                                title="Edit expense"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(item)}
                                className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                                title="Delete expense"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpenseManagement;
