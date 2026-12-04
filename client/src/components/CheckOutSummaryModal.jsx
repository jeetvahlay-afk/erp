import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Loader2,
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
  const workedHoursRef = useRef(workedHours);
  useEffect(() => {
    workedHoursRef.current = workedHours;
  }, [workedHours]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;

    const defaultHours = String(
      Math.min(24, Math.max(0.5, Number((workedHoursRef.current || 0).toFixed(1))))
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
  }, [isOpen]);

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
        className={`flex items-start gap-2.5 px-3 py-2 cursor-pointer select-none transition-colors ${
          checked
            ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleTask(task._id)}
          className="mt-0.5 size-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
        />
        <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span
              className={`block text-xs font-medium truncate ${
                checked ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {task.title}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 capitalize">
              <span className={`size-1.5 rounded-full ${dotColor}`} />
              <span>{task.priority || 'medium'}</span>
              {task.dueDate && <span>· {formatDate(task.dueDate)}</span>}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {task.isOverdue && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                Overdue
              </span>
            )}
            {task.isDueToday && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                Today
              </span>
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
      title="Check Out"
      subtitle="Review pending tasks and today’s work report"
      icon={<ClipboardCheck size={17} />}
      size="lg"
      zIndexClass="z-[9994]"
      closeOnBackdrop={false}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={() => onClose?.()}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>

          {!loading && needsReportInput && !existingReport && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleConfirm({ skipReport: true })}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Skip Report
            </button>
          )}

          <button
            type="button"
            disabled={loading || saving}
            onClick={() => handleConfirm({ skipReport: false })}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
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
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin text-blue-600" />
          <span>Loading tasks &amp; work report…</span>
        </div>
      ) : (
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-0.5">
          {/* Pending Tasks */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Today’s Pending Tasks ({todayTasks.length})
              </span>
              {selectedTaskIds.length > 0 && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {selectedTaskIds.length} completed
                </span>
              )}
            </div>

            {todayTasks.length > 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {todayTasks.map(renderTaskRow)}
              </div>
            ) : (
              <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                No pending tasks due today.
              </div>
            )}

            {otherTasks.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowOtherTasks((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showOtherTasks ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>Other Pending Tasks ({otherTasks.length})</span>
                </button>
                {showOtherTasks && (
                  <div className="mt-1.5 rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {otherTasks.map(renderTaskRow)}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800" />

          {/* Today's Work Report */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Today’s Work Report
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    existingReport
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  }`}
                >
                  {existingReport ? 'Submitted' : 'Not Submitted'}
                </span>
                {existingReport && (
                  <button
                    type="button"
                    onClick={() => setEditingExistingReport((prev) => !prev)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {editingExistingReport ? 'Cancel Edit' : 'Edit'}
                  </button>
                )}
              </div>
            </div>

            {existingReport && !editingExistingReport ? (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
                <div className="text-[11px] text-slate-500">
                  {existingReport.hoursWorked}h logged · {existingReport.completion}% completion
                </div>
                <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line">
                  {existingReport.accomplishments}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Hours Worked
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="24"
                      value={hoursWorked}
                      onChange={(e) => setHoursWorked(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Completion %
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={completion}
                      onChange={(e) => setCompletion(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Work Summary <span className="text-rose-500">*</span>
                    </label>
                    {selectedTaskIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleInsertCheckedTasks}
                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        + Add checked tasks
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
                    placeholder="What did you complete today?"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Blockers (Optional)
                    </label>
                    <input
                      type="text"
                      value={blockers}
                      onChange={(e) => setBlockers(e.target.value)}
                      placeholder="Any blockers"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Next Plan (Optional)
                    </label>
                    <input
                      type="text"
                      value={nextPlan}
                      onChange={(e) => setNextPlan(e.target.value)}
                      placeholder="Tomorrow’s plan"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {formError && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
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
