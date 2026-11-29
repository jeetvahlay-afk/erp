import { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, RefreshCw } from 'lucide-react';
import api, { getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import { Modal, ToolbarButton } from './ui/EnterpriseUI';

const generateTempPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const ResetCandidatePasswordModal = ({ candidate, onClose }) => {
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (candidate) {
      setNewPassword(generateTempPassword());
      setShowPassword(true);
      setSendEmail(Boolean(candidate.email));
    }
  }, [candidate]);

  if (!candidate) return null;

  const handleReset = async () => {
    if (!newPassword.trim() || newPassword.trim().length < 6) {
      feedback.error('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/api/assessment/admin/reset-password', {
        candidateId: candidate._id,
        email: candidate.email,
        candidateCode: candidate.candidateCode,
        newPassword: newPassword.trim(),
        sendEmail,
      });
      feedback.success(res.data?.message || 'Candidate password reset successfully.');
      onClose();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to reset candidate password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(candidate)}
      title="Reset Assessment & Pre-Joining Password"
      subtitle={`${candidate.candidateName || 'Candidate'}${candidate.email ? ` · ${candidate.email}` : ''}`}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <ToolbarButton onClick={onClose}>Cancel</ToolbarButton>
          <ToolbarButton primary disabled={submitting} onClick={handleReset}>
            {submitting ? 'Resetting…' : 'Reset Password'}
          </ToolbarButton>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Candidate:</span>
            <span className="font-bold text-slate-900 dark:text-white">{candidate.candidateName || '—'}</span>
          </div>
          {candidate.candidateCode && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Candidate ID:</span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                {candidate.candidateCode}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Email:</span>
            <span className="font-medium text-slate-700 dark:text-slate-300">{candidate.email || 'Not set'}</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <KeyRound size={13} className="text-indigo-500" />
              New Password <span className="text-rose-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setNewPassword(generateTempPassword())}
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw size={11} />
              Generate
            </button>
          </div>
          <div className="relative flex items-center gap-1.5">
            <div className="relative flex-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 pr-9 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(newPassword);
                feedback.success('Password copied to clipboard');
              }}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 hover:text-blue-600 cursor-pointer"
              title="Copy password"
            >
              <Copy size={14} />
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={sendEmail}
            disabled={!candidate.email}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
          />
          <span>Email new login credentials to candidate</span>
        </label>
      </div>
    </Modal>
  );
};

export default ResetCandidatePasswordModal;
