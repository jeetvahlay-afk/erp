import { useMemo, useState } from 'react';
import { FileText, ShieldCheck, Trash2 } from 'lucide-react';
import api, { getApiError } from '../../lib/api';
import { feedback } from '../../lib/feedback';
import { DOC_TYPES } from '../../constants/agreementTemplates';

const ALL_DOC_KEYS = DOC_TYPES.map((d) => d.key);

const ReportingPolicyPanel = ({ context, onRefresh }) => {
  const [managerDepartmentFilter, setManagerDepartmentFilter] = useState('all');
  const [savingManagerId, setSavingManagerId] = useState('');
  const [removingManagerId, setRemovingManagerId] = useState('');
  const [draftAllowedMap, setDraftAllowedMap] = useState({});
  const [selectedNewManagerId, setSelectedNewManagerId] = useState('');

  const managers = useMemo(() => context?.managers || [], [context?.managers]);
  const trainees = useMemo(() => context?.trainees || [], [context?.trainees]);
  const policies = useMemo(() => context?.policies || [], [context?.policies]);
  const canManage = Boolean(context?.canManageReportingPolicy);

  const departments = useMemo(() => {
    if (Array.isArray(context?.departments) && context.departments.length > 0) {
      return context.departments;
    }
    const set = new Set();
    managers.forEach((m) => m.department && set.add(String(m.department).trim()));
    trainees.forEach((t) => t.department && set.add(String(t.department).trim()));
    return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [context?.departments, managers, trainees]);

  const policiesByManagerId = useMemo(() => {
    const map = new Map();
    policies.forEach((p) => {
      const id = String(p.manager?._id || p.manager || '');
      if (id) map.set(id, p);
    });
    return map;
  }, [policies]);

  const activeReportingManagers = useMemo(() => {
    const ids = new Set();
    policies.forEach((p) => {
      const id = String(p.manager?._id || p.manager || '');
      if (id) ids.add(id);
    });
    trainees.forEach((t) => {
      if (t.reportingManagerId) ids.add(String(t.reportingManagerId));
    });
    return managers.filter((m) => {
      if (!ids.has(String(m._id))) return false;
      if (
        managerDepartmentFilter !== 'all' &&
        String(m.department || '').trim().toLowerCase() !== managerDepartmentFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [managers, policies, trainees, managerDepartmentFilter]);

  const availableManagersToAdd = useMemo(() => {
    const activeIds = new Set(activeReportingManagers.map((m) => String(m._id)));
    return managers.filter((m) => {
      if (activeIds.has(String(m._id))) return false;
      if (
        managerDepartmentFilter !== 'all' &&
        String(m.department || '').trim().toLowerCase() !== managerDepartmentFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [managers, activeReportingManagers, managerDepartmentFilter]);

  const getManagerAllowedIds = (managerId) => {
    if (!managerId) return ALL_DOC_KEYS.slice(0, 3);
    const key = String(managerId);
    if (Array.isArray(draftAllowedMap[key])) return draftAllowedMap[key];
    const policy = policiesByManagerId.get(key);
    if (Array.isArray(policy?.allowedTemplateIds) && policy.allowedTemplateIds.length > 0) {
      const set = new Set(policy.allowedTemplateIds);
      return ALL_DOC_KEYS.filter((k) => set.has(k));
    }
    const limit = Number(policy?.agreementLimit ?? 3);
    return ALL_DOC_KEYS.slice(0, Math.max(1, Math.min(ALL_DOC_KEYS.length, limit)));
  };

  const toggleManagerAgreement = (managerId, docKey) => {
    const mgrKey = String(managerId);
    const current = getManagerAllowedIds(mgrKey);
    const exists = current.includes(docKey);
    if (exists && current.length <= 1) {
      feedback.error('At least 1 agreement must remain selected');
      return;
    }
    const nextSet = new Set(current);
    if (exists) nextSet.delete(docKey);
    else nextSet.add(docKey);
    const ordered = ALL_DOC_KEYS.filter((k) => nextSet.has(k));
    setDraftAllowedMap((prev) => ({ ...prev, [mgrKey]: ordered }));
  };

  const handleSavePolicy = async (managerId, allowedIds) => {
    if (!canManage || !managerId) return;
    const orderedIds = ALL_DOC_KEYS.filter((k) => allowedIds.includes(k));
    if (orderedIds.length === 0) {
      feedback.error('Select at least 1 agreement');
      return;
    }
    setSavingManagerId(String(managerId));
    try {
      const res = await api.put(`/api/agreements/reporting-policy/manager/${managerId}`, {
        allowedTemplateIds: orderedIds,
        agreementLimit: orderedIds.length,
        isActive: true,
      });
      feedback.success(res.data?.message || 'Reporting manager policy saved');
      setDraftAllowedMap((prev) => {
        const next = { ...prev };
        delete next[String(managerId)];
        return next;
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to save reporting manager policy'));
    } finally {
      setSavingManagerId('');
    }
  };

  const handleAddManagerPolicy = async () => {
    if (!selectedNewManagerId) return;
    const allowedIds = getManagerAllowedIds(selectedNewManagerId);
    await handleSavePolicy(selectedNewManagerId, allowedIds);
    setSelectedNewManagerId('');
  };

  const handleRemoveManager = async (mgr) => {
    if (!canManage || !mgr?._id) return;
    const mgrId = String(mgr._id);
    setRemovingManagerId(mgrId);
    try {
      const res = await api.delete(`/api/agreements/reporting-policy/manager/${mgrId}`);
      feedback.success(res.data?.message || `Removed ${mgr.name} from reporting managers`);
      setDraftAllowedMap((prev) => {
        const next = { ...prev };
        delete next[mgrId];
        return next;
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to remove reporting manager'));
    } finally {
      setRemovingManagerId('');
    }
  };

  if (!canManage) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-10 text-center space-y-2">
        <ShieldCheck className="mx-auto text-slate-400" size={32} />
        <h3 className="text-sm font-bold text-slate-800 dark:text-white">
          HR Department Head Access Required
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Only the HR Department Head or an Administrator can assign reporting managers and configure agreement access limits.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText size={15} className="text-blue-600" />
            Reporting Manager Agreement Permissions ({activeReportingManagers.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={managerDepartmentFilter}
              onChange={(e) => {
                setManagerDepartmentFilter(e.target.value);
                setSelectedNewManagerId('');
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={selectedNewManagerId}
              onChange={(e) => setSelectedNewManagerId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="">Configure manager...</option>
              {availableManagersToAdd.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name} ({m.department || m.role})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!selectedNewManagerId || savingManagerId === selectedNewManagerId}
              onClick={handleAddManagerPolicy}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
            >
              Add Policy
            </button>
          </div>
        </div>

        {activeReportingManagers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No reporting managers found for the selected department.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {activeReportingManagers.map((mgr) => {
              const mgrId = String(mgr._id);
              const allowedIds = getManagerAllowedIds(mgrId);
              const allowedSet = new Set(allowedIds);
              const isSaving = savingManagerId === mgrId;

              return (
                <div
                  key={mgrId}
                  className="p-4 sm:px-5 flex flex-col gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-700/20 transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white block truncate">
                        {mgr.name}
                      </span>
                      <p className="text-[11px] text-slate-500 truncate">
                        {mgr.department || 'General'} &bull; {mgr.email}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isSaving || removingManagerId === mgrId}
                        onClick={() => handleSavePolicy(mgrId, allowedIds)}
                        className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition"
                      >
                        {isSaving ? 'Saving...' : `Save (${allowedIds.length})`}
                      </button>
                      <button
                        type="button"
                        disabled={isSaving || removingManagerId === mgrId}
                        onClick={() => handleRemoveManager(mgr)}
                        title="Remove reporting manager & revoke auto-granted route access"
                        className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-50 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-1 cursor-pointer transition"
                      >
                        <Trash2 size={13} />
                        <span>{removingManagerId === mgrId ? 'Removing...' : 'Remove'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Responsive Aligned Agreement Toggle Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
                    {DOC_TYPES.map((doc, idx) => {
                      const isSelected = allowedSet.has(doc.key);
                      return (
                        <button
                          key={doc.key}
                          type="button"
                          onClick={() => toggleManagerAgreement(mgrId, doc.key)}
                          className={`w-full px-2.5 py-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-2 text-left min-w-0 ${
                            isSelected
                              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 shadow-2xs'
                              : 'bg-slate-50 dark:bg-slate-900/60 text-slate-400 dark:text-slate-500 border-slate-200/80 dark:border-slate-700/70 hover:text-slate-700 dark:hover:text-slate-300'
                          }`}
                          title={isSelected ? `Click to remove ${doc.label}` : `Click to allow ${doc.label}`}
                        >
                          <span
                            className={`w-4 h-4 rounded shrink-0 flex items-center justify-center text-[10px] font-bold ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isSelected ? '✓' : idx + 1}
                          </span>
                          <span className="truncate">
                            {idx + 1}. {doc.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ReportingPolicyPanel;
