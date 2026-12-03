import { useEffect, useMemo, useState } from 'react';
import { Clock, Coffee, Edit2, Plus, Sparkles, Timer, Trash2 } from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetricCard,
  Modal,
  PageHeader,
  TableShell,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const QUICK_DURATIONS = [10, 15, 30, 45, 60];

const getBreakDuration = (item) => {
  if (item?.duration !== undefined && item?.duration !== null && item?.duration !== '') {
    return Math.max(0, Number(item.duration) || 0);
  }
  if (!item?.fromTime || !item?.toTime) return 0;
  const [fh, fm] = item.fromTime.split(':').map(Number);
  const [th, tm] = item.toTime.split(':').map(Number);
  let diff = th * 60 + tm - (fh * 60 + fm);
  if (diff < 0) diff += 1440;
  return Math.max(0, diff);
};

const emptyBreak = (shiftId = 'all', shiftName = 'All Shifts') => ({
  id: crypto.randomUUID(),
  breakType: '',
  shiftId,
  shiftName,
  duration: 15,
});

const BreakConfig = () => {
  const [breaks, setBreaks] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [shiftFilter, setShiftFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [state, setState] = useState({ loading: true, error: '', saving: false });

  const load = async () => {
    setState({ loading: true, error: '', saving: false });
    try {
      const [breaksRes, shiftsRes] = await Promise.all([
        api.get('/api/settings/breaks'),
        api.get('/api/settings/shifts'),
      ]);
      setBreaks(asArray(breaksRes.data));
      setShifts(asArray(shiftsRes.data));
      setState({ loading: false, error: '', saving: false });
    } catch (error) {
      setState({
        loading: false,
        error: getApiError(error, 'Unable to load break configuration'),
        saving: false,
      });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const shiftMap = useMemo(() => {
    const map = new Map();
    shifts.forEach((s) => {
      const id = String(s.id || s._id || '');
      const name = s.shiftName || s.name || '';
      if (id && name) map.set(id, name);
    });
    return map;
  }, [shifts]);

  const resolveShiftLabel = (item) => {
    const sid = String(item?.shiftId || 'all');
    if (!sid || sid === 'all') return 'All Shifts';
    return shiftMap.get(sid) || item?.shiftName || 'All Shifts';
  };

  const filteredBreaks = useMemo(() => {
    if (shiftFilter === 'all') return breaks;
    return breaks.filter((item) => String(item.shiftId || 'all') === shiftFilter);
  }, [breaks, shiftFilter]);

  const persist = async (next) => {
    setState((current) => ({ ...current, saving: true }));
    try {
      await api.post('/api/settings/breaks', next);
      setBreaks(next);
      setEditing(null);
      feedback.success('Break configuration saved.');
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to save break configuration'));
    } finally {
      setState((current) => ({ ...current, saving: false }));
    }
  };

  const save = async () => {
    const breakType = String(editing?.breakType || '').trim();
    const duration = Number(editing?.duration);
    if (!breakType) {
      feedback.error('Break name is required.');
      return;
    }
    if (!Number.isFinite(duration) || duration < 1 || duration > 240) {
      feedback.error('Break duration must be between 1 and 240 minutes.');
      return;
    }

    const shiftId = String(editing?.shiftId || 'all');
    const shiftName = shiftId === 'all' ? 'All Shifts' : (shiftMap.get(shiftId) || editing?.shiftName || 'All Shifts');
    const normalized = {
      id: editing.id || crypto.randomUUID(),
      breakType,
      shiftId,
      shiftName,
      duration: Math.round(duration),
    };

    const isUpdate = breaks.some((item) => item.id === normalized.id);
    const confirmed = await feedback.confirm(
      isUpdate ? `Save updates to break template "${breakType}"?` : `Create break template "${breakType}"?`,
      { title: isUpdate ? 'Update Break Template' : 'Create Break Template', confirmLabel: isUpdate ? 'Save' : 'Create', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;

    const next = isUpdate
      ? breaks.map((item) => (item.id === normalized.id ? normalized : item))
      : [...breaks, normalized];

    persist(
      next.sort((a, b) =>
        resolveShiftLabel(a).localeCompare(resolveShiftLabel(b)) ||
        String(a.breakType || '').localeCompare(String(b.breakType || ''))
      )
    );
  };

  const remove = async (item) => {
    const accepted = await feedback.confirm(`Delete ${item.breakType}?`, {
      title: 'Delete break template',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (accepted) persist(breaks.filter((entry) => entry.id !== item.id));
  };

  if (state.loading) return <LoadingState label="Loading break policy…" />;
  if (state.error) return <ErrorState message={state.error} retry={load} />;

  const totalMinutes = filteredBreaks.reduce((sum, item) => sum + getBreakDuration(item), 0);

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      <PageHeader
        title="Break Configuration"
        breadcrumbs={['System & Config', 'Break Configuration']}
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
              title="Filter break templates by shift"
            >
              <option value="all">All Shifts ({breaks.length})</option>
              {shifts.map((s) => {
                const sid = String(s.id || s._id || '');
                const sName = s.shiftName || s.name;
                if (!sid || !sName) return null;
                const count = breaks.filter((b) => String(b.shiftId || 'all') === sid).length;
                return (
                  <option key={sid} value={sid}>
                    {sName} ({count})
                  </option>
                );
              })}
            </select>
            <ToolbarButton
              primary
              icon={Plus}
              onClick={() =>
                setEditing(
                  emptyBreak(
                    shiftFilter,
                    shiftFilter === 'all' ? 'All Shifts' : (shiftMap.get(shiftFilter) || 'All Shifts')
                  )
                )
              }
            >
              Add Break Template
            </ToolbarButton>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <MetricCard
          label="Configured Breaks"
          value={filteredBreaks.length}
          helper={shiftFilter === 'all' ? 'Across all shifts' : `For ${shiftMap.get(shiftFilter) || 'selected shift'}`}
          icon={Coffee}
          tone="blue"
        />
        <MetricCard
          label="Total Allotted Duration"
          value={`${totalMinutes} mins`}
          helper={`${(totalMinutes / 60).toFixed(1)} hours combined`}
          icon={Timer}
          tone="green"
        />
        <MetricCard
          label="Configured Shifts"
          value={shifts.length}
          helper="Shift-based break templates"
          icon={Sparkles}
          tone="purple"
        />
      </div>

      <TableShell
        title="Shift Break Templates"
        footer={<span>Showing {filteredBreaks.length} configured break templates</span>}
      >
        {filteredBreaks.length ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">BREAK NAME</th>
                <th className="py-2.5 px-2.5">SHIFT</th>
                <th className="py-2.5 px-2.5">DURATION</th>
                <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredBreaks.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 pl-4 sm:pl-5 pr-2.5 font-semibold text-slate-900">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Coffee size={15} />
                      </div>
                      <span>{item.breakType}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                      <Clock size={12} />
                      {resolveShiftLabel(item)}
                    </span>
                  </td>
                  <td className="py-2.5 px-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                      {getBreakDuration(item)} mins
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...item,
                            shiftId: String(item.shiftId || 'all'),
                            shiftName: resolveShiftLabel(item),
                            duration: getBreakDuration(item) || 15,
                          })
                        }
                        className="p-1.5 rounded-lg border border-slate-200/80 text-slate-600 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50/50 transition-colors cursor-pointer"
                        title="Edit break"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(item)}
                        className="p-1.5 rounded-lg border border-slate-200/80 text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/50 transition-colors cursor-pointer"
                        title="Delete break"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            title="No break templates configured"
            message="Add break templates by shift and duration to allow employees to punch in/out of breaks."
          />
        )}
      </TableShell>

      <Modal
        open={Boolean(editing)}
        title="Break Template"
        subtitle="Configure a break template by shift and duration."
        onClose={() => setEditing(null)}
        size="sm"
        footer={
          <>
            <ToolbarButton onClick={() => setEditing(null)}>Cancel</ToolbarButton>
            <ToolbarButton primary disabled={state.saving} onClick={save}>
              {state.saving ? 'Saving…' : 'Save Break'}
            </ToolbarButton>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Shift</label>
            <select
              className="w-full bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer"
              value={editing?.shiftId || 'all'}
              onChange={(e) => {
                const sid = e.target.value;
                setEditing({
                  ...editing,
                  shiftId: sid,
                  shiftName: sid === 'all' ? 'All Shifts' : (shiftMap.get(sid) || 'All Shifts'),
                });
              }}
            >
              <option value="all">All Shifts</option>
              {shifts.map((s) => {
                const sid = String(s.id || s._id || '');
                const sName = s.shiftName || s.name;
                if (!sid || !sName) return null;
                return (
                  <option key={sid} value={sid}>
                    {sName}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Break Name</label>
            <input
              type="text"
              placeholder="e.g., Lunch Break, Tea Break"
              className="w-full bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500"
              value={editing?.breakType || ''}
              onChange={(e) => setEditing({ ...editing, breakType: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Duration (Minutes)
            </label>
            <input
              type="number"
              min={1}
              max={240}
              placeholder="15"
              className="w-full bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500"
              value={editing?.duration ?? ''}
              onChange={(e) => setEditing({ ...editing, duration: e.target.value })}
            />
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {QUICK_DURATIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setEditing({ ...editing, duration: mins })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    Number(editing?.duration) === mins
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default BreakConfig;
