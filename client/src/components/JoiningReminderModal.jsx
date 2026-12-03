import { ArrowRight, CalendarDays } from 'lucide-react';
import PopupModal from './common/PopupModal';

const JoiningReminderModal = ({
  item,
  reminder,
  queueCount = 1,
  isOpen,
  onClose,
  onNavigate,
}) => {
  if (!isOpen) return null;

  const renderBody = () => {
    if (item?.kind === 'hr-today') {
      return (
        <p>
          Joining scheduled for today:{' '}
          <strong className="text-slate-900 dark:text-white">
            {item.dateLabel} — {(item.times || []).join(', ')}
          </strong>
        </p>
      );
    }

    if (item?.kind === 'hr-tomorrow') {
      return (
        <p>
          Joining scheduled for tomorrow:{' '}
          <strong className="text-slate-900 dark:text-white">
            {item.dateLabel} — {(item.times || []).join(', ')}
          </strong>
        </p>
      );
    }

    if (item?.kind === 'hr-milestone') {
      return (
        <p className="text-slate-700 dark:text-slate-200 font-medium">
          {item.text}
        </p>
      );
    }

    if (!reminder?.hasReminder) return null;
    const todayTimes = Array.isArray(reminder.todayTimes) ? reminder.todayTimes : [];
    const times = Array.isArray(reminder.times) ? reminder.times : [];
    const milestones = Array.isArray(reminder.milestones) ? reminder.milestones : [];

    return (
      <>
        {todayTimes.length > 0 && (
          <p>
            Joining scheduled for today:{' '}
            <strong className="text-slate-900 dark:text-white">
              {reminder.todayFormattedDate || reminder.todayDate} — {todayTimes.join(', ')}
            </strong>
          </p>
        )}
        {times.length > 0 && (
          <p>
            Joining scheduled for tomorrow:{' '}
            <strong className="text-slate-900 dark:text-white">
              {reminder.formattedDate || reminder.tomorrowDate} — {times.join(', ')}
            </strong>
          </p>
        )}
        {milestones.map((m) => (
          <p key={m.id || m.text} className="text-slate-700 dark:text-slate-200 font-medium">
            {m.text}
          </p>
        ))}
      </>
    );
  };

  const body = renderBody();
  if (!body) return null;

  const title = item?.title || 'HR Reminder';
  const targetLink = item?.link || '';
  const actionLabel = item?.actionLabel || 'View Details';

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={queueCount > 1 ? `1 of ${queueCount} queued notifications` : undefined}
      icon={<CalendarDays size={18} />}
      size="sm"
      zIndexClass="z-[9990]"
      closeOnBackdrop={false}
      footer={
        <>
          {targetLink && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(targetLink)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <span>{actionLabel}</span>
              <ArrowRight size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
          >
            {queueCount > 1 ? 'OK · Next' : 'OK'}
          </button>
        </>
      }
    >
      <div className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
        {body}
      </div>
    </PopupModal>
  );
};

export default JoiningReminderModal;
