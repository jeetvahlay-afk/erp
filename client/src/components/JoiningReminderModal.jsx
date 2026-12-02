import { useEffect } from 'react';
import { CalendarDays, X } from 'lucide-react';

const JoiningReminderModal = ({ reminder, isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !reminder?.hasReminder) return null;

  const todayTimes = Array.isArray(reminder.todayTimes) ? reminder.todayTimes : [];
  const times = Array.isArray(reminder.times) ? reminder.times : [];
  const milestones = Array.isArray(reminder.milestones) ? reminder.milestones : [];
  const hasTodayJoining = todayTimes.length > 0;
  const hasTomorrowJoining = times.length > 0;
  const hasMilestones = milestones.length > 0;

  if (!hasTodayJoining && !hasTomorrowJoining && !hasMilestones) return null;

  const activeSectionsCount = Number(hasTodayJoining) + Number(hasTomorrowJoining) + Number(hasMilestones);
  const title = activeSectionsCount > 1
    ? 'HR Reminder'
    : hasTodayJoining
      ? 'Today is a Joining Date'
      : hasTomorrowJoining
        ? 'Tomorrow is a Joining Date'
        : 'Training & Probation Update';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hr-joining-reminder-title"
      className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    >
      <div
        style={{ borderRadius: 'var(--erp-radius, 14px)' }}
        className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 animate-notification-pop"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              style={{
                backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 12%, transparent)',
                color: 'var(--erp-primary, #2563eb)',
              }}
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            >
              <CalendarDays size={18} />
            </div>
            <h2
              id="hr-joining-reminder-title"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          {hasTodayJoining && (
            <p>
              Joining scheduled for today:{' '}
              <strong className="text-slate-900 dark:text-white">
                {reminder.todayFormattedDate || reminder.todayDate} — {todayTimes.join(', ')}
              </strong>
            </p>
          )}
          {hasTomorrowJoining && (
            <p>
              Joining scheduled for tomorrow:{' '}
              <strong className="text-slate-900 dark:text-white">
                {reminder.formattedDate || reminder.tomorrowDate} — {times.join(', ')}
              </strong>
            </p>
          )}
          {milestones.map((item) => (
            <p key={item.id || item.text} className="text-slate-700 dark:text-slate-200 font-medium">
              {item.text}
            </p>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};

export default JoiningReminderModal;
