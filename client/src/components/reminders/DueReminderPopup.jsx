import { BellRing } from 'lucide-react';
import PopupModal from '../common/PopupModal';

export const formatReminderDateTime = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return d.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const DueReminderPopup = ({
  reminder,
  queueCount = 1,
  onDismiss,
  onSnooze,
  busy = false,
}) => {
  if (!reminder) return null;

  const timeText = formatReminderDateTime(reminder.remindAt);
  const subtitle = queueCount > 1 ? `${timeText} · 1 of ${queueCount} queued` : timeText;

  return (
    <PopupModal
      isOpen={Boolean(reminder)}
      onClose={() => !busy && onDismiss?.(reminder._id)}
      title="Personal Reminder"
      subtitle={subtitle}
      icon={<BellRing size={18} />}
      size="sm"
      zIndexClass="z-[9995]"
      closeOnBackdrop={false}
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSnooze?.(reminder._id, 10)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50 transition-colors"
          >
            Snooze 10m
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDismiss?.(reminder._id)}
            style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-95 cursor-pointer disabled:opacity-50 transition-opacity"
          >
            {queueCount > 1 ? 'OK · Next' : 'Dismiss'}
          </button>
        </>
      }
    >
      <div className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
        {reminder.reason && (
          <div className="font-semibold text-slate-900 dark:text-white text-sm leading-snug">
            {reminder.reason}
          </div>
        )}
        {reminder.description ? (
          <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3">
            {reminder.description}
          </p>
        ) : !reminder.reason ? (
          <p className="text-slate-600 dark:text-slate-300">
            Your scheduled reminder for{' '}
            <strong className="text-slate-900 dark:text-white">
              {timeText}
            </strong>{' '}
            is due now.
          </p>
        ) : null}
      </div>
    </PopupModal>
  );
};

export default DueReminderPopup;
