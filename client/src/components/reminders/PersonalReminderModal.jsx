import { useEffect, useState } from 'react';
import { AlarmClock, Check, Clock, Plus, Trash2 } from 'lucide-react';
import { feedback } from '../../lib/feedback';
import PopupModal from '../common/PopupModal';
import { formatReminderDateTime } from './DueReminderPopup';

const getDefaultDate = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getDefaultTime = () => {
  const soon = new Date(Date.now() + 15 * 60 * 1000);
  const h = String(soon.getHours()).padStart(2, '0');
  const min = String(soon.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
};

const PersonalReminderModal = ({
  isOpen,
  onClose,
  items = [],
  loading = false,
  saving = false,
  onRefresh,
  onCreate,
  onDismiss,
  onDelete,
}) => {
  const [date, setDate] = useState(getDefaultDate);
  const [time, setTime] = useState(getDefaultTime);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    setDate(getDefaultDate());
    setTime(getDefaultTime());
    setReason('');
    setNowMs(Date.now());
    onRefresh?.();
  }, [isOpen, onRefresh]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      feedback.warning('Please enter a reason (reminder for what) of at least 2 characters');
      return;
    }
    if (!date || !time) {
      feedback.warning('Please select both date and time');
      return;
    }

    const combined = new Date(`${date}T${time}`);
    if (Number.isNaN(combined.getTime())) {
      feedback.warning('Please enter a valid date and time');
      return;
    }

    const confirmed = await feedback.confirm(
      `Create reminder "${cleanReason}" for ${formatReminderDateTime(combined)}?`,
      { title: 'Add Personal Reminder', confirmLabel: 'Add Reminder', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;

    const created = await onCreate?.({
      remindAt: combined.toISOString(),
      reason: cleanReason,
      description: description.trim(),
    });
    if (created) {
      setReason('');
      setDescription('');
      setNowMs(Date.now());
    }
  };

  const handleDeleteClick = async (item) => {
    const label = item.reason || item.description || formatReminderDateTime(item.remindAt);
    const confirmed = await feedback.confirm(
      `Delete reminder "${label}"?`,
      { title: 'Delete Reminder', confirmLabel: 'Delete', cancelLabel: 'Cancel', tone: 'danger' }
    );
    if (!confirmed) return;
    onDelete?.(item._id);
  };

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={onClose}
      title="Personal Reminders"
      icon={<AlarmClock size={18} />}
      size="md"
      zIndexClass="z-50"
    >
      <div className="space-y-4">
        <form
          onSubmit={handleSubmit}
          className="space-y-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5"
        >
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Reminder Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reminder for what? (e.g., Call candidate, Follow up payroll, Interview review)"
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--erp-primary,#2563eb)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--erp-primary,#2563eb)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Time <span className="text-rose-500">*</span>
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--erp-primary,#2563eb)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Description <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What should we remind you about?"
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[var(--erp-primary,#2563eb)] resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} />
              <span>{saving ? 'Saving…' : 'Add Reminder'}</span>
            </button>
          </div>
        </form>

        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-0.5">
            <span>Your Reminders</span>
            <span>{items.length}</span>
          </div>

          {loading ? (
            <p className="text-xs text-slate-400 py-4 text-center">Loading reminders…</p>
          ) : items.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No personal reminders yet.
            </p>
          ) : (
            items.map((item) => {
              const isDismissed = item.status === 'dismissed';
              const isDue = !isDismissed && new Date(item.remindAt).getTime() <= nowMs;
              return (
                <div
                  key={item._id}
                  className="flex items-start justify-between gap-2.5 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                        <Clock size={12} className="text-slate-400 shrink-0" />
                        {formatReminderDateTime(item.remindAt)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isDismissed
                            ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            : isDue
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {isDismissed ? 'Dismissed' : isDue ? 'Due' : 'Scheduled'}
                      </span>
                    </div>
                    {item.reason && (
                      <p className="font-semibold text-slate-900 dark:text-white break-words">
                        {item.reason}
                      </p>
                    )}
                    {item.description && (
                      <p className="text-slate-600 dark:text-slate-300 break-words">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isDismissed && (
                      <button
                        type="button"
                        onClick={() => onDismiss?.(item._id)}
                        title="Mark dismissed"
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer transition-colors"
                      >
                        <Check size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(item)}
                      title="Delete reminder"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </PopupModal>
  );
};

export default PersonalReminderModal;
