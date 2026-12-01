import { useEffect, useState } from 'react';
import {
  Clock,
  Download,
  Fingerprint,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { downloadCsv } from '../lib/export';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetricCard,
  PageHeader,
  Pagination,
  StatusBadge,
  TableShell,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const formatDdMmYyyyTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy}, ${hh}:${min}`;
};

const isValidPickerDate = (val) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(val || ''))) return false;
  const year = Number(val.slice(0, 4));
  return year >= 2000 && year <= 2100;
};

const actionTone = (action = '') => {
  if (action.includes('login') || action.includes('auth')) return 'info';
  if (action.includes('punch') || action.includes('attendance')) return 'success';
  if (action.includes('delete') || action.includes('reject')) return 'danger';
  if (action.includes('update') || action.includes('edit')) return 'warning';
  return 'neutral';
};

const AuditLogs = () => {
  const [state, setState] = useState({ items: [], pagination: null, loading: true, error: '' });
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');

  const load = async () => {
    setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      const params = new URLSearchParams({ page: String(page), limit: '50' });
      if (isValidPickerDate(from)) params.set('from', from);
      if (isValidPickerDate(to)) params.set('to', to);
      if (search.trim()) params.set('search', search.trim());
      const { data } = await api.get(`/api/audit-logs?${params.toString()}`);
      setState({ items: asArray(data), pagination: data.pagination, loading: false, error: '' });
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: getApiError(error, 'Audit logs could not be loaded'),
      }));
    }
  };

  useEffect(() => {
    load();
  }, [page, from, to, search]);

  const resetFilters = () => {
    setFrom('');
    setTo('');
    setSearch('');
    setPage(1);
  };

  if (state.loading && state.items.length === 0) return <LoadingState label="Loading audit trail…" />;
  if (state.error && state.items.length === 0) return <ErrorState message={state.error} retry={load} />;

  const authEventsCount = state.items.filter((item) => String(item.action).includes('auth')).length;
  const attendanceEventsCount = state.items.filter((item) =>
    String(item.action).includes('attendance')
  ).length;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Header */}
      <PageHeader
        title="Audit Logs"
        breadcrumbs={['System & Config', 'Audit Logs']}
        actions={
          <>
            <ToolbarButton
              icon={Download}
              disabled={!state.items.length}
              onClick={() => downloadCsv('audit-trail.csv', state.items)}
            >
              Export CSV
            </ToolbarButton>
            <ToolbarButton primary icon={RefreshCw} onClick={load}>
              Refresh Logs
            </ToolbarButton>
          </>
        }
      />

      {/* 2. KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <MetricCard
          label="Total Logged Events"
          value={state.items.length}
          helper="Immutable security records"
          icon={ShieldCheck}
          tone="blue"
        />
        <MetricCard
          label="Authentication Events"
          value={authEventsCount}
          helper="Logins, logouts & password updates"
          icon={KeyRound}
          tone="purple"
        />
        <MetricCard
          label="Attendance Logs"
          value={attendanceEventsCount}
          helper="Punches & shift activities"
          icon={Clock}
          tone="green"
        />
        <MetricCard
          label="Tamper Protection"
          value="Enabled"
          helper="SHA-256 verified trail"
          icon={Fingerprint}
          tone="teal"
        />
      </div>

      {/* 3. Table */}
      <TableShell
        title="Security & System Activity"
        summary="Append-only audit record of sensitive and administrative workforce actions"
        toolbar={
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">From:</span>
              <input
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
                className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">To:</span>
              <input
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
                className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
              />
            </div>
            <div className="relative w-full sm:w-auto">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search action, target, req..."
                className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none w-full sm:w-52"
              />
            </div>
            {(from || to || search) && (
              <button
                type="button"
                onClick={resetFilters}
                className="border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
          </>
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="text-xs text-slate-500">
              Showing {state.items.length} live records
            </span>
            <Pagination
              page={state.pagination?.page || page}
              pages={state.pagination?.pages || 1}
              onPage={setPage}
            />
          </div>
        }
      >
        {state.items.length ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">TIMESTAMP</th>
                <th className="py-2.5 px-2.5">ACTOR</th>
                <th className="py-2.5 px-2.5">ACTION EVENT</th>
                <th className="py-2.5 px-2.5">TARGET</th>
                <th className="py-2.5 px-2.5">DETAILS & LOGGED CHANGES</th>
                <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">REQUEST ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {state.items.map((item) => (
                <tr key={item._id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 pl-4 sm:pl-5 pr-2.5 text-slate-600 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Clock size={13} className="text-slate-400" />
                      <span>{formatDdMmYyyyTime(item.createdAt)}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-2.5">
                    <strong className="block text-slate-900 font-bold leading-tight">
                      {item.actor?.name || 'System / Automated'}
                    </strong>
                    <span className="text-[11px] text-slate-400 block leading-tight mt-0.5">
                      {item.actor?.email || 'System daemon'}
                    </span>
                  </td>
                  <td className="py-2.5 px-2.5">
                    <StatusBadge tone={actionTone(item.action)}>
                      {item.action || 'system.event'}
                    </StatusBadge>
                  </td>
                  <td className="py-2.5 px-2.5">
                    <span className="font-semibold text-slate-800 block">
                      {item.entityType || item.entity || 'Entity'}
                    </span>
                    {item.changes?.targetUserName && (
                      <span className="text-[11px] text-slate-500 block truncate max-w-[130px]">
                        {item.changes.targetUserName}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2.5 max-w-[340px]">
                    {item.changes?.summary ? (
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-900 block text-xs leading-snug">
                          {item.changes.summary}
                        </span>
                        {item.changes.reason && (
                          <span className="text-[11px] text-slate-500 block">
                            Note: {item.changes.reason}
                          </span>
                        )}
                      </div>
                    ) : item.metadata?.summary ? (
                      <span className="text-slate-800 text-xs font-medium block">
                        {item.metadata.summary}
                      </span>
                    ) : item.changes?.status ? (
                      <span className="text-slate-700 text-xs">
                        Status: <strong className="text-slate-900">{item.changes.status}</strong>
                      </span>
                    ) : item.changes ? (
                      <span className="text-slate-600 text-[11px] block truncate max-w-[280px]" title={JSON.stringify(item.changes)}>
                        {JSON.stringify(item.changes)}
                      </span>
                    ) : (
                      <span className="text-slate-400 font-mono text-[11px]">—</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200/60 font-mono text-[10px] text-slate-500 select-all">
                      {String(item.requestId || '—').slice(0, 18)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            title="No audit events recorded"
            message="Administrative and security actions will be logged here automatically."
          />
        )}
      </TableShell>
    </div>
  );
};

export default AuditLogs;
