import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  Loader2,
  Sparkles,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { formatDate } from '../utils/date';
import PopupModal from './common/PopupModal';

const getTodayISTKey = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const toISTKey = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
};

const PRIORITY_DOT = {
  high: 'bg-rose-500',
  medium: 'bg-amber-500',
  low: 'bg-slate-400',
};

const CheckOutSummaryModal = ({
  isOpen,
  onClose,
  onProceedCheckout,
  workedHours = 0,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [showOtherTasks, setShowOtherTasks] = useState(false);

  const [existingReport, setExistingReport] = useState(null);
  const [editingExistingReport, setEditingExistingReport] = useState(false);
  const [hoursWorked, setHoursWorked] = useState('8');
  const [completion, setCompletion] = useState('100');
  const [accomplishments, setAccomplishments] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextPlan, setNextPlan] = useState('');
  const [formError, setFormError] = useState('');

  const todayKey = useMemo(() => (isOpen ? getTodayISTKey() : ''), [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;

    const defaultHours = String(
      Math.min(24, Math.max(0.5, Number((workedHours || 0).toFixed(1))))
    );

    setLoading(true);
    setFormError('');
    setSelectedTaskIds([]);
    setEditingExistingReport(false);
    setShowOtherTasks(false);

    Promise.allSettled([
      api.get('/api/tasks'),
      api.get('/api/work-reports/me'),
    ]).then(([tasksRes, reportsRes]) => {
      if (!active) return;

      const allTasks = tasksRes.status === 'fulfilled' ? asArray(tasksRes.value?.data) : [];
      const pending = allTasks.filter((task) => task.status !== 'completed');
      setTasks(pending);

      const reports = reportsRes.status === 'fulfilled' ? asArray(reportsRes.value?.data) : [];
      const currentKey = getTodayISTKey();
      const foundToday = reports.find((r) => String(r.date || '').slice(0, 10) === currentKey) || null;
      setExistingReport(foundToday);

      if (foundToday) {
        setHoursWorked(String(foundToday.hoursWorked ?? defaultHours));
        setCompletion(String(foundToday.completion ?? 100));
        setAccomplishments(foundToday.accomplishments || '');
        setBlockers(foundToday.blockers || '');
        setNextPlan(foundToday.nextPlan || '');
      } else {
        setHoursWorked(defaultHours);
        setCompletion('100');
        setAccomplishments('');
        setBlockers('');
        setNextPlan('');
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [isOpen, workedHours]);

  const { todayTasks, otherTasks } = useMemo(() => {
    if (!todayKey) return { todayTasks: [], otherTasks: [] };
    const todayList = [];
    const otherList = [];

    tasks.forEach((task) => {
      const dueKey = toISTKey(task.dueDate);
      const createdKey = toISTKey(task.createdAt);
      const isDueTodayOrOverdue = Boolean(dueKey && dueKey <= todayKey);
      const isCreatedTodayWithoutDue = !dueKey && createdKey === todayKey;

      if (isDueTodayOrOverdue || isCreatedTodayWithoutDue) {
        todayList.push({
          ...task,
          isOverdue: Boolean(dueKey && dueKey < todayKey),
          isDueToday: Boolean(dueKey && dueKey === todayKey),
        });
      } else {
        otherList.push(task);
      }
    });

    return { todayTasks: todayList, otherTasks: otherList };
  }, [tasks, todayKey]);

  const selectedSet = useMemo(() => new Set(selectedTaskIds), [selectedTaskIds]);

  if (!isOpen) return null;

  const toggleTask = (taskId) => {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleInsertCheckedTasks = () => {
    const selectedTitles = tasks
      .filter((t) => selectedSet.has(t._id))
      .map((t) => `- Completed: ${t.title}`);
    if (selectedTitles.length === 0) return;

    const block = selectedTitles.join('\n');
    setAccomplishments((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return block;
      return `${trimmed}\n${block}`;
    });
    setFormError('');
  };

  const needsReportInput = !existingReport || editingExistingReport;

  const handleConfirm = async ({ skipReport = false } = {}) => {
    setFormError('');

    const shouldSaveReport = needsReportInput && !skipReport;
    if (shouldSaveReport) {
      const trimmedAcc = accomplishments.trim();
      if (trimmedAcc.length < 3 || !/[\p{L}\p{N}]/u.test(trimmedAcc)) {
        setFormError('Please summarize today’s completed work (at least 3 characters), or use "Skip Report".');
        return;
      }
      const parsedHours = Number(hoursWorked);
      if (Number.isNaN(parsedHours) || parsedHours < 0 || parsedHours > 24) {
        setFormError('Hours worked must be between 0 and 24.');
        return;
      }
      const parsedCompletion = Number(completion);
      if (Number.isNaN(parsedCompletion) || parsedCompletion < 0 || parsedCompletion > 100) {
        setFormError('Completion % must be between 0 and 100.');
        return;
      }
    }

    setSaving(true);
    try {
      if (selectedTaskIds.length > 0) {
        await Promise.all(
          selectedTaskIds.map((taskId) =>
            api.patch(`/api/tasks/${taskId}`, { status: 'completed' })
          )
        );
      }

      if (shouldSaveReport) {
        await api.put('/api/work-reports/me', {
          date: todayKey || getTodayISTKey(),
          hoursWorked: Number(hoursWorked),
          completion: Number(completion),
          accomplishments: accomplishments.trim(),
          blockers: blockers.trim(),
          nextPlan: nextPlan.trim(),
        });
      }

      const savedParts = [];
      if (selectedTaskIds.length > 0) {
        savedParts.push(`${selectedTaskIds.length} task${selectedTaskIds.length > 1 ? 's' : ''} completed`);
      }
      if (shouldSaveReport) {
        savedParts.push(existingReport ? 'work report updated' : 'work report saved');
      }
      if (savedParts.length > 0) {
        feedback.success(`Saved: ${savedParts.join(' & ')}.`);
      }

      onClose?.();
      onProceedCheckout?.();
    } catch (err) {
      setFormError(getApiError(err, 'Failed to save your checkout updates. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const renderTaskRow = (task) => {
    const checked = selectedSet.has(task._id);
    const dotColor = PRIORITY_DOT[task.priority] || PRIORITY_DOT.medium;
    return (
      <label
        key={task._id}
        className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
          checked
            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
            : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleTask(task._id)}
          className="mt-0.5 size-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold leading-snug ${
                checked ? 'line-through text-emerald-800 dark:text-emerald-200' : 'text-slate-900 dark:text-white'
              }`}
            >
              {task.title}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {task.isOverdue && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60">
                  Overdue
                </span>
              )}
              {task.isDueToday && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60">
                  Due Today
                </span>
              )}
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium capitalize bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {task.status}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-1 flex-wrap">
            <span className="inline-flex items-center gap-1 capitalize">
              <span className={`size-1.5 rounded-full ${dotColor}`} />
              {task.priority || 'medium'}
            </span>
            {task.dueDate && <span>· Due {formatDate(task.dueDate)}</span>}
            {task.isManagementTask && (
              <span className="text-blue-600 dark:text-blue-400 font-semibold">· Assigned</span>
            )}
          </div>
        </div>
      </label>
    );
  };

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={() => !saving && onClose?.()}
      title="End-of-Day Check-Out Review"
      subtitle="Mark completed tasks (especially today’s) & verify today’s work report before checking out"
      icon={<ClipboardCheck size={18} />}
      size="lg"
      zIndexClass="z-[9994]"
      closeOnBackdrop={false}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={() => onClose?.()}
            className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Stay Punched In
          </button>

          {!loading && needsReportInput && !existingReport && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleConfirm({ skipReport: true })}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              Skip Report &amp; Check Out
            </button>
          )}

          <button
            type="button"
            disabled={loading || saving}
            onClick={() => handleConfirm({ skipReport: false })}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Saving…</span>
              </>
            ) : (
              <span>
                {needsReportInput || selectedTaskIds.length > 0
                  ? 'Save & Check Out'
                  : 'Confirm Check Out'}
              </span>
            )}
          </button>
        </>
      }
    >
      {loading ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={20} className="animate-spin text-blue-600" />
          <span>Loading your pending tasks and today’s work report…</span>
        </div>
      ) : (
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          {/* Section 1: Pending Tasks Review (Today's first) */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Pending Tasks — Which ones did you finish?</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Check completed tasks below to update your task board automatically.
                </p>
              </div>
              {selectedTaskIds.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                  {selectedTaskIds.length} marked done
                </span>
              )}
            </div>

            {/* Today's Pending Tasks */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                <span>Today’s &amp; Due Tasks ({todayTasks.length})</span>
              </div>
              {todayTasks.length > 0 ? (
                <div className="space-y-1.5">{todayTasks.map(renderTaskRow)}</div>
              ) : (
                <div className="p-2.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/30 text-[11px] text-slate-500 text-center">
                  No pending tasks scheduled specifically for today.
                </div>
              )}
            </div>

            {/* Other Pending Tasks */}
            {otherTasks.length > 0 && (
              <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowOtherTasks((prev) => !prev)}
                  className="w-full flex items-center justify-between py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <span>Other Pending Tasks ({otherTasks.length})</span>
                  {showOtherTasks ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {showOtherTasks && (
                  <div className="space-y-1.5 mt-1.5">{otherTasks.map(renderTaskRow)}</div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Today's Work Report */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText size={15} className="text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Today’s Work Report
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {existingReport
                      ? 'Your work report for today is already submitted.'
                      : 'Submit today’s accomplishments before ending your shift.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    existingReport
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                  }`}
                >
                  {existingReport ? 'Submitted' : 'Pending'}
                </span>
                {existingReport && (
                  <button
                    type="button"
                    onClick={() => setEditingExistingReport((prev) => !prev)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {editingExistingReport ? 'Keep Existing' : 'Edit'}
                  </button>
                )}
              </div>
            </div>

            {existingReport && !editingExistingReport ? (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs space-y-1.5">
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span>Hours: <strong className="text-slate-900 dark:text-white">{existingReport.hoursWorked}h</strong></span>
                  <span>•</span>
                  <span>Completion: <strong className="text-emerald-600 dark:text-emerald-400">{existingReport.completion}%</strong></span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {existingReport.accomplishments}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Hours Worked
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="24"
                      value={hoursWorked}
                      onChange={(e) => setHoursWorked(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Completion %
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={completion}
                      onChange={(e) => setCompletion(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Accomplishments Today <span className="text-rose-500">*</span>
                    </label>
                    {selectedTaskIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleInsertCheckedTasks}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <Sparkles size={11} />
                        <span>Insert {selectedTaskIds.length} checked task{selectedTaskIds.length > 1 ? 's' : ''}</span>
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={accomplishments}
                    onChange={(e) => {
                      setAccomplishments(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="Summarize what you worked on and completed today..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Blockers (Optional)
                    </label>
                    <input
                      type="text"
                      value={blockers}
                      onChange={(e) => setBlockers(e.target.value)}
                      placeholder="Any issues or waiting items..."
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Plan for Tomorrow (Optional)
                    </label>
                    <input
                      type="text"
                      value={nextPlan}
                      onChange={(e) => setNextPlan(e.target.value)}
                      placeholder="Next priorities..."
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {formError && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
        </div>
      )}
    </PopupModal>
  );
};

export default CheckOutSummaryModal;
