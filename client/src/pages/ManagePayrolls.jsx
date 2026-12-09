import { useEffect, useMemo, useState, Fragment } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileSpreadsheet,
  Mail,
  Play,
  Printer,
  Sparkles,
  Trash2,
  Wallet,
  WalletCards,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { downloadExcel } from '../lib/export';
import { feedback } from '../lib/feedback';
import SalarySlipModal from '../components/SalarySlipModal';
import { MONTH_NAMES } from '../utils/payrollUtils';
import {
  EmptyState,
  ErrorState,
  formatCurrency,
  formatDate,
  formatNumber,
  LoadingState,
  MetricCard,
  Modal,
  PageHeader,
  SearchInput,
  SortableHeader,
  sortTableRows,
  StatusBadge,
  TABLE_HEAD_ROW_CLASS,
  TableShell,
  ToolbarButton,
  useTableSort,
} from '../components/ui/EnterpriseUI';

const currentYearStr = () => String(new Date().getFullYear());

const ManagePayrolls = () => {
  const [records, setRecords] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [empFilter, setEmpFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [yearFilter, setYearFilter] = useState(currentYearStr());
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const { sortConfig, onSort } = useTableSort('generated', 'desc');
  const [selected, setSelected] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [slipRecord, setSlipRecord] = useState(null);
  const [emailingId, setEmailingId] = useState(null);
  const [edit, setEdit] = useState({
    paymentStatus: 'unpaid',
    paymentMethod: 'bank_transfer',
    referenceNumber: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (status) params.set('paymentStatus', status);
      if (empFilter) params.set('userId', empFilter);
      const [recordResponse, dashboardResponse, usersResponse] = await Promise.all([
        api.get(`/api/payroll?${params}`),
        api.get('/api/dashboard/payroll'),
        api.get('/api/users').catch(() => ({ data: [] })),
      ]);
      setRecords(asArray(recordResponse.data));
      setDashboard(dashboardResponse.data);
      setEmployees(asArray(usersResponse.data).filter((u) => u.isActive !== false && !u.deletedAt));
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to load payroll records'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status, empFilter]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const base = records.filter((record) => {
      const [recYear, recMonthStr] = String(record.month || '').split('-');
      if (yearFilter.trim() && recYear !== yearFilter.trim()) return false;
      if (monthFilter !== '' && String(Number(recMonthStr) - 1) !== monthFilter) return false;
      if (!query) return true;
      return [record.user?.name, record.empNameOverride, record.user?.employeeId, record.user?.department].some((value) =>
        String(value || '').toLowerCase().includes(query)
      );
    });

    return sortTableRows(base, sortConfig, {
      employee: (r) => r.user?.name || r.empNameOverride || '',
      period: (r) => r.month || '',
      gross: (r) => Number(r.grossSalary || 0),
      deductions: (r) => Number(r.totalDeductions || 0),
      netPay: (r) => Number(r.netSalary || 0),
      payment: (r) => r.paymentStatus || '',
      generated: (r) => (r.createdAt ? new Date(r.createdAt).getTime() : 0),
    });
  }, [records, search, yearFilter, monthFilter, sortConfig]);

  const activeRunMonth = useMemo(() => {
    const y = yearFilter.trim() || currentYearStr();
    const mIdx = monthFilter !== '' ? Number(monthFilter) : new Date().getMonth();
    return `${y}-${String(mIdx + 1).padStart(2, '0')}`;
  }, [yearFilter, monthFilter]);

  const generate = async () => {
    const accepted = await feedback.confirm(
      `Generate payroll calculations for ${activeRunMonth} across active employees (50/10/20/10/5/5 CTC split & LOP proration for approved unpaid leaves)?`,
      {
        title: 'Run Payroll',
        confirmLabel: 'Generate',
        tone: 'warning',
      }
    );
    if (!accepted) return;
    try {
      const { data } = await api.post('/api/payroll/generate', {
        month: activeRunMonth,
        applyApprovedLeaves: true,
      });
      feedback.success(data.message || `Payroll generated for ${activeRunMonth}`);
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to generate payroll'));
    }
  };

  const openEdit = (record) => {
    setSelected(record);
    setEdit({
      paymentStatus: record.paymentStatus,
      paymentMethod: record.paymentMethod,
      referenceNumber: record.referenceNumber || '',
    });
  };

  const save = async () => {
    const accepted = await feedback.confirm('Do you want to update this payroll status?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    setSubmitting(true);
    try {
      await api.put(`/api/payroll/${selected._id}`, edit);
      feedback.success('Payroll status updated');
      setSelected(null);
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to update payroll'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmail = async (record) => {
    const accepted = await feedback.confirm(
      `Do you want to send the salary slip email to ${record.user?.email || record.user?.name}?`,
      { title: 'Confirm Action', confirmLabel: 'Yes', cancelLabel: 'No', tone: 'warning' }
    );
    if (!accepted) return;
    setEmailingId(record._id);
    try {
      await api.post(`/api/payroll/${record._id}/email`);
      feedback.success(`Salary slip emailed to ${record.user?.email || record.user?.name}`);
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to send salary slip email'));
    } finally {
      setEmailingId(null);
    }
  };

  const handleDelete = async (record) => {
    const confirmed = await feedback.confirm(
      `Delete saved salary slip for ${record.empNameOverride || record.user?.name} (${record.month})?`,
      { title: 'Delete Salary Slip', confirmLabel: 'Delete', tone: 'danger' }
    );
    if (!confirmed) return;
    try {
      await api.delete(`/api/payroll/${record._id}`);
      feedback.success('Salary slip removed');
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to delete salary slip'));
    }
  };

  const handleExportExcel = () => {
    if (!filtered.length) {
      feedback.warning('No salary slips match the current filters.');
      return;
    }
    const rows = filtered.map((r) => {
      const da = Number(r.allowances?.da || 0);
      const hra = Number(r.allowances?.housing || 0);
      const conveyance = Number(r.allowances?.conveyance || 0);
      const medical = Number(r.allowances?.medical || 0);
      const special = Number(r.allowances?.special || 0);
      const gross = r.grossSalary || ((r.baseSalary || 0) + da + hra + conveyance + medical + special);
      const pf = Number(r.deductions?.pf || 0);
      const pt = Number(r.deductions?.pt || 0);
      const tds = Number(r.deductions?.tax || 0);
      const advance = Number(r.deductions?.advance || 0);
      const deductionsTotal = pf + pt + tds + advance;
      return {
        'Employee Name': r.empNameOverride || r.user?.name || '',
        Email: r.user?.email || '',
        Designation: r.empDesignationOverride || r.user?.designation || '',
        'Office Location': r.empOfficeLocation || r.user?.officeLocation || '',
        PAN: r.empPan || r.user?.pan || '',
        Period: r.month,
        'Basic Payment': r.baseSalary || 0,
        DA: da,
        HRA: hra,
        Conveyance: conveyance,
        Medical: medical,
        'Night / Special': special,
        'Total Gross': gross,
        PF: pf,
        PT: pt,
        TDS: tds,
        Advance: advance,
        'Total Deductions': deductionsTotal,
        'Net Pay': r.netSalary || 0,
        'Net Pay Words': r.netPayInWords || '',
        'Salary Days': r.attendance?.salaryDays ?? 30,
        'Days Present': r.attendance?.presentDays ?? 30,
        'LOP Days': r.attendance?.lopDays ?? 0,
        'Email Status': r.emailed ? 'Emailed' : 'Not Emailed',
        'Generated Date': r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '',
      };
    });
    downloadExcel(`payroll-slips-${yearFilter || 'all'}.xml`, rows);
  };

  if (loading) return <LoadingState label="Loading payroll records…" />;
  if (error) return <ErrorState message={error} retry={load} />;

  const overview = dashboard?.overview || {};

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      <PageHeader
        title="Payroll & Slip Archive"
        breadcrumbs={['Finance & Payroll', 'Payroll & Slip Archive']}
        actions={
          <>
            <ToolbarButton icon={FileSpreadsheet} onClick={handleExportExcel}>
              Export Excel
            </ToolbarButton>
            <ToolbarButton primary icon={Play} onClick={generate}>
              Run Payroll ({activeRunMonth})
            </ToolbarButton>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <MetricCard
          label="Gross Disbursement"
          value={formatCurrency(overview.gross || 0)}
          helper={`Active Filter: ${yearFilter || 'All Years'}`}
          icon={WalletCards}
          tone="blue"
        />
        <MetricCard
          label="Net Payable"
          value={formatCurrency(overview.net || 0)}
          helper={`${formatNumber(overview.count || filtered.length)} statements`}
          icon={CreditCard}
          tone="green"
        />
        <MetricCard
          label="Statutory Deductions"
          value={formatCurrency(overview.deductions || 0)}
          helper="Taxes, PF, and deductions"
          icon={Wallet}
          tone="amber"
        />
        <MetricCard
          label="Average Net Salary"
          value={formatCurrency(overview.average || 0)}
          helper="Per employee average"
          icon={WalletCards}
          tone="purple"
        />
      </div>

      <TableShell
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>Generated Salary Slip Archive</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] font-bold">
              <Sparkles size={9} /> Updated · 6 Earnings · PF/PT/TDS/Advance
            </span>
          </span>
        }
        summary={`${filtered.length} matching salary slips`}
        toolbar={
          <>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search name, ID, or department…"
            />
            <select
              className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
            >
              <option value="">All Employees</option>
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>{emp.name}</option>
              ))}
            </select>
            <select
              className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
            >
              <option value="">All Months</option>
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={String(i)}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-20 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono"
            />
            <select
              className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="processing">Processing</option>
              <option value="paid">Paid</option>
            </select>
          </>
        }
        footer={<span>Showing {filtered.length} entries</span>}
      >
        {filtered.length ? (
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className={TABLE_HEAD_ROW_CLASS}>
                <SortableHeader label="Employee" sortKey="employee" sortConfig={sortConfig} onSort={onSort} className="py-2.5 pl-4 sm:pl-5 pr-2.5" />
                <SortableHeader label="Period" sortKey="period" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <SortableHeader label="Gross" sortKey="gross" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <SortableHeader label="Deductions" sortKey="deductions" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <SortableHeader label="Net Pay" sortKey="netPay" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <th className="py-2.5 px-2.5">EMAIL</th>
                <SortableHeader label="Payment" sortKey="payment" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <SortableHeader label="Generated" sortKey="generated" sortConfig={sortConfig} onSort={onSort} className="py-2.5 px-2.5" />
                <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((record) => {
                const allowances = Object.values(record.allowances || {}).reduce(
                  (sum, value) => sum + Number(value || 0),
                  0
                );
                const deductions = Object.values(record.deductions || {}).reduce(
                  (sum, value) => sum + Number(value || 0),
                  0
                );
                const gross = record.grossSalary || ((record.baseSalary || 0) + allowances);
                const hasLop = Number(record.attendance?.lopDays || 0) > 0;
                const isExpanded = expandedId === record._id;
                return (
                  <Fragment key={record._id}>
                    <tr
                      onClick={() => setSlipRecord(record)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <strong className="block text-slate-900 dark:text-white font-bold leading-tight">
                              {record.empNameOverride || record.user?.name}
                            </strong>
                            {hasLop && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-bold">
                                LOP {record.attendance.lopDays}d
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 block leading-tight mt-0.5">
                            {record.user?.employeeId} · {record.empOfficeLocation || record.user?.department || 'General'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 font-semibold text-slate-700 dark:text-slate-200">{record.month}</td>
                      <td className="py-2.5 px-2.5 font-mono text-slate-700">{formatCurrency(gross)}</td>
                      <td className="py-2.5 px-2.5 font-mono text-rose-600 font-medium">-{formatCurrency(deductions)}</td>
                      <td className="py-2.5 px-2.5 font-mono font-bold text-emerald-700">{formatCurrency(record.netSalary)}</td>
                      <td className="py-2.5 px-2.5">
                        <StatusBadge tone={record.emailed ? 'success' : 'neutral'}>
                          {record.emailed ? 'Emailed' : 'Not Emailed'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-2.5">
                        <StatusBadge
                          tone={
                            record.paymentStatus === 'paid'
                              ? 'success'
                              : record.paymentStatus === 'processing'
                              ? 'warning'
                              : 'danger'
                          }
                        >
                          {record.paymentStatus === 'unpaid' ? 'Pending' : record.paymentStatus === 'paid' ? 'Paid' : 'Processing'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-500 whitespace-nowrap">
                        {formatDate(record.createdAt || record.paymentDate)}
                      </td>
                      <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSlipRecord(record)}
                            title="View / Print Slip"
                            className="p-1.5 rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                          >
                            <Printer size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={emailingId === record._id}
                            onClick={() => handleResendEmail(record)}
                            title="Email Slip"
                            className="p-1.5 rounded-lg border border-slate-200 text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <Mail size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(record)}
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Status
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : record._id)}
                            title="Toggle Breakdown"
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(record)}
                            title="Delete Slip"
                            className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/60">
                        <td colSpan={9} className="py-4 px-6">
                          <div className="bg-white p-4 rounded-xl border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-600">
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block mb-2">
                                Earnings Breakdown (6 Core Components)
                              </span>
                              <div className="flex justify-between"><span>Basic Payment:</span><strong>{formatCurrency(record.baseSalary)}</strong></div>
                              <div className="flex justify-between"><span>Dearness Allowance (DA):</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.da || 0)}</strong></div>
                              <div className="flex justify-between"><span>House Rent Allowance (HRA):</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.housing || 0)}</strong></div>
                              <div className="flex justify-between"><span>Conveyance Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.conveyance || 0)}</strong></div>
                              <div className="flex justify-between"><span>Medical Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.medical || 0)}</strong></div>
                              <div className="flex justify-between"><span>Night / Special Allowance:</span><strong className="text-emerald-600">+{formatCurrency(record.allowances?.special || 0)}</strong></div>
                            </div>
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block mb-2">
                                Deductions &amp; Advance Breakdown
                              </span>
                              <div className="flex justify-between"><span>Contribution to PF:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.pf || 0)}</strong></div>
                              <div className="flex justify-between"><span>Profession Tax (PT):</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.pt || 0)}</strong></div>
                              <div className="flex justify-between"><span>TDS / Income Tax:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.tax || 0)}</strong></div>
                              <div className="flex justify-between"><span>Salary Advance Adjusted:</span><strong className="text-rose-600">−{formatCurrency(record.deductions?.advance || 0)}</strong></div>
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
            title="No salary slips found matching your filters."
            message="Adjust filters or run payroll for the selected period."
          />
        )}
      </TableShell>

      <Modal
        open={Boolean(selected)}
        title="Update Payroll Disbursement"
        subtitle={selected?.empNameOverride || selected?.user?.name}
        onClose={() => setSelected(null)}
        footer={
          <>
            <ToolbarButton onClick={() => setSelected(null)}>Cancel</ToolbarButton>
            <ToolbarButton primary disabled={submitting} onClick={save}>
              {submitting ? 'Saving…' : 'Save Changes'}
            </ToolbarButton>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Payment Status</label>
            <select
              value={edit.paymentStatus}
              onChange={(e) => setEdit({ ...edit, paymentStatus: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800"
            >
              <option value="unpaid">Unpaid</option>
              <option value="processing">Processing</option>
              <option value="paid">Paid</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Payment Method</label>
            <select
              value={edit.paymentMethod}
              onChange={(e) => setEdit({ ...edit, paymentMethod: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800"
            >
              <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
              <option value="cash">Direct Cash</option>
              <option value="check">Cheque</option>
              <option value="other">Other Method</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Reference Number</label>
            <input
              value={edit.referenceNumber}
              onChange={(e) => setEdit({ ...edit, referenceNumber: e.target.value })}
              placeholder="Transaction or cheque reference"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800"
            />
          </div>
        </div>
      </Modal>

      {slipRecord && (
        <SalarySlipModal
          open={Boolean(slipRecord)}
          onClose={() => setSlipRecord(null)}
          employee={slipRecord.user || { name: 'Employee' }}
          employees={employees}
          onSaved={load}
          structure={{
            payrollId: slipRecord._id,
            alreadyProrated: true,
            monthlyCtc: slipRecord.monthlyCtc,
            ctcType: slipRecord.ctcType || 'monthly',
            ctcSource: slipRecord.ctcSource || 'structure',
            unprorated: slipRecord.unprorated,
            prorateFactor: slipRecord.prorateFactor ?? 1,
            month: slipRecord.month,
            empPan: slipRecord.empPan || slipRecord.user?.pan,
            empNameOverride: slipRecord.empNameOverride,
            empDesignationOverride: slipRecord.empDesignationOverride,
            empOfficeLocation: slipRecord.empOfficeLocation || slipRecord.user?.officeLocation,
            attendance: slipRecord.attendance,
            baseSalary: slipRecord.baseSalary || 0,
            da: slipRecord.allowances?.da || 0,
            hra: slipRecord.allowances?.housing || 0,
            conveyance: slipRecord.allowances?.conveyance || 0,
            medical: slipRecord.allowances?.medical || 0,
            special: slipRecord.allowances?.special || 0,
            pfDeduction: slipRecord.deductions?.pf || 0,
            ptDeduction: slipRecord.deductions?.pt || 0,
            taxDeduction: slipRecord.deductions?.tax || 0,
            advance: slipRecord.deductions?.advance || 0,
          }}
        />
      )}
    </div>
  );
};

export default ManagePayrolls;
