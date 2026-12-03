import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Mail,
  Plus,
  Route,
  Save,
  Send,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import api, { getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { DEFAULT_RUNTIME_PERFORMANCE, setRuntimePerformanceConfig } from '../lib/runtimeConfig';
import { useAuth } from '../context/AuthContext';
import { ErrorState, LoadingState, PageHeader, ToolbarButton } from '../components/ui/EnterpriseUI';

const MAIL_TEMPLATES = [
  { id: 'gmail', name: 'Gmail', smtpHost: 'smtp.gmail.com', smtpPort: 587, secure: false },
  { id: 'outlook', name: 'Outlook', smtpHost: 'smtp.office365.com', smtpPort: 587, secure: false },
  { id: 'zoho', name: 'Zoho Mail', smtpHost: 'smtp.zoho.com', smtpPort: 465, secure: true },
  { id: 'yahoo', name: 'Yahoo Mail', smtpHost: 'smtp.mail.yahoo.com', smtpPort: 465, secure: true },
  { id: 'custom', name: 'Custom SMTP', smtpHost: '', smtpPort: 587, secure: false },
];

const MAIL_ROUTES = [
  { key: 'system', label: 'Mail Configuration & Auth', route: '/accounts-config' },
  { key: 'assessment', label: 'Candidate Assessment', route: '/manage-interviews?section=assessment' },
  { key: 'agreements', label: 'Agreements & Joining', route: '/manage-interviews?section=agreements' },
  { key: 'payroll', label: 'Payroll Management', route: '/payrolls' },
];

const createEmptyMailForm = (template = MAIL_TEMPLATES[0]) => ({
  id: '',
  provider: template.id,
  accountName: `${template.name} Mail`,
  fromName: 'Vahlay Consulting',
  smtpUser: '',
  smtpPass: '',
  smtpHost: template.smtpHost,
  smtpPort: template.smtpPort,
  secure: template.secure,
  isDefault: false,
});

const initialIntegrationsForm = {
  paymentGatewayId: '',
  paymentGatewaySecret: '',
  smsApiKey: '',
  thirdPartyApiUrl: '',
};

const initialRuntimeForm = {
  redis: {
    enabled: false,
    redisUrl: '',
    host: '127.0.0.1',
    port: 6379,
    password: '',
  },
  performance: { ...DEFAULT_RUNTIME_PERFORMANCE },
};

const normalizeRuntimeForm = (raw = {}) => ({
  redis: {
    ...initialRuntimeForm.redis,
    ...(raw?.redis && typeof raw.redis === 'object' ? raw.redis : {}),
  },
  performance: {
    ...initialRuntimeForm.performance,
    ...(raw?.performance && typeof raw.performance === 'object' ? raw.performance : {}),
  },
});

const cardStyle = { borderRadius: 'var(--erp-radius, 10px)' };
const inputCls =
  'w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-500 transition-colors';

const AccountsConfig = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('mail');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [mailAccounts, setMailAccounts] = useState([]);
  const [mailForm, setMailForm] = useState(() => createEmptyMailForm(MAIL_TEMPLATES[0]));
  const [editingAccountId, setEditingAccountId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingMail, setSavingMail] = useState(false);

  const [routeMapping, setRouteMapping] = useState({
    system: '',
    assessment: '',
    agreements: '',
    payroll: '',
  });
  const [savingRoutes, setSavingRoutes] = useState(false);

  const [testRecipient, setTestRecipient] = useState('');
  const [testingAccountId, setTestingAccountId] = useState('');

  const [integrationsForm, setIntegrationsForm] = useState(initialIntegrationsForm);
  const [savingIntegrations, setSavingIntegrations] = useState(false);

  const [runtimeForm, setRuntimeForm] = useState(initialRuntimeForm);
  const [savingRuntime, setSavingRuntime] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [mailRes, routesRes, accountsRes, runtimeRes] = await Promise.all([
        api.get('/api/settings/mail'),
        api.get('/api/settings/mail_routes'),
        api.get('/api/settings/accounts'),
        api.get('/api/settings/runtime'),
      ]);

      setMailAccounts(Array.isArray(mailRes.data) ? mailRes.data : []);

      const loadedRoutes =
        routesRes.data && !Array.isArray(routesRes.data) ? routesRes.data : {};
      setRouteMapping({
        system: loadedRoutes.system || '',
        assessment: loadedRoutes.assessment || '',
        agreements: loadedRoutes.agreements || '',
        payroll: loadedRoutes.payroll || '',
      });

      setIntegrationsForm({
        ...initialIntegrationsForm,
        ...(accountsRes.data && !Array.isArray(accountsRes.data) ? accountsRes.data : {}),
      });

      const normalizedRuntime = normalizeRuntimeForm(
        runtimeRes.data && !Array.isArray(runtimeRes.data) ? runtimeRes.data : {}
      );
      setRuntimeForm(normalizedRuntime);
      setRuntimePerformanceConfig(normalizedRuntime.performance);
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to load configuration'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (user?.email && !testRecipient) {
      setTestRecipient(user.email);
    }
  }, [user?.email, testRecipient]);

  const applyTemplate = (template) => {
    setMailForm((prev) => {
      const isDefaultLabel =
        !prev.accountName ||
        MAIL_TEMPLATES.some((t) => prev.accountName === `${t.name} Mail`);
      return {
        ...prev,
        provider: template.id,
        smtpHost: template.smtpHost,
        smtpPort: template.smtpPort,
        secure: template.secure,
        accountName: isDefaultLabel
          ? template.id === 'custom'
            ? ''
            : `${template.name} Mail`
          : prev.accountName,
      };
    });
  };

  const resetMailForm = () => {
    setEditingAccountId('');
    setShowPassword(false);
    setMailForm(createEmptyMailForm(MAIL_TEMPLATES[0]));
  };

  const persistMailAccounts = async (nextAccounts, successMessage) => {
    setSavingMail(true);
    try {
      const dbOnly = nextAccounts.filter((item) => !item.isEnvDefault);
      await api.post('/api/settings/mail', dbOnly);
      const { data: refreshed } = await api.get('/api/settings/mail');
      setMailAccounts(Array.isArray(refreshed) ? refreshed : dbOnly);
      feedback.success(successMessage);
      return true;
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to save mail configuration'));
      return false;
    } finally {
      setSavingMail(false);
    }
  };

  const handleSaveMailAccount = async (event) => {
    event.preventDefault();
    if (!mailForm.accountName.trim()) {
      feedback.error('Account label is required.');
      return;
    }
    if (!mailForm.smtpUser.trim() || !mailForm.smtpHost.trim() || !mailForm.smtpPort) {
      feedback.error('Email, SMTP host, and port are required.');
      return;
    }
    if (!editingAccountId && !mailForm.smtpPass.trim()) {
      feedback.error('App password is required.');
      return;
    }

    const accountId = editingAccountId || `mail-${Date.now()}`;
    const portNum = Number(mailForm.smtpPort) || 587;
    const nextRecord = {
      id: accountId,
      provider: mailForm.provider || 'custom',
      accountName: mailForm.accountName.trim(),
      fromName: mailForm.fromName.trim() || 'Vahlay Consulting',
      smtpUser: mailForm.smtpUser.trim(),
      smtpPass: mailForm.smtpPass,
      smtpHost: mailForm.smtpHost.trim(),
      smtpPort: portNum,
      secure: portNum === 465 ? true : Boolean(mailForm.secure),
      isDefault: Boolean(mailForm.isDefault) || mailAccounts.length === 0,
    };

    let nextAccounts = editingAccountId
      ? mailAccounts.map((item) => (String(item.id) === String(editingAccountId) ? nextRecord : item))
      : [...mailAccounts, nextRecord];

    if (nextRecord.isDefault) {
      nextAccounts = nextAccounts.map((item) => ({
        ...item,
        isDefault: String(item.id) === String(accountId),
      }));
    }

    const confirmed = await feedback.confirm(
      editingAccountId
        ? `Save updates to mail account "${mailForm.accountName.trim()}"?`
        : `Add mail account "${mailForm.accountName.trim()}"?`,
      {
        title: editingAccountId ? 'Update Mail Account' : 'Add Mail Account',
        confirmLabel: editingAccountId ? 'Save' : 'Add',
        cancelLabel: 'Cancel',
        tone: 'warning',
      }
    );
    if (!confirmed) return;

    const ok = await persistMailAccounts(
      nextAccounts,
      editingAccountId ? 'Mail account updated.' : 'Mail account added.',
    );
    if (ok) resetMailForm();
  };

  const handleEditAccount = (account) => {
    setEditingAccountId(String(account.id));
    setShowPassword(false);
    setMailForm({
      id: account.id,
      provider: account.provider || 'custom',
      accountName: account.accountName || '',
      fromName: account.fromName || 'Vahlay Consulting',
      smtpUser: account.smtpUser || '',
      smtpPass: account.smtpPass || '',
      smtpHost: account.smtpHost || '',
      smtpPort: account.smtpPort || 587,
      secure: Boolean(account.secure),
      isDefault: Boolean(account.isDefault),
    });
  };

  const handleSetDefault = async (accountId) => {
    const accepted = await feedback.confirm('Do you want to set this as the primary mail account?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    const nextAccounts = mailAccounts.map((item) => ({
      ...item,
      isDefault: String(item.id) === String(accountId),
    }));
    await persistMailAccounts(nextAccounts, 'Primary mail updated.');
  };

  const handleDeleteAccount = async (accountId) => {
    const accepted = await feedback.confirm('Do you want to delete this mail account?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!accepted) return;
    const nextAccounts = mailAccounts.filter((item) => String(item.id) !== String(accountId));
    if (nextAccounts.length > 0 && !nextAccounts.some((item) => item.isDefault)) {
      nextAccounts[0] = { ...nextAccounts[0], isDefault: true };
    }
    const ok = await persistMailAccounts(nextAccounts, 'Mail account removed.');
    if (ok && String(editingAccountId) === String(accountId)) {
      resetMailForm();
    }
  };

  const handleTestMail = async (accountId) => {
    const recipient = (testRecipient || user?.email || '').trim();
    if (!recipient) {
      feedback.error('Enter a test recipient email.');
      return;
    }
    const accepted = await feedback.confirm(`Do you want to send a test email to ${recipient}?`, {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    setTestingAccountId(String(accountId || 'default'));
    try {
      const { data } = await api.post('/api/settings/mail/test', {
        recipient,
        ...(accountId ? { accountId } : {}),
      });
      feedback.success(data?.message || `Test sent to ${recipient}`);
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'SMTP test failed.'));
    } finally {
      setTestingAccountId('');
    }
  };

  const handleSaveRouteMapping = async () => {
    const accepted = await feedback.confirm('Do you want to save these route mail assignments?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    setSavingRoutes(true);
    try {
      await api.post('/api/settings/mail_routes', routeMapping);
      feedback.success('Route mapping saved.');
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to save route mapping'));
    } finally {
      setSavingRoutes(false);
    }
  };

  const handleSaveIntegrations = async (event) => {
    event.preventDefault();
    const accepted = await feedback.confirm('Do you want to save these integration credentials?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    setSavingIntegrations(true);
    try {
      await api.post('/api/settings/accounts', integrationsForm);
      feedback.success('Integrations saved.');
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to save integrations'));
    } finally {
      setSavingIntegrations(false);
    }
  };

  const handleSaveRuntime = async (event) => {
    event.preventDefault();
    const accepted = await feedback.confirm(
      'Save Redis and performance settings to the database and reload server workers?',
      {
        title: 'Confirm Action',
        confirmLabel: 'Yes',
        cancelLabel: 'No',
        tone: 'warning',
      }
    );
    if (!accepted) return;
    setSavingRuntime(true);
    try {
      const payload = {
        redis: {
          ...runtimeForm.redis,
          port: Number(runtimeForm.redis.port || 6379),
        },
        performance: {
          searchDebounceMs: Number(runtimeForm.performance.searchDebounceMs ?? 250),
          actionThrottleMs: Number(runtimeForm.performance.actionThrottleMs ?? 1000),
          liveRefreshIntervalMs: Number(runtimeForm.performance.liveRefreshIntervalMs ?? 12000),
          cacheTtlSeconds: Number(runtimeForm.performance.cacheTtlSeconds ?? 60),
        },
      };
      const { data } = await api.post('/api/settings/runtime', payload);
      const nextRuntime = normalizeRuntimeForm(data?.config || payload);
      setRuntimeForm(nextRuntime);
      setRuntimePerformanceConfig(nextRuntime.performance);
      feedback.success('Redis & performance configuration saved.');
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to save runtime configuration'));
    } finally {
      setSavingRuntime(false);
    }
  };

  if (loading) return <LoadingState label="Loading mail configuration…" />;
  if (error) return <ErrorState message={error} retry={load} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      <PageHeader
        title="Mail Configuration"
        breadcrumbs={['System & Config', 'Mail Configuration']}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'mail', label: 'Mail Accounts', icon: Mail },
          { id: 'routes', label: 'Route Mapping', icon: Route },
          { id: 'integrations', label: 'Integrations', icon: Shield },
          { id: 'runtime', label: 'Redis & Performance', icon: Database },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={cardStyle}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MAIL ACCOUNTS */}
      {activeTab === 'mail' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div
            style={cardStyle}
            className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingAccountId ? 'Edit Mail Account' : 'Add Mail Account'}
              </h2>
              {editingAccountId && (
                <button
                  type="button"
                  onClick={resetMailForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <form onSubmit={handleSaveMailAccount} className="p-4 space-y-4">
              {/* Mail Provider Templates */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {MAIL_TEMPLATES.map((template) => {
                  const selected = mailForm.provider === template.id;
                  return (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => applyTemplate(template)}
                      style={cardStyle}
                      className={`px-3 py-2 text-left border transition-colors cursor-pointer ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/60 dark:border-blue-500'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className={`text-xs font-bold ${selected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-slate-100'}`}>
                        {template.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {template.smtpHost ? `${template.smtpPort}` : 'Manual'}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Account Label *</label>
                  <input
                    value={mailForm.accountName}
                    onChange={(e) => setMailForm({ ...mailForm, accountName: e.target.value })}
                    placeholder="HR Mail"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Sender Name</label>
                  <input
                    value={mailForm.fromName}
                    onChange={(e) => setMailForm({ ...mailForm, fromName: e.target.value })}
                    placeholder="Vahlay Consulting"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Email *</label>
                  <input
                    type="email"
                    value={mailForm.smtpUser}
                    onChange={(e) => setMailForm({ ...mailForm, smtpUser: e.target.value })}
                    placeholder="hr@company.com"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">App Password *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={mailForm.smtpPass}
                      onChange={(e) => setMailForm({ ...mailForm, smtpPass: e.target.value })}
                      placeholder={editingAccountId ? '••••••••' : 'App password'}
                      autoComplete="new-password"
                      className={`${inputCls} pr-9 font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">SMTP Server *</label>
                  <input
                    value={mailForm.smtpHost}
                    onChange={(e) => setMailForm({ ...mailForm, smtpHost: e.target.value })}
                    placeholder="smtp.gmail.com"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Port *</label>
                    <input
                      type="number"
                      value={mailForm.smtpPort}
                      onChange={(e) => {
                        const port = Number(e.target.value) || '';
                        setMailForm({
                          ...mailForm,
                          smtpPort: port,
                          secure: port === 465 ? true : port === 587 ? false : mailForm.secure,
                        });
                      }}
                      placeholder="587"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Security</label>
                    <select
                      value={mailForm.secure ? 'ssl' : 'starttls'}
                      onChange={(e) => {
                        const isSsl = e.target.value === 'ssl';
                        setMailForm({
                          ...mailForm,
                          secure: isSsl,
                          smtpPort: isSsl ? 465 : 587,
                        });
                      }}
                      className={inputCls}
                    >
                      <option value="starttls">STARTTLS (587)</option>
                      <option value="ssl">SSL/TLS (465)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(mailForm.isDefault)}
                    onChange={(e) => setMailForm({ ...mailForm, isDefault: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  Primary Account
                </label>

                <ToolbarButton primary icon={editingAccountId ? Save : Plus} disabled={savingMail} onClick={handleSaveMailAccount}>
                  {savingMail ? 'Saving…' : editingAccountId ? 'Update' : 'Add Account'}
                </ToolbarButton>
              </div>
            </form>
          </div>

          <div
            style={cardStyle}
            className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Saved Accounts ({mailAccounts.length})
              </h2>
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Test recipient email"
                className="w-48 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
              {mailAccounts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No mail accounts configured.</div>
              ) : (
                mailAccounts.map((account) => {
                  const tpl = MAIL_TEMPLATES.find((t) => t.id === account.provider);
                  return (
                    <div key={account.id} className="p-3.5 space-y-2 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {account.accountName || account.smtpUser}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {tpl?.name || 'Custom'}
                            </span>
                            {account.isEnvDefault && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                .env
                              </span>
                            )}
                            {account.isDefault && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 size={10} />
                                Primary
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {account.smtpUser} · <span className="font-mono">{account.smtpHost}:{account.smtpPort}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={testingAccountId !== ''}
                          onClick={() => handleTestMail(account.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer disabled:opacity-50"
                        >
                          <Send size={11} />
                          {testingAccountId === String(account.id) ? 'Sending…' : 'Test'}
                        </button>

                        {!account.isEnvDefault && (
                          <button
                            type="button"
                            onClick={() => handleEditAccount(account)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            Edit
                          </button>
                        )}

                        {!account.isDefault && !account.isEnvDefault && (
                          <button
                            type="button"
                            onClick={() => handleSetDefault(account.id)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            Set Primary
                          </button>
                        )}

                        {!account.isEnvDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(account.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer ml-auto"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROUTE MAPPING */}
      {activeTab === 'routes' && (
        <div
          style={cardStyle}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Route Mail Assignment</h2>
            <ToolbarButton primary icon={Save} disabled={savingRoutes} onClick={handleSaveRouteMapping}>
              {savingRoutes ? 'Saving…' : 'Save'}
            </ToolbarButton>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {MAIL_ROUTES.map((item) => (
              <div
                key={item.key}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {item.route}
                  </span>
                </div>

                <select
                  value={routeMapping[item.key] || ''}
                  onChange={(e) => setRouteMapping((prev) => ({ ...prev, [item.key]: e.target.value }))}
                  className="w-full sm:w-72 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="">Primary / Default Account</option>
                  {mailAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName || acc.smtpUser} ({acc.smtpUser})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: INTEGRATIONS */}
      {activeTab === 'integrations' && (
        <div
          style={cardStyle}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Integration Credentials</h2>
            <ToolbarButton primary icon={Save} disabled={savingIntegrations} onClick={handleSaveIntegrations}>
              {savingIntegrations ? 'Saving…' : 'Save'}
            </ToolbarButton>
          </div>

          <form onSubmit={handleSaveIntegrations} className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Payment Gateway ID</label>
              <input
                name="paymentGatewayId"
                value={integrationsForm.paymentGatewayId}
                onChange={(e) => setIntegrationsForm({ ...integrationsForm, paymentGatewayId: e.target.value })}
                placeholder="Key ID"
                className={inputCls}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Payment Gateway Secret</label>
              <input
                type="password"
                name="paymentGatewaySecret"
                value={integrationsForm.paymentGatewaySecret}
                onChange={(e) => setIntegrationsForm({ ...integrationsForm, paymentGatewaySecret: e.target.value })}
                placeholder="••••••••"
                autoComplete="new-password"
                className={`${inputCls} font-mono`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">SMS Provider API Key</label>
              <input
                type="password"
                name="smsApiKey"
                value={integrationsForm.smsApiKey}
                onChange={(e) => setIntegrationsForm({ ...integrationsForm, smsApiKey: e.target.value })}
                placeholder="••••••••"
                autoComplete="new-password"
                className={`${inputCls} font-mono`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Third-Party API Base URL</label>
              <input
                type="url"
                name="thirdPartyApiUrl"
                value={integrationsForm.thirdPartyApiUrl}
                onChange={(e) => setIntegrationsForm({ ...integrationsForm, thirdPartyApiUrl: e.target.value })}
                placeholder="https://api.example.com"
                className={inputCls}
              />
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: REDIS & PERFORMANCE */}
      {activeTab === 'runtime' && (
        <form onSubmit={handleSaveRuntime} className="space-y-4">
          <div
            style={cardStyle}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database size={16} className="text-blue-600 dark:text-blue-400" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Redis & Queue Workers</h2>
                </div>
              </div>
              <ToolbarButton primary icon={Save} disabled={savingRuntime} onClick={handleSaveRuntime}>
                {savingRuntime ? 'Saving…' : 'Save Runtime Config'}
              </ToolbarButton>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="md:col-span-2 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Enable Redis Integration</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Turn off to run cleanly without a Redis server; turn on after setting connection details below.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(runtimeForm.redis.enabled)}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      redis: { ...prev.redis, enabled: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
                />
              </label>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Redis Connection URL (optional override)
                </label>
                <input
                  type="password"
                  name="redisUrl"
                  value={runtimeForm.redis.redisUrl}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      redis: { ...prev.redis, redisUrl: e.target.value },
                    }))
                  }
                  placeholder="redis://default:password@host:6379"
                  autoComplete="new-password"
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Redis Host</label>
                <input
                  name="redisHost"
                  value={runtimeForm.redis.host}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      redis: { ...prev.redis, host: e.target.value },
                    }))
                  }
                  placeholder="127.0.0.1"
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Redis Port</label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  name="redisPort"
                  value={runtimeForm.redis.port}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      redis: { ...prev.redis, port: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Redis Password</label>
                <input
                  type="password"
                  name="redisPassword"
                  value={runtimeForm.redis.password}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      redis: { ...prev.redis, password: e.target.value },
                    }))
                  }
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          </div>

          <div
            style={cardStyle}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <Sliders size={16} className="text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Debouncing, Throttling & Caching Timings
                </h2>
              </div>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Search Debounce (ms)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  name="searchDebounceMs"
                  value={runtimeForm.performance.searchDebounceMs}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      performance: { ...prev.performance, searchDebounceMs: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
                <p className="text-[10px] text-slate-400">0–5000 ms (default 250 ms)</p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Action Throttle (ms)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  name="actionThrottleMs"
                  value={runtimeForm.performance.actionThrottleMs}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      performance: { ...prev.performance, actionThrottleMs: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
                <p className="text-[10px] text-slate-400">0–10000 ms (default 1000 ms)</p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Live Refresh Interval (ms)
                </label>
                <input
                  type="number"
                  min={2000}
                  max={120000}
                  name="liveRefreshIntervalMs"
                  value={runtimeForm.performance.liveRefreshIntervalMs}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      performance: { ...prev.performance, liveRefreshIntervalMs: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
                <p className="text-[10px] text-slate-400">2000–120000 ms (default 12000 ms)</p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Server Cache TTL (sec)
                </label>
                <input
                  type="number"
                  min={5}
                  max={3600}
                  name="cacheTtlSeconds"
                  value={runtimeForm.performance.cacheTtlSeconds}
                  onChange={(e) =>
                    setRuntimeForm((prev) => ({
                      ...prev,
                      performance: { ...prev.performance, cacheTtlSeconds: e.target.value },
                    }))
                  }
                  className={inputCls}
                />
                <p className="text-[10px] text-slate-400">5–3600 sec (default 60 sec)</p>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

export default AccountsConfig;
