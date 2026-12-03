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
            className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Stay Punched In
          </button>
          <button
            type="button"
            disabled={trimmed.length < 10 || submitting}
            onClick={handleConfirmSubmit}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
        <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-amber-700 dark:text-amber-300">Net Hours Worked So Far:</span>
            <strong className="font-bold">{Number(workedHours || 0).toFixed(2)} hrs</strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-amber-700 dark:text-amber-300">Minimum Shift Threshold:</span>
            <strong className="font-bold">{Number(minHours || 7.5).toFixed(1)} hrs</strong>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
            Quick Select Common Reasons:
          </label>
          <div className="flex flex-wrap gap-1.5">
            {EARLY_CHECKOUT_REASONS.map((pill) => (
              <button
                key={pill}
                type="button"
                onClick={() => handleSelectPill(pill)}
                className="px-2.5 py-1 rounded-xl text-[11px] font-medium bg-slate-100 hover:bg-amber-100 hover:text-amber-800 dark:bg-slate-800 dark:hover:bg-amber-900/40 dark:text-slate-300 dark:hover:text-amber-200 border border-slate-200/70 dark:border-slate-700 transition-colors cursor-pointer"
              >
                + {pill}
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
            className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-none transition-all"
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
