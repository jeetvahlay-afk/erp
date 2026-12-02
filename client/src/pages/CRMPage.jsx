import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Contact,
  Factory,
  HardHat,
  Headset,
  Layers3,
  Mail,
  MessageSquareText,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ADMIN_ROLES, hasPermission, hasRole } from '../lib/access';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  Avatar,
  EmptyState,
  ErrorState,
  formatCurrency,
  formatDate,
  MetricCard,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const INDUSTRIES = [
  { name: 'Construction & Architecture', short: 'Construction', icon: HardHat, tint: 'amber' },
  { name: 'Recruitment, Staffing & HR', short: 'Recruitment & HR', icon: Users, tint: 'violet' },
  { name: 'Manufacturing & Industrial', short: 'Manufacturing', icon: Factory, tint: 'blue' },
  { name: 'Sales Calling', short: 'Sales calling', icon: Headset, tint: 'emerald' },
];
const STAGES = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];
const OPEN_STAGES = ['New', 'Qualified', 'Proposal', 'Negotiation'];
const SOURCES = ['Direct', 'Referral', 'Website', 'Cold call', 'LinkedIn', 'Trade show', 'Other'];
const OUTCOMES = [
  ['connected', 'Connected'],
  ['no-answer', 'No answer'],
  ['voicemail', 'Voicemail left'],
  ['follow-up', 'Follow-up needed'],
];
const EMPTY_FORM = {
  company: '',
  contactName: '',
  email: '',
  phone: '',
  industry: INDUSTRIES[0].name,
  source: 'Direct',
  stage: 'New',
  priority: 'Medium',
  expectedValue: '',
  nextFollowUpAt: '',
  assignedTo: '',
  notes: '',
};
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300';

const localInputDate = (date) => {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const formatActivityType = (type) => ({
  call: 'Phone call',
  email: 'Email',
  meeting: 'Meeting',
  note: 'Note',
}[type] || 'Activity');

const getStageTone = (stage) => {
  if (stage === 'Won') return 'success';
  if (stage === 'Lost') return 'danger';
  if (stage === 'Proposal' || stage === 'Negotiation') return 'warning';
  return 'info';
};

const CRMPage = () => {
  const { user } = useAuth();
  const isManager = hasRole(user, ADMIN_ROLES) || hasPermission(user, ['crm.manage']);
  const canWrite = hasRole(user, ADMIN_ROLES) || hasPermission(user, ['crm.create', 'crm.write', 'crm.manage']);
  const [leads, setLeads] = useState([]);
  const [team, setTeam] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [industry, setIndustry] = useState('');
  const [stage, setStage] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const [leadForm, setLeadForm] = useState(EMPTY_FORM);
  const [selectedLead, setSelectedLead] = useState(null);
  const [leadDetails, setLeadDetails] = useState({});
  const [savingDetails, setSavingDetails] = useState(false);
  const [activity, setActivity] = useState({ type: 'call', body: '', outcome: 'connected', durationMinutes: '' });
  const [savingActivity, setSavingActivity] = useState(false);

  const loadCRM = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: '12' });
    if (industry) params.set('industry', industry);
    if (stage) params.set('stage', stage);
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    const statsParams = new URLSearchParams();
    if (industry) statsParams.set('industry', industry);

    try {
      const requests = [
        api.get(`/api/crm?${params}`),
        api.get(`/api/crm/stats${statsParams.size ? `?${statsParams}` : ''}`),
      ];
      if (isManager) requests.push(api.get('/api/crm/team'));
      const [leadResponse, statsResponse, teamResponse] = await Promise.all(requests);
      setLeads(asArray(leadResponse.data));
      setPagination(leadResponse.data?.pagination || { page: 1, total: 0, totalPages: 0 });
      setStats(statsResponse.data || null);
      setTeam(isManager ? asArray(teamResponse.data) : []);
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to load the CRM workspace.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, industry, isManager, page, stage]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    loadCRM();
  }, [loadCRM]);

  const teamPerformance = useMemo(() => {
    const byId = new Map((stats?.byOwner || []).map((row) => [String(row._id), row]));
    return team
      .map((member) => ({ ...member, performance: byId.get(String(member._id)) || {} }))
      .filter((member) => member.performance.total);
  }, [stats, team]);

  const updateForm = (field) => (event) => {
    setLeadForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const submitLead = async (event) => {
    event.preventDefault();
    setSavingLead(true);
    try {
      const payload = {
        ...leadForm,
        expectedValue: Number(leadForm.expectedValue || 0),
        nextFollowUpAt: leadForm.nextFollowUpAt
          ? new Date(leadForm.nextFollowUpAt).toISOString()
          : null,
      };
      if (isManager && !payload.assignedTo) delete payload.assignedTo;
      await api.post('/api/crm', payload);
      feedback.success('Lead added to your CRM.');
      setCreateOpen(false);
      setLeadForm(EMPTY_FORM);
      setIndustry('');
      setStage('');
      setPage(1);
      await loadCRM();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to create the lead.'));
    } finally {
      setSavingLead(false);
    }
  };

  const openLead = (lead) => {
    setSelectedLead(lead);
    setLeadDetails({
      company: lead.company || '',
      contactName: lead.contactName || '',
      email: lead.email || '',
      phone: lead.phone || '',
      industry: lead.industry || INDUSTRIES[0].name,
      source: lead.source || 'Direct',
      stage: lead.stage,
      priority: lead.priority,
      expectedValue: String(lead.expectedValue ?? ''),
      nextFollowUpAt: localInputDate(lead.nextFollowUpAt),
      assignedTo: lead.assignedTo?._id || lead.assignedTo || '',
      notes: lead.notes || '',
    });
    setActivity({ type: 'call', body: '', outcome: 'connected', durationMinutes: '' });
  };

  const saveLeadDetails = async (event) => {
    event.preventDefault();
    if (!selectedLead) return;
    setSavingDetails(true);
    try {
      const { assignedTo, ...details } = leadDetails;
      const existingOwner = String(selectedLead.assignedTo?._id || selectedLead.assignedTo || '');
      const payload = {
        ...details,
        expectedValue: Number(details.expectedValue || 0),
        nextFollowUpAt: details.nextFollowUpAt
          ? new Date(details.nextFollowUpAt).toISOString()
          : null,
      };
      if (isManager && assignedTo !== existingOwner) payload.assignedTo = assignedTo;
      await api.patch(`/api/crm/${selectedLead._id}`, payload);
      feedback.success('Lead updated.');
      setSelectedLead(null);
      await loadCRM();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to update this lead.'));
    } finally {
      setSavingDetails(false);
    }
  };

  const submitActivity = async (event) => {
    event.preventDefault();
    if (!selectedLead) return;
    setSavingActivity(true);
    try {
      const payload = { type: activity.type, body: activity.body };
      if (activity.type === 'call') {
        payload.outcome = activity.outcome;
        payload.durationMinutes = Number(activity.durationMinutes || 0);
      }
      const { data } = await api.post(`/api/crm/${selectedLead._id}/interactions`, payload);
      setSelectedLead(data);
      setActivity({ type: 'call', body: '', outcome: 'connected', durationMinutes: '' });
      feedback.success('Activity logged to the timeline.');
      await loadCRM();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to log this activity.'));
    } finally {
      setSavingActivity(false);
    }
  };

  const resetFilters = () => {
    setIndustry('');
    setStage('');
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  const metrics = stats || {};
  const hasFilters = industry || stage || search;

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-5 p-4 pb-10 text-slate-800 dark:text-slate-100 sm:p-6">
      <PageHeader
        title="Sales CRM"
        actions={canWrite && (
          <ToolbarButton primary icon={Plus} onClick={() => setCreateOpen(true)}>
            Add lead
          </ToolbarButton>
        )}
      >
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          One customer pipeline for every team, conversation, and opportunity.
        </p>
      </PageHeader>

      <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-5 text-white shadow-sm sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-32 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-36 right-1/4 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              ONE WORKSPACE. EVERY OPPORTUNITY.
            </div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Keep every customer moving forward.
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
              Track construction projects, staffing requirements, industrial accounts, and sales calls in one shared pipeline.
            </p>
          </div>
          <div className="relative z-10 flex flex-wrap gap-2 text-xs">
            {['Lead assignments', 'Sales pipeline', 'Calls & follow-ups'].map((feature) => (
              <span key={feature} className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-2 text-slate-200">
                {feature}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Open opportunities" value={metrics.open || 0} helper={`${metrics.total || 0} total leads`} icon={Layers3} tone="blue" />
        <MetricCard label="Pipeline value" value={formatCurrency(metrics.pipelineValue || 0)} helper="Active deals only" icon={CircleDollarSign} tone="purple" />
        <MetricCard label="Follow-ups today" value={metrics.dueToday || 0} helper={metrics.overdue ? `${metrics.overdue} overdue` : 'Nothing overdue'} icon={CalendarClock} tone={metrics.overdue ? 'red' : 'orange'} />
        <MetricCard label="Calls logged" value={metrics.calls || 0} helper="Across your workspace" icon={Phone} tone="green" />
      </div>

      <section aria-label="Filter by industry" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => { setIndustry(''); setPage(1); }}
          className={`group flex min-h-24 items-center gap-3 rounded-xl border p-3.5 text-left shadow-2xs transition sm:p-4 ${!industry ? 'border-blue-300 bg-blue-50/60 ring-1 ring-blue-100 dark:bg-blue-950/30' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827]'}`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Building2 size={19} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-slate-900 dark:text-white">All industries</span>
            <span className="mt-1 block text-xs text-slate-500">{metrics.total || 0} prospects</span>
          </span>
          {!industry && <Check size={15} className="ml-auto shrink-0 text-blue-600" />}
        </button>
        {INDUSTRIES.map(({ name, short, icon: Icon, tint }) => {
          const count = metrics.byIndustry?.find((item) => item._id === name)?.count || 0;
          const active = industry === name;
          const tones = {
            amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
            violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
            blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
            emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
          };
          return (
            <button
              key={name}
              type="button"
              onClick={() => { setIndustry(name); setPage(1); }}
              className={`group flex min-h-24 items-center gap-3 rounded-xl border p-3.5 text-left shadow-2xs transition sm:p-4 ${active ? 'border-blue-300 bg-blue-50/60 ring-1 ring-blue-100 dark:bg-blue-950/30' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827]'}`}
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tint]}`}><Icon size={19} /></span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white">{short}</span>
                <span className="mt-1 block text-xs text-slate-500">{count} {count === 1 ? 'prospect' : 'prospects'}</span>
              </span>
              {active && <Check size={15} className="ml-auto shrink-0 text-blue-600" />}
            </button>
          );
        })}
      </section>

      {industry && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Showing</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{industry}</span>
          <button type="button" onClick={() => { setIndustry(''); setPage(1); }} className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700">
            Clear industry <X size={12} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
        <Panel
          title="Opportunity pipeline"
          subtitle="Keep every lead moving through the right next step."
          action={<span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{metrics.open || 0} open</span>}
        >
          <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {OPEN_STAGES.map((stageName, index) => {
              const stageStats = metrics.byStage?.find((item) => item._id === stageName);
              const isSelected = stage === stageName;
              return (
                <button
                  type="button"
                  key={stageName}
                  onClick={() => { setStage(isSelected ? '' : stageName); setPage(1); }}
                  className={`group flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${isSelected ? 'border-blue-300 bg-blue-50 dark:bg-blue-950/30' : 'border-slate-100 bg-slate-50/70 hover:border-slate-200 dark:border-slate-800 dark:bg-slate-900/50'}`}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[10px] font-bold text-slate-500 shadow-2xs dark:bg-slate-800 dark:text-slate-300">{String(index + 1).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">{stageName}</span>
                    <span className="block text-[10px] text-slate-500">{stageStats?.count || 0} leads</span>
                  </span>
                  <ChevronDown size={12} className={`ml-auto shrink-0 text-slate-400 transition ${isSelected ? 'rotate-180' : ''}`} />
                </button>
              );
            })}
          </div>

          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <label className="relative min-w-0 flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                placeholder="Search company, contact, email or phone"
                aria-label="Search CRM leads"
                className={`${inputClass} pl-9`}
              />
            </label>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                Clear filters
              </button>
            )}
          </div>

          {error ? <ErrorState message={error} retry={loadCRM} /> : loading ? (
            <div className="space-y-3 py-2" role="status" aria-label="Loading CRM leads">
              {[0, 1, 2].map((item) => <div key={item} className="h-[88px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
            </div>
          ) : leads.length ? (
            <div className="space-y-2.5">
              {leads.map((lead) => {
                const overdue = lead.nextFollowUpAt
                  && new Date(lead.nextFollowUpAt).getTime() < new Date().setHours(0, 0, 0, 0)
                  && !['Won', 'Lost'].includes(lead.stage);
                return (
                  <button
                    type="button"
                    key={lead._id}
                    onClick={() => openLead(lead)}
                    className="group w-full rounded-xl border border-slate-100 bg-white p-3.5 text-left transition hover:border-blue-200 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 sm:p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        {INDUSTRIES.find((item) => item.name === lead.industry)?.icon
                          ? (() => {
                            const Icon = INDUSTRIES.find((item) => item.name === lead.industry).icon;
                            return <Icon size={19} />;
                          })()
                          : <Building2 size={19} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-blue-300">{lead.company}</span>
                          <StatusBadge tone={getStageTone(lead.stage)}>{lead.stage}</StatusBadge>
                        </span>
                        <span className="mt-1 block truncate text-xs text-slate-500">{lead.contactName}{lead.industry ? ` · ${lead.industry}` : ''}</span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{formatCurrency(lead.expectedValue || 0)}</span>
                        {lead.assignedTo && (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <Avatar user={lead.assignedTo} size="sm" />
                            <span className="max-w-24 truncate">{lead.assignedTo.name || 'Team member'}</span>
                          </span>
                        )}
                        {lead.nextFollowUpAt && (
                          <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>
                            <CalendarClock size={13} />
                            {formatDate(lead.nextFollowUpAt, { day: 'numeric', month: 'short' })}
                          </span>
                        )}
                        <ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-500" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title={hasFilters ? 'No matching leads' : 'Your pipeline starts here'}
              message={hasFilters ? 'Try adjusting your search or filters to find another opportunity.' : 'Add a prospect to start tracking conversations, opportunities, and follow-ups for this team.'}
              action={hasFilters
                ? <ToolbarButton onClick={resetFilters}>Clear filters</ToolbarButton>
                : canWrite && <ToolbarButton primary icon={Plus} onClick={() => setCreateOpen(true)}>Add your first lead</ToolbarButton>}
            />
          )}

          {!error && pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
              <span className="text-xs text-slate-500">
                Showing {(page - 1) * 12 + 1}–{Math.min(page * 12, pagination.total)} of {pagination.total}
              </span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300">Previous</button>
                <button type="button" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300">Next</button>
              </div>
            </div>
          )}
        </Panel>

        <div className="space-y-5">
          {isManager && (
            <Panel title="Team performance" subtitle="Open opportunities and closed wins across your team.">
              {teamPerformance.length ? (
                <div className="space-y-3">
                  {teamPerformance.slice(0, 7).map((member) => {
                    const winRate = member.performance.total
                      ? Math.round((member.performance.won / member.performance.total) * 100)
                      : 0;
                    return (
                      <div key={member._id} className="flex items-center gap-3">
                        <Avatar user={member} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{member.name}</span>
                            <span className="shrink-0 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{formatCurrency(member.performance.wonValue || 0)}</span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-500">
                            <span>{member.performance.open || 0} open</span>
                            <span>·</span>
                            <span>{member.performance.won || 0} won</span>
                            <div className="ml-auto h-1.5 w-14 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${winRate}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-slate-700">
                  <Users size={20} className="mx-auto text-slate-400" />
                  <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">No team opportunities yet</p>
                  <p className="mt-1 text-[11px] text-slate-500">Assign your first lead to get started.</p>
                </div>
              )}
            </Panel>
          )}

          <Panel title="Follow-ups & activity" subtitle="A quick snapshot of the next conversation.">
            <div className="mb-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                <span className="block text-[11px] text-slate-500">Due today</span>
                <strong className="mt-1 block text-lg font-bold text-slate-900 dark:text-white">{metrics.dueToday || 0}</strong>
              </div>
              <div className="rounded-xl bg-rose-50/70 p-3 dark:bg-rose-950/30">
                <span className="block text-[11px] text-rose-600 dark:text-rose-300">Overdue</span>
                <strong className="mt-1 block text-lg font-bold text-rose-700 dark:text-rose-300">{metrics.overdue || 0}</strong>
              </div>
            </div>
            {leads.some((lead) => lead.nextFollowUpAt && !['Won', 'Lost'].includes(lead.stage)) ? (
              <div className="space-y-2">
                {leads
                  .filter((lead) => lead.nextFollowUpAt && !['Won', 'Lost'].includes(lead.stage))
                  .slice(0, 4)
                  .map((lead) => (
                    <button key={lead._id} type="button" onClick={() => openLead(lead)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300"><Clock3 size={15} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{lead.company}</span>
                        <span className="mt-0.5 block text-[10px] text-slate-500">{lead.contactName}</span>
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-slate-500">{formatDate(lead.nextFollowUpAt, { day: 'numeric', month: 'short' })}</span>
                    </button>
                  ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-slate-700">
                <CalendarClock size={19} className="mx-auto text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">No upcoming follow-ups</p>
                <p className="mt-1 text-[11px] text-slate-500">Schedule a next step when you open a lead.</p>
              </div>
            )}
          </Panel>

          <Panel title="Closed-won revenue" subtitle="The value of opportunities your team has won.">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{formatCurrency(metrics.wonValue || 0)}</div>
                <div className="mt-1 text-xs text-slate-500">{metrics.byStage?.find((item) => item._id === 'Won')?.count || 0} deals closed</div>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300"><CircleDollarSign size={20} /></span>
            </div>
            <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800">
              <span className="flex items-center gap-1 font-semibold text-emerald-600"><ArrowUpRight size={13} /> Won</span>
              <span>is kept separate from your open pipeline.</span>
              <ArrowDownRight className="ml-auto text-slate-300" size={14} />
            </div>
          </Panel>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add a new lead"
        subtitle="Capture the customer, business area, and a clear next step."
        size="xl"
        footer={
          <>
            <ToolbarButton onClick={() => setCreateOpen(false)}>Cancel</ToolbarButton>
            <button type="submit" form="crm-create-lead" disabled={savingLead} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
              <Plus size={14} /> {savingLead ? 'Saving lead…' : 'Create lead'}
            </button>
          </>
        }
      >
        <form id="crm-create-lead" onSubmit={submitLead} className="space-y-5">
          <div className="rounded-xl bg-blue-50/70 p-3.5 dark:bg-blue-950/25">
            <label className={labelClass} htmlFor="crm-industry">Business sector *</label>
            <select id="crm-industry" required value={leadForm.industry} onChange={updateForm('industry')} className={inputClass}>
              {INDUSTRIES.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-500">Your sector helps keep the shared pipeline relevant to each team.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['company', 'Company / organization', 'Acme Infrastructure', 'text', true],
              ['contactName', 'Primary contact', 'Contact full name', 'text', true],
              ['email', 'Email address', 'name@company.com', 'email', false],
              ['phone', 'Phone number', '+91 98765 43210', 'tel', false],
            ].map(([field, label, placeholder, type, required]) => (
              <label key={field}>
                <span className={labelClass}>{label}{required ? ' *' : ''}</span>
                <input type={type} required={required} maxLength={field === 'company' ? 160 : field === 'contactName' ? 120 : field === 'email' ? 254 : 30} value={leadForm[field]} onChange={updateForm(field)} placeholder={placeholder} className={inputClass} />
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label>
              <span className={labelClass}>Lead source</span>
              <select value={leadForm.source} onChange={updateForm('source')} className={inputClass}>{SOURCES.map((source) => <option key={source}>{source}</option>)}</select>
            </label>
            <label>
              <span className={labelClass}>Starting stage</span>
              <select value={leadForm.stage} onChange={updateForm('stage')} className={inputClass}>{STAGES.map((value) => <option key={value}>{value}</option>)}</select>
            </label>
            <label>
              <span className={labelClass}>Priority</span>
              <select value={leadForm.priority} onChange={updateForm('priority')} className={inputClass}>{['Low', 'Medium', 'High'].map((value) => <option key={value}>{value}</option>)}</select>
            </label>
            <label>
              <span className={labelClass}>Estimated deal value (INR)</span>
              <input type="number" min="0" max="100000000000" step="1" value={leadForm.expectedValue} onChange={updateForm('expectedValue')} placeholder="0" className={inputClass} />
            </label>
            <label>
              <span className={labelClass}>Next follow-up</span>
              <input type="datetime-local" value={leadForm.nextFollowUpAt} onChange={updateForm('nextFollowUpAt')} className={inputClass} />
            </label>
            {isManager && (
              <label>
                <span className={labelClass}>Assign to team member</span>
                <select value={leadForm.assignedTo} onChange={updateForm('assignedTo')} className={inputClass}>
                  <option value="">Assign to me</option>
                  {team.map((member) => <option key={member._id} value={member._id}>{member.name}{member.department ? ` · ${member.department}` : ''}</option>)}
                </select>
              </label>
            )}
          </div>
          <label className="block">
            <span className={labelClass}>Initial notes</span>
            <textarea maxLength={3000} rows={3} value={leadForm.notes} onChange={updateForm('notes')} placeholder="Customer requirements, project details, or the reason for reaching out…" className={`${inputClass} resize-y`} />
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLead(null)}
        title={selectedLead?.company || 'Opportunity details'}
        subtitle={selectedLead ? `${selectedLead.contactName} · ${selectedLead.industry}` : ''}
        size="xl"
        footer={<ToolbarButton onClick={() => setSelectedLead(null)}>Close</ToolbarButton>}
      >
        {selectedLead && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={getStageTone(selectedLead.stage)}>{selectedLead.stage}</StatusBadge>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${selectedLead.priority === 'High' ? 'bg-rose-50 text-rose-700' : selectedLead.priority === 'Medium' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{selectedLead.priority} priority</span>
                <span className="text-xs font-semibold text-slate-500">{selectedLead.source}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">Estimated value</span>
                  <strong className="mt-1 block text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(selectedLead.expectedValue || 0)}</strong>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">Next follow-up</span>
                  <strong className="mt-1 block text-sm font-semibold text-slate-900 dark:text-white">{selectedLead.nextFollowUpAt ? formatDate(selectedLead.nextFollowUpAt, { hour: 'numeric', minute: '2-digit' }) : 'Not scheduled'}</strong>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">Customer contact</h3>
                <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Contact size={14} className="text-slate-400" />
                  {selectedLead.contactName}
                </div>
                {selectedLead.email && <a href={`mailto:${selectedLead.email}`} className="flex items-center gap-2.5 text-xs text-blue-700 hover:underline dark:text-blue-300"><Mail size={14} />{selectedLead.email}</a>}
                {selectedLead.phone && <a href={`tel:${selectedLead.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2.5 text-xs text-blue-700 hover:underline dark:text-blue-300"><Phone size={14} />{selectedLead.phone}</a>}
                {selectedLead.assignedTo && <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300"><Avatar user={selectedLead.assignedTo} size="sm" />Assigned to {selectedLead.assignedTo.name}</div>}
              </div>

              {canWrite && (
                <form onSubmit={saveLeadDetails} className="space-y-3 rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">Edit customer & opportunity</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="col-span-2">
                      <span className={labelClass}>Company / organization</span>
                      <input required maxLength={160} value={leadDetails.company || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, company: event.target.value }))} className={inputClass} />
                    </label>
                    <label>
                      <span className={labelClass}>Contact name</span>
                      <input required maxLength={120} value={leadDetails.contactName || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, contactName: event.target.value }))} className={inputClass} />
                    </label>
                    <label>
                      <span className={labelClass}>Business sector</span>
                      <select value={leadDetails.industry || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, industry: event.target.value }))} className={inputClass}>
                        {INDUSTRIES.map((sector) => <option key={sector.name} value={sector.name}>{sector.short}</option>)}
                      </select>
                    </label>
                    <label>
                      <span className={labelClass}>Email</span>
                      <input type="email" maxLength={254} value={leadDetails.email || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, email: event.target.value }))} className={inputClass} />
                    </label>
                    <label>
                      <span className={labelClass}>Phone</span>
                      <input type="tel" maxLength={30} value={leadDetails.phone || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, phone: event.target.value }))} className={inputClass} />
                    </label>
                    <label>
                      <span className={labelClass}>Lead source</span>
                      <select value={leadDetails.source || 'Direct'} onChange={(event) => setLeadDetails((current) => ({ ...current, source: event.target.value }))} className={inputClass}>{SOURCES.map((source) => <option key={source}>{source}</option>)}</select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label>
                      <span className={labelClass}>Pipeline stage</span>
                      <select value={leadDetails.stage || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, stage: event.target.value }))} className={inputClass}>{STAGES.map((value) => <option key={value}>{value}</option>)}</select>
                    </label>
                    <label>
                      <span className={labelClass}>Priority</span>
                      <select value={leadDetails.priority || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, priority: event.target.value }))} className={inputClass}>{['Low', 'Medium', 'High'].map((value) => <option key={value}>{value}</option>)}</select>
                    </label>
                    <label>
                      <span className={labelClass}>Deal value (INR)</span>
                      <input type="number" min="0" max="100000000000" step="1" value={leadDetails.expectedValue ?? ''} onChange={(event) => setLeadDetails((current) => ({ ...current, expectedValue: event.target.value }))} className={inputClass} />
                    </label>
                    <label>
                      <span className={labelClass}>Follow-up</span>
                      <input type="datetime-local" value={leadDetails.nextFollowUpAt || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, nextFollowUpAt: event.target.value }))} className={inputClass} />
                    </label>
                    {isManager && (
                      <label className="col-span-2">
                        <span className={labelClass}>Assigned team member</span>
                        <select value={leadDetails.assignedTo || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, assignedTo: event.target.value }))} className={inputClass}>
                          {selectedLead.assignedTo && !team.some((member) => String(member._id) === String(selectedLead.assignedTo?._id || selectedLead.assignedTo)) && (
                            <option value={String(selectedLead.assignedTo?._id || selectedLead.assignedTo)}>{selectedLead.assignedTo?.name || 'Current owner'} (current owner)</option>
                          )}
                          {team.map((member) => <option key={member._id} value={member._id}>{member.name}{member.department ? ` · ${member.department}` : ''}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <label className="block">
                    <span className={labelClass}>Opportunity notes</span>
                    <textarea rows={2} maxLength={3000} value={leadDetails.notes || ''} onChange={(event) => setLeadDetails((current) => ({ ...current, notes: event.target.value }))} className={`${inputClass} resize-y`} />
                  </label>
                  <div className="flex justify-end">
                    <button type="submit" disabled={savingDetails} className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60">{savingDetails ? 'Saving…' : 'Save updates'}</button>
                  </div>
                </form>
              )}

              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">Conversation history</h3>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800">{selectedLead.interactionHistory?.length || 0} activities</span>
                </div>
                {selectedLead.interactionHistory?.length ? (
                  <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                    {[...selectedLead.interactionHistory].reverse().map((entry) => (
                      <article key={entry._id || `${entry.createdAt}-${entry.body}`} className="relative flex gap-3 pl-1">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300"><MessageSquareText size={14} /></span>
                        <span className="min-w-0 flex-1 border-b border-slate-100 pb-3 dark:border-slate-800">
                          <span className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="text-xs text-slate-800 dark:text-slate-200">{formatActivityType(entry.type)}</strong>
                            <time className="text-[10px] text-slate-500">{formatDate(entry.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>
                          </span>
                          <span className="mt-1 block whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-400">{entry.body}</span>
                          <span className="mt-1 block text-[10px] text-slate-400">
                            {entry.type === 'call' && entry.outcome ? entry.outcome.replace('-', ' ') : ''}
                            {entry.durationMinutes ? ` · ${entry.durationMinutes} min` : ''}
                            {entry.createdBy?.name ? ` · ${entry.createdBy.name}` : ''}
                          </span>
                        </span>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">No conversations logged yet.</p>
                )}
              </section>
            </div>

            {canWrite && (
              <section className="h-fit rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300"><Phone size={19} /></span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Log an activity</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">Keep the customer conversation in context.</p>
                  </div>
                </div>
                <form onSubmit={submitActivity} className="space-y-3">
                  <label className="block">
                    <span className={labelClass}>Activity type</span>
                    <select value={activity.type} onChange={(event) => setActivity((current) => ({ ...current, type: event.target.value }))} className={inputClass}>
                      {['call', 'email', 'meeting', 'note'].map((value) => <option key={value} value={value}>{formatActivityType(value)}</option>)}
                    </select>
                  </label>
                  {activity.type === 'call' && (
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className={labelClass}>Call outcome</span>
                        <select value={activity.outcome} onChange={(event) => setActivity((current) => ({ ...current, outcome: event.target.value }))} className={inputClass}>{OUTCOMES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
                      </label>
                      <label>
                        <span className={labelClass}>Duration (min)</span>
                        <input type="number" min="0" max="1440" step="1" value={activity.durationMinutes} onChange={(event) => setActivity((current) => ({ ...current, durationMinutes: event.target.value }))} placeholder="0" className={inputClass} />
                      </label>
                    </div>
                  )}
                  <label className="block">
                    <span className={labelClass}>{activity.type === 'call' ? 'Call notes' : 'Activity details'} *</span>
                    <textarea required rows={5} maxLength={3000} value={activity.body} onChange={(event) => setActivity((current) => ({ ...current, body: event.target.value }))} placeholder={activity.type === 'call' ? 'Who did you speak to? What did you discuss? What is the next step?' : 'Add a summary for your team…'} className={`${inputClass} resize-y`} />
                  </label>
                  <button type="submit" disabled={savingActivity || !activity.body.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500">
                    <Phone size={14} /> {savingActivity ? 'Saving activity…' : 'Save to timeline'}
                  </button>
                  <p className="text-center text-[10px] text-slate-400">Activities are saved to this customer’s shared history.</p>
                </form>
              </section>
            )}
          </div>
        )}
      </Modal>
    </main>
  );
};

export default CRMPage;
