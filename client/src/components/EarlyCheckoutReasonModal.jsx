import { useEffect, useState } from 'react';
import { Clock, Loader2 } from 'lucide-react';
import PopupModal from './common/PopupModal';

const EARLY_CHECKOUT_REASONS = [
  'Medical / Health Appointment',
  'Personal / Family Emergency',
  'Half-Day Leave Approved',
  'Prior Approval from Manager',
  'Assigned Work Completed Early',
  'Travel / Urgent Errand',
];

const EarlyCheckoutReasonModal = ({
  isOpen,
  onClose,
  onSubmit,
  workedHours = 0,
  minHours = 7.5,
  submitting = false,
  serverError = '',
}) => {
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setReason('');
    setLocalError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmed = reason.trim();
  const displayError = localError || serverError;

  const handleSelectPill = (pill) => {
    setReason((prev) => {
      if (!prev.trim()) return pill;
      if (prev.includes(pill)) return prev;
      return `${prev}, ${pill}`;
    });
    setLocalError('');
  };

  const handleConfirmSubmit = () => {
    if (trimmed.length < 10) {
      setLocalError('Please provide a clear explanation with at least 10 characters.');
      return;
    }
    setLocalError('');
    onSubmit?.(trimmed);
  };

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={() => !submitting && onClose?.()}
      title="Early Check-Out Reason Required"
      subtitle={`Worked ${Number(workedHours || 0).toFixed(2)}h of ${Number(minHours || 7.5).toFixed(1)}h minimum shift hours`}
      icon={<Clock size={18} />}
      size="md"
      zIndexClass="z-[9995]"
      closeOnBackdrop={false}
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onClose?.()}
            className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Stay Punched In
          </button>
          <button
            type="button"
            disabled={trimmed.length < 10 || submitting}
            onClick={handleConfirmSubmit}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Checking Out…</span>
              </>
            ) : (
              <span>Submit Reason &amp; Check Out</span>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 rounded-lg border border-slate-200 dark:border-slate-700 divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden">
          <div className="px-3 py-2.5">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-1">Hours worked</p>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{Number(workedHours || 0).toFixed(2)} hrs</p>
          </div>
          <div className="px-3 py-2.5">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-1">Minimum shift</p>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{Number(minHours || 7.5).toFixed(1)} hrs</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            Common reasons
          </label>
          <div className="flex flex-wrap gap-2">
            {EARLY_CHECKOUT_REASONS.map((pill) => (
              <button
                key={pill}
                type="button"
                onClick={() => handleSelectPill(pill)}
                className="px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                {pill}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="early-checkout-reason-input"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            Reason for Early Check-Out <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="early-checkout-reason-input"
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (localError) setLocalError('');
            }}
            placeholder="Explain why you are checking out before completing 7.5 working hours..."
            className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-300 dark:border-slate-700 text-xs leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 resize-none transition-all"
          />
          <div className="flex items-center justify-between mt-1 text-[11px]">
            {displayError ? (
              <span className="text-rose-600 dark:text-rose-400 font-medium">{displayError}</span>
            ) : (
              <span className="text-slate-400">Your manager and HR will be notified.</span>
            )}
            <span className={trimmed.length >= 10 ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
              {trimmed.length} / 10 min chars
            </span>
          </div>
        </div>
      </div>
    </PopupModal>
  );
};

export default EarlyCheckoutReasonModal;
