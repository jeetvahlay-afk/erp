import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Briefcase,
  Building,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  PhoneCall,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import api, { downloadProtectedFile, getApiError, openProtectedFile } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  StatusBadge,
  ToolbarButton,
  formatDate,
} from '../components/ui/EnterpriseUI';
import {
  getStageKeyForStatus,
  getCandidateStageLevel,
  BASE_STAGE_DEFINITIONS,
  REJECTION_STAGE_DEF,
  COMMON_REJECTION_REASONS,
  TRAINING_EXTENSION_DAY_OPTIONS,
  TRAINING_EXTENSION_REASONS,
  isCandidateTrainingEligibleForSecondChance,
} from '../components/CandidateDetailsModal';
import SecondChanceReassignFields from '../components/recruitment/SecondChanceReassignFields';

const STAGE_DEFINITIONS = BASE_STAGE_DEFINITIONS;

const getStatusTone = (status) => {
  const norm = String(status || '').toLowerCase().trim();
  if (norm.includes('reschedule') || norm === 'pending' || norm.includes('pending') || norm.includes('yellow') || norm.includes('probation')) return 'warning';
  if (norm.includes('green') || norm.includes('selected') || norm.includes('completed') || norm.includes('joined')) return 'success';
  if (norm.includes('red') || norm.includes('rejected') || norm.includes('ineligible') || norm.includes('left') || norm.includes('discontinued')) return 'danger';
  return 'info';
};

const InterviewDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [now] = useState(() => Date.now());

  const [interview, setInterview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Contact actions
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Stage notes management
  const [activeNotesStage, setActiveNotesStage] = useState('daily');
  const [stageNotes, setStageNotes] = useState({});
  const [savingNotes, setSavingNotes] = useState(false);
  const [advancingStage, setAdvancingStage] = useState(false);

  // Reject / 2nd Chance (Extend Training) modal
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [decisionModalMode, setDecisionModalMode] = useState('reject'); // 'reject' | 'extend'
  const [rejectionReason, setRejectionReason] = useState('Assessment Score Below Criteria');
  const [customRejectionNote, setCustomRejectionNote] = useState('');
  const [extendDays, setExtendDays] = useState(4);
  const [extendReason, setExtendReason] = useState('');
  const [extendDepartment, setExtendDepartment] = useState('');
  const [extendRole, setExtendRole] = useState('');
  const [savingReject, setSavingReject] = useState(false);
  const [probationDeciding, setProbationDeciding] = useState(false);

  const handleProbationDecision = async (decision, extraPayload = {}) => {
    const label = decision === 'probation'
      ? 'move this candidate to Probation'
      : decision === 'extend'
      ? `extend training for "${interview.candidateName}" by +${extraPayload.extraDays || 4} day(s)`
      : `record decision "${decision}"`;
    const confirmed = await feedback.confirm(
      `Are you sure you want to ${label} for "${interview.candidateName}"?`,
      { title: 'Confirm Training Decision', confirmLabel: 'Confirm', cancelLabel: 'Cancel', tone: decision === 'ineligible' ? 'danger' : 'warning' }
    );
    if (!confirmed) return;
    setProbationDeciding(true);
    try {
      const res = await api.post(`/api/interviews/${interview._id}/probation-decision`, {
        decision,
        ...extraPayload,
      });
      setInterview(res.data?.candidate || { ...interview, status: decision === 'probation' ? 'Moved to Probation' : interview.status });
      feedback.success(res.data?.message || 'Decision recorded successfully');
      setRejectModalOpen(false);
      loadInterview();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to record probation decision'));
    } finally {
      setProbationDeciding(false);
    }
  };

  const loadInterview = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const { data } = await api.get(`/api/interviews/${id}`);
      setInterview(data);

      const notesMap = data.stageNotes && typeof data.stageNotes === 'object' ? { ...data.stageNotes } : {};
      const currentStageKey = getStageKeyForStatus(data.status);
      if (!notesMap[currentStageKey] && (data.comments || data.remarks)) {
        notesMap[currentStageKey] = data.comments || data.remarks;
      }
      setStageNotes(notesMap);
      setActiveNotesStage(currentStageKey);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load candidate information.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadInterview();
  }, [loadInterview]);

  const copyEmail = () => {
    if (!interview?.email) return;
    navigator.clipboard.writeText(interview.email);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
    feedback.success('Email copied to clipboard');
  };

  const copyPhone = () => {
    if (!interview?.phoneNumber) return;
    navigator.clipboard.writeText(interview.phoneNumber);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
    feedback.success('Phone number copied to clipboard');
  };

  // Determine the next pipeline stage based on current status
  const getNextStageInfo = () => {
    const s = String(interview?.status || '').toLowerCase().trim();
    if (
      s.includes('new candidate') ||
      s.includes('interview scheduled') ||
      s.includes('reschedule') ||
      s.includes('no response')
    ) {
      return { label: 'Move to Assessment', nextStatus: 'Pending', nextStage: 'Assessment Update' };
    }
    if (s === 'pending') {
      return { label: 'Start Assessment (Running)', nextStatus: 'Running', nextStage: 'Assessment Update' };
    }
    if (s === 'running') {
      return { label: 'Mark as Green (Passed)', nextStatus: 'Green', nextStage: 'Assessment Update' };
    }
    if (['green', 'yellow', 'red', 'assessment done'].includes(s) || s.includes('assessment')) {
      return { label: 'Move to 1st Round', nextStatus: '1st Round', nextStage: 'Interview Candidate Updates' };
    }
    if (s.includes('1st round')) return { label: 'Move to 2nd Round', nextStatus: '2nd Round', nextStage: 'Interview Candidate Updates' };
    if (s.includes('2nd round')) return { label: 'Select Candidate', nextStatus: 'Selected', nextStage: 'Interview Candidate Updates' };
    if (s.includes('selected')) return { label: 'Enroll in Training', nextStatus: 'Ongoing', nextStage: 'Training Candidates' };
    if (s.includes('ongoing') || s.includes('in training')) return { label: 'Move to Probation', nextStatus: 'Moved to Probation', nextStage: 'Training Candidates' };
    if (s.includes('probation')) return { label: 'Mark as Completed', nextStatus: 'Completed', nextStage: 'Training Candidates' };
    if (s.includes('completed')) return { label: 'Onboard Employee', nextStatus: 'Joined', nextStage: 'Joined Candidates' };
    return { label: 'Move to 1st Round', nextStatus: '1st Round', nextStage: 'Interview Candidate Updates' };
  };

  const handleSetAssessmentStatus = async (newStatus) => {
    const isRejected = String(newStatus).toLowerCase() === 'red';
    const confirmed = await feedback.confirm(
      `Update assessment status of "${interview.candidateName}" to "${newStatus}"?`,
      {
        title: 'Update Assessment Status',
        confirmLabel: 'Update',
        cancelLabel: 'Cancel',
        tone: isRejected ? 'danger' : 'warning',
      }
    );
    if (!confirmed) return;
    try {
      const { data } = await api.put(`/api/interviews/${interview._id}`, {
        ...interview,
        status: newStatus,
        stage: 'Assessment Update',
      });
      setInterview(data);
      feedback.success(`Assessment status updated to "${newStatus}"`);
    } catch {
      feedback.error('Failed to update assessment status');
    }
  };

  const handleSaveNotes = async () => {
    const confirmed = await feedback.confirm(
      `Save interview notes for "${interview.candidateName}"?`,
      { title: 'Save Notes', confirmLabel: 'Save', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setSavingNotes(true);
    try {
      const currentNote = stageNotes[activeNotesStage] || '';
      const updatedStageNotes = {
        ...stageNotes,
        [activeNotesStage]: currentNote,
      };

      const { data } = await api.put(`/api/interviews/${interview._id}`, {
        ...interview,
        stageNotes: updatedStageNotes,
        comments: currentNote,
        remarks: currentNote,
      });

      setInterview(data);
      const activeDef = STAGE_DEFINITIONS.find((s) => s.key === activeNotesStage);
      feedback.success(`${activeDef?.shortLabel || 'Stage'} notes saved`);
    } catch {
      feedback.error('Unable to save interview notes');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAdvanceStage = async () => {
    const nextStage = getNextStageInfo();
    const confirmed = await feedback.confirm(
      `Advance "${interview.candidateName}" to "${nextStage.nextStatus}"?`,
      { title: 'Advance Stage', confirmLabel: 'Advance', cancelLabel: 'Cancel', tone: 'warning' }
    );
    if (!confirmed) return;
    setAdvancingStage(true);
    try {
      const nextKey = getStageKeyForStatus(nextStage.nextStatus);
      const updatedStageNotes = { ...stageNotes };
      const nextStageNote = updatedStageNotes[nextKey] || '';

      const { data } = await api.put(`/api/interviews/${interview._id}`, {
        ...interview,
        status: nextStage.nextStatus,
        stage: nextStage.nextStage,
        stageNotes: updatedStageNotes,
        comments: nextStageNote,
        remarks: nextStageNote,
      });

      setInterview(data);
      setActiveNotesStage(nextKey);
      feedback.success(`Candidate advanced to "${nextStage.nextStatus}"`);
    } catch {
      feedback.error('Failed to advance candidate status');
    } finally {
      setAdvancingStage(false);
    }
  };

  const handleOpenRejectModal = () => {
    setDecisionModalMode(canExtendTraining ? 'choose' : 'reject');
    setRejectionReason('Assessment Score Below Criteria');
    setCustomRejectionNote('');
    setExtendDays(4);
    setExtendReason('');
    setExtendDepartment(interview?.department || 'Technology');
    setExtendRole(interview?.candidatePost || interview?.positionAppliedFor || '');
    setRejectModalOpen(true);
  };

  const handleConfirmExtendTraining = async () => {
    const cleanReason = extendReason.trim();
    const numericDays = Math.min(Math.max(Number(extendDays) || 0, 1), 30);
    if (!cleanReason || cleanReason.length < 2) {
      feedback.error('Please enter a reason for giving a 2nd chance and extending training.');
      return;
    }
    await handleProbationDecision('extend', {
      extraDays: numericDays,
      reason: cleanReason,
      ...(extendDepartment ? { department: extendDepartment } : {}),
      ...(extendRole.trim() ? { candidatePost: extendRole.trim() } : {}),
    });
  };

  const handleConfirmReject = async () => {
    const fullReason = [rejectionReason, customRejectionNote.trim()].filter(Boolean).join(' — ');
    const confirmed = await feedback.confirm(
      `Mark "${interview.candidateName}" as Rejected?`,
      { title: 'Confirm Rejection', confirmLabel: 'Reject Candidate', cancelLabel: 'Cancel', tone: 'danger' }
    );
    if (!confirmed) return;

    setSavingReject(true);
    try {
      const updatedStageNotes = {
        ...stageNotes,
        rejected: fullReason,
      };

      const { data } = await api.put(`/api/interviews/${interview._id}`, {
        ...interview,
        status: 'Rejected',
        stage: 'Interview Candidate Updates',
        stageNotes: updatedStageNotes,
        comments: `[Rejected at ${interview.stage || 'Recruitment'}] ${fullReason}`,
        remarks: `[Rejected at ${interview.stage || 'Recruitment'}] ${fullReason}`,
      });

      setInterview(data);
      setStageNotes(updatedStageNotes);
      setActiveNotesStage('rejected');
      setRejectModalOpen(false);
      feedback.info(`Candidate marked as Rejected`);
    } catch {
      feedback.error('Failed to update candidate status');
    } finally {
      setSavingReject(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await feedback.confirm(
      `Permanently delete candidate "${interview.candidateName}"? This cannot be undone.`,
      { title: 'Delete Candidate', confirmLabel: 'Delete', cancelLabel: 'Cancel', tone: 'danger' }
    );
    if (!confirmed) return;
    try {
      await api.delete(`/api/interviews/${interview._id}`);
      feedback.success('Candidate deleted successfully');
      navigate('/manage-interviews');
    } catch {
      feedback.error('Failed to delete candidate');
    }
  };

  if (loading) return <LoadingState label="Loading candidate profile…" />;
  if (error) return <ErrorState message={error} retry={loadInterview} />;
  if (!interview) {
    return (
      <EmptyState
        title="Candidate not found"
        message="This recruitment record is no longer available."
        action={
          <ToolbarButton icon={ArrowLeft} onClick={() => navigate('/manage-interviews')}>
            Back to Candidates
          </ToolbarButton>
        }
      />
    );
  }

  const cleanPhone = interview.phoneNumber ? String(interview.phoneNumber).replace(/[^0-9+]/g, '') : '';
  const nextStage = getNextStageInfo();

  const trainingStart =
    interview?.trainingStartDate ||
    interview?.candidateJoinedOn ||
    interview?.joiningDateProvided ||
    interview?.entryDate;
  const trainingTargetDays = Math.max(1, Number(interview?.trainingDurationDays) || 8);
  const canExtendTraining = isCandidateTrainingEligibleForSecondChance(interview);
  const isDroppedOrRejected = ['rejected', 'ineligible', 'left', 'discontinued'].includes(
    String(interview?.status || '').toLowerCase().trim()
  );
  const isTrainingStage =
    !isDroppedOrRejected &&
    (String(interview?.stage || '').toLowerCase().includes('training') ||
      String(interview?.status || '').toLowerCase().includes('training') ||
      String(interview?.status || '').toLowerCase().includes('ongoing'));
  const isProbationStatus = String(interview?.status || '').toLowerCase().includes('probation');
  const daysInTraining = trainingStart
    ? Math.max(0, Math.floor((now - new Date(trainingStart).getTime()) / (24 * 60 * 60 * 1000)))
    : 0;

  const isJoinedOrCompleted = ['joined', 'completed'].includes(
    String(interview?.status || '').toLowerCase().trim()
  );

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-16">
      {/* ========================================================================= */}
      {/* 1. RECRUITMENT CANDIDATE DOSSIER HERO BANNER                              */}
      {/* Purpose-built for Recruitment & Talent Acquisition, distinct from Employee */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{
            background:
              'linear-gradient(90deg, var(--erp-primary, #2563eb) 0%, #6366f1 55%, #10b981 100%)',
          }}
        />
        <div className="p-4 sm:p-6 space-y-5 bg-gradient-to-br from-slate-50/60 via-white to-white dark:from-slate-900/40 dark:via-[#111827] dark:to-[#111827]">
        {/* Hero Header: Identity + Metadata on Left, Action Toolbar Centered on Right */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2.5 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full leading-none bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--erp-primary,#2563eb)]" />
                Talent Dossier
              </span>
              <button
                type="button"
                onClick={() => {
                  const cCode = interview.candidateCode || interview.candidateReference;
                  if (cCode) {
                    navigator.clipboard.writeText(cCode);
                    feedback.success(`Candidate ID copied: ${cCode}`);
                  }
                }}
                title="Copy Candidate ID"
                className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-full leading-none bg-blue-50/90 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800 inline-flex items-center gap-1.5 hover:bg-blue-100 transition cursor-pointer shrink-0"
              >
                <span>{interview.candidateCode || interview.candidateReference || 'WK-CANDIDATE'}</span>
                <Copy size={11} className="text-blue-500" />
              </button>
              {interview.convertedUserId && (
                <button
                  type="button"
                  onClick={() => navigate(`/employee/${interview.convertedUserId}`)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full leading-none bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition cursor-pointer shrink-0"
                >
                  <span>Employee Profile</span>
                  <ChevronRight size={12} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl sm:text-[26px] font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
                {interview.candidateName}
              </h1>
              <StatusBadge tone={getStatusTone(interview.status)}>
                {interview.status}
              </StatusBadge>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 font-semibold text-slate-800 dark:text-slate-100 border border-slate-200/60 dark:border-slate-700/70">
                <Briefcase size={13} className="text-blue-500 shrink-0" />
                {interview.candidatePost || 'Applied Position'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 font-medium border border-slate-200/60 dark:border-slate-700/70">
                <Building size={13} className="text-slate-400 shrink-0" />
                {interview.department || 'Technology'} · {interview.branch || 'Ahmedabad Drive'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 font-medium border border-slate-200/60 dark:border-slate-700/70">
                <Calendar size={13} className="text-slate-400 shrink-0" />
                Registered {formatDate(interview.entryDate || interview.createdAt)}
              </span>
            </div>
          </div>

          {/* Recruiter Command Action Toolbar */}
          <div className="flex items-center lg:justify-end gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => navigate('/manage-interviews')}
              className="h-9 border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 rounded-xl px-3.5 text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <ArrowLeft size={14} className="text-slate-500" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/edit-candidate/${interview._id}`)}
              className="h-9 border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 rounded-xl px-3.5 text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <Edit3 size={14} />
              <span>Edit Candidate</span>
            </button>

            {!isDroppedOrRejected && !isJoinedOrCompleted && (
              <button
                type="button"
                onClick={handleOpenRejectModal}
                className="h-9 border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-xl px-3.5 text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <XCircle size={14} />
                <span>Reject</span>
              </button>
            )}

            {!isDroppedOrRejected && !isJoinedOrCompleted && (
              <button
                type="button"
                disabled={advancingStage}
                onClick={handleAdvanceStage}
                style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                className="h-9 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl px-4 text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <CheckCircle2 size={14} />
                <span>{advancingStage ? 'Advancing…' : `${nextStage.label} →`}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDelete}
              className="h-9 w-9 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl inline-flex items-center justify-center transition cursor-pointer shrink-0"
              title="Delete candidate"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {/* Training Milestone Decision Banner (Default 8 Days or Extended Target) */}
        {isTrainingStage && daysInTraining >= trainingTargetDays && !isProbationStatus && (
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border-2 border-amber-400 dark:border-amber-600 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white uppercase tracking-wider">
                  Training Milestone: {trainingTargetDays} Days Completed
                </span>
                {trainingTargetDays > 8 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white uppercase tracking-wider">
                    2nd Chance (+{trainingTargetDays - 8}d Extended)
                  </span>
                )}
                <span className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
                  {daysInTraining} / {trainingTargetDays} Days in Training
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                <span className="text-amber-600 dark:text-amber-400 font-bold">{interview.candidateName}</span>: The trainee has completed {trainingTargetDays} days of training. Move them to Probation, grant a 2nd chance extension, or reject.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={probationDeciding}
                onClick={() => handleProbationDecision('probation')}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} />
                <span>Move to Probation Period</span>
              </button>
              <button
                type="button"
                disabled={probationDeciding}
                onClick={handleOpenRejectModal}
                className="px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
              >
                Reject
              </button>
            </div>
          </div>
        )}

        {/* Candidate in Probation Notification & Direct Employee Link */}
        {isProbationStatus && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 to-emerald-500/10 border border-amber-300 dark:border-amber-700/60 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Candidate Active in 3-Month Probation Period
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Converted into employee record with &apos;Probation&apos; status. Eligible for official employee conversion after 3 months.
                </p>
              </div>
            </div>
            {interview.convertedUserId && (
              <button
                type="button"
                onClick={() => navigate(`/employee/${interview.convertedUserId}`)}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <span>View Employee Profile</span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* 2. RECRUITMENT PIPELINE VISUAL STEPPER                                    */}
        {/* Shows candidate's journey from Registration to Onboarding                  */}
        {/* ========================================================================= */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles size={13} className="text-amber-500" />
              Recruitment Pipeline Journey
            </span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Current Stage: <strong className="text-blue-600 dark:text-blue-400">{interview.stage || 'Daily Candidates'}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {[
              { key: 'daily', label: '1. Registration', level: 0 },
              { key: 'assessment', label: '2. Assessment', level: 1 },
              { key: 'round1', label: '3. 1st Round', level: 2 },
              { key: 'round2', label: '4. 2nd Round', level: 3 },
              { key: 'selected', label: '5. Selected', level: 4 },
              { key: 'training', label: '6. Training', level: 5 },
            ].map((step) => {
              const currentLevel = getCandidateStageLevel(interview);
              const isRejected = String(interview.status || '').toLowerCase().includes('rejected');
              const isPast = step.level < currentLevel || (isJoinedOrCompleted && step.level <= currentLevel);
              const isCurrent = !isJoinedOrCompleted && step.level === currentLevel;
              const isLocked = step.level > currentLevel && !stageNotes[step.key]?.trim();
              const isRejectedHere = isRejected && step.level === currentLevel;

              return (
                <button
                  key={step.key}
                  type="button"
                  disabled={isLocked}
                  onClick={() => !isLocked && setActiveNotesStage(step.key)}
                  className={`p-3 rounded-2xl border text-left transition relative flex flex-col justify-between ${
                    isRejectedHere
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                      : isCurrent
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-700 text-blue-900 dark:text-blue-100 ring-2 ring-blue-500/30'
                      : isPast
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200 cursor-pointer hover:bg-emerald-100/60'
                      : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold truncate">{step.label}</span>
                    {isRejectedHere ? (
                      <XCircle size={15} className="text-rose-600 shrink-0" />
                    ) : isPast ? (
                      <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                    ) : isCurrent ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping shrink-0" />
                    ) : (
                      <Lock size={12} className="text-slate-400 shrink-0" />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold">
                    {isRejectedHere
                      ? 'Rejected'
                      : isCurrent
                      ? 'Active Round'
                      : isPast
                      ? 'Completed'
                      : 'Locked'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. MAIN WORKSPACE: 2-COLUMN RECRUITMENT ATS LAYOUT                        */}
      {/* Left: Assessment & Dossier | Right: Stage Notes & Interview Evaluation     */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ================= LEFT COLUMN: Assessment & Dossier ================= */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          {/* Card 1: Online Assessment & Proctoring Evaluation */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Award size={16} />
                </span>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Assessment Scorecard
                  </h3>
                </div>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                interview.status === 'Green'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : interview.status === 'Yellow'
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  : interview.status === 'Red'
                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}>
                {interview.status || 'Pending'}
              </span>
            </div>

            {/* Scorecard Hero Display */}
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">Evaluation Score</span>
                  <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                    {interview.interviewScore && interview.interviewScore !== 'Pending'
                      ? String(interview.interviewScore).replace(/\s*\(\d+%\)/g, '')
                      : 'Pending Exam'}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-500 font-medium">Proctor Flags</span>
                  <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 justify-end">
                    <CheckCircle2 size={13} />
                    <span>0 Tab Switches</span>
                  </div>
                </div>
              </div>

              {/* Assessment Status Selector Chips */}
              <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Update Assessment Rating:
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {['Pending', 'Running', 'Red', 'Yellow', 'Green'].map((st) => {
                    const isCurrent = interview.status?.toLowerCase() === st.toLowerCase();
                    const toneClasses = {
                      Pending: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300',
                      Running: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300',
                      Red: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300',
                      Yellow: 'bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-950/60 dark:text-yellow-300',
                      Green: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300',
                    }[st];
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleSetAssessmentStatus(st)}
                        className={`text-[11px] font-bold py-1 rounded-lg border text-center transition cursor-pointer ${
                          isCurrent
                            ? `${toneClasses} ring-2 ring-slate-400 shadow-xs font-black`
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Resume & Attached Documents */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                  <FileText size={16} />
                </span>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Resume / CV Document
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {interview.cvUrl ? '1 Attached' : 'None'}
              </span>
            </div>

            {interview.cvUrl ? (
              <div className="p-3.5 rounded-2xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-900/50 flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-2.5">
                  <FileCheck size={20} className="text-purple-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {interview.cvUrl.split('/').pop() || 'Candidate_Resume.pdf'}
                    </p>
                    <p className="text-[10px] text-purple-700 dark:text-purple-300 font-medium">
                      Uploaded candidate resume
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await openProtectedFile(interview.cvUrl, `${(interview.candidateName || 'candidate').toLowerCase().replace(/\s+/g, '_')}-cv.pdf`);
                      } catch (err) {
                        feedback.error(getApiError(err, 'Unable to open resume'));
                      }
                    }}
                    className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 hover:bg-purple-50 text-xs font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                    title="View Resume in new tab"
                  >
                    <Eye size={13} />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await downloadProtectedFile(interview.cvUrl, `${(interview.candidateName || 'candidate').toLowerCase().replace(/\s+/g, '_')}-cv.pdf`);
                      } catch (err) {
                        feedback.error(getApiError(err, 'Unable to download resume'));
                      }
                    }}
                    className="p-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition flex items-center gap-1 shadow-xs cursor-pointer"
                    title="Download Resume"
                  >
                    <Download size={13} />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                No resume link or document uploaded yet.
              </div>
            )}
          </div>

          {/* Card 3: Personal Information */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="grid size-7 place-items-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <FileText size={16} />
              </span>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Personal Information
              </h3>
            </div>

            <div className="text-xs divide-y divide-slate-100 dark:divide-slate-800">
              {/* Quick Contact Actions: Call, WhatsApp, Email */}
              <div className="grid grid-cols-3 gap-2 pb-3">
                {cleanPhone ? (
                  <a
                    href={`tel:${cleanPhone}`}
                    className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-blue-50/70 hover:bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold text-xs transition border border-blue-200/80 dark:border-blue-900/60 shadow-2xs active:scale-95"
                    title="Call candidate"
                  >
                    <PhoneCall size={16} className="mb-1 text-blue-600" />
                    <span>Call</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-60">
                    <Phone size={16} className="mb-1" />
                    <span>Call</span>
                  </div>
                )}

                {cleanPhone ? (
                  <a
                    href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                      `Hello ${interview.candidateName}, this is regarding your application for the ${interview.candidatePost || 'role'} at Vahlay Consulting.`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs transition border border-emerald-200/80 dark:border-emerald-900/60 shadow-2xs active:scale-95"
                    title="Message on WhatsApp"
                  >
                    <MessageCircle size={16} className="mb-1 fill-emerald-500 text-white" />
                    <span>WhatsApp</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-60">
                    <MessageCircle size={16} className="mb-1" />
                    <span>WhatsApp</span>
                  </div>
                )}

                {interview.email ? (
                  <a
                    href={`mailto:${interview.email}?subject=${encodeURIComponent(
                      `Interview Update: ${interview.candidateName} (${interview.candidateCode || 'Candidate'})`
                    )}`}
                    className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-violet-50/70 hover:bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-bold text-xs transition border border-violet-200/80 dark:border-violet-900/60 shadow-2xs active:scale-95"
                    title="Send Email"
                  >
                    <Mail size={16} className="mb-1 text-violet-600" />
                    <span>Email</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-60">
                    <Mail size={16} className="mb-1" />
                    <span>Email</span>
                  </div>
                )}
              </div>

              {/* Email Address */}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Email</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{interview.email || '—'}</span>
                  {interview.email && (
                    <button
                      type="button"
                      onClick={copyEmail}
                      title="Copy email"
                      className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer shrink-0"
                    >
                      {copiedEmail ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                    </button>
                  )}
                </div>
              </div>

              {/* Phone Number */}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Phone Number</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-slate-900 dark:text-white truncate">{interview.phoneNumber || '—'}</span>
                  {interview.phoneNumber && (
                    <button
                      type="button"
                      onClick={copyPhone}
                      title="Copy phone"
                      className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer shrink-0"
                    >
                      {copiedPhone ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                    </button>
                  )}
                </div>
              </div>

              {/* Gender & Marital Status */}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Gender & Status</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right">
                  {[interview.gender, interview.maritalStatus].filter(Boolean).join(' • ') || '—'}
                </span>
              </div>

              {/* Current Location */}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Location</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.currentLocation || interview.branch || '—'}</span>
              </div>

              {/* Full Address */}
              <div className="flex items-start justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Address</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right break-words min-w-0">
                  {interview.address || '—'}
                </span>
              </div>

              {/* Branch */}
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Branch</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.branch || 'Ahmedabad Drive'}</span>
              </div>

              {/* Registered On */}
              <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Registered Date</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300 text-right">
                  {formatDate(interview.entryDate || interview.createdAt)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: Stage Notes, Schedule & Role Details ================= */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          {/* Stage-Wise Notes & Historical Notes Panel */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <FileText size={16} />
                </span>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Interviewer Evaluation &amp; Stage Notes
                </h3>
              </div>

              <button
                type="button"
                disabled={savingNotes}
                onClick={handleSaveNotes}
                style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl px-4 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <Save size={14} />
                <span>{savingNotes ? 'Saving…' : 'Save Notes'}</span>
              </button>
            </div>

            {/* Segmented Stage Note Tabs with Level-Wise Unlocking */}
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center flex-wrap gap-1.5 bg-slate-50/50 dark:bg-slate-900/30">
              {(() => {
                const isCandidateRejected =
                  String(interview.status || '').toLowerCase().includes('rejected') ||
                  Boolean(stageNotes.rejected);
                const currentStageLevel = getCandidateStageLevel(interview);
                const stageList = isCandidateRejected
                  ? [...BASE_STAGE_DEFINITIONS, REJECTION_STAGE_DEF]
                  : BASE_STAGE_DEFINITIONS;

                return stageList.map((stage) => {
                  const isActive = activeNotesStage === stage.key;
                  const hasExistingNote = Boolean(stageNotes[stage.key]?.trim());
                  const isLocked =
                    stage.key !== 'rejected' &&
                    stage.level > currentStageLevel &&
                    !hasExistingNote;

                  if (isLocked) {
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        disabled
                        title={`Locked: Candidate has not reached ${stage.shortLabel} yet`}
                        className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition shrink-0 text-slate-400 dark:text-slate-600 opacity-45 cursor-not-allowed flex items-center gap-1"
                      >
                        <Lock size={11} className="text-slate-400 dark:text-slate-500" />
                        <span>{stage.shortLabel}</span>
                      </button>
                    );
                  }

                  const isDangerTab = stage.isDanger || stage.key === 'rejected';

                  return (
                    <button
                      key={stage.key}
                      type="button"
                      onClick={() => setActiveNotesStage(stage.key)}
                      style={
                        isActive
                          ? isDangerTab
                            ? { borderColor: '#e11d48', color: '#e11d48', backgroundColor: 'rgba(244, 63, 94, 0.08)' }
                            : {
                                borderColor: 'var(--erp-primary, #2563eb)',
                                color: 'var(--erp-primary, #2563eb)',
                                backgroundColor:
                                  'color-mix(in srgb, var(--erp-primary, #2563eb) 10%, transparent)',
                              }
                          : undefined
                      }
                      className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1.5 shrink-0 border ${
                        isActive
                          ? isDangerTab
                            ? 'border-rose-300 text-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                            : 'border-blue-300 text-blue-600 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/30 shadow-2xs'
                          : isDangerTab
                          ? 'border-transparent text-rose-500 hover:bg-rose-50/50'
                          : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-white dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      <span>{stage.shortLabel}</span>
                      {hasExistingNote && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isDangerTab ? 'bg-rose-500' : 'bg-blue-500'
                          }`}
                          title="Has notes"
                        />
                      )}
                    </button>
                  );
                });
              })()}
            </div>

            {/* Active Stage Textarea */}
            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Training Extension History Banner */}
              {Array.isArray(interview.trainingExtensions) && interview.trainingExtensions.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-xs uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Clock size={14} />
                      <span>Training Extensions · 2nd Chance Log ({trainingTargetDays}d total target)</span>
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {interview.trainingExtensions.map((ext, idx) => (
                      <div key={idx} className="text-xs text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 rounded-xl px-3 py-2 border border-amber-100 dark:border-amber-900/40">
                        <div className="flex items-center justify-between gap-2 flex-wrap font-semibold text-amber-900 dark:text-amber-200">
                          <span>+{ext.extraDays} days ({ext.previousDurationDays || 8}d → {ext.newDurationDays}d)</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            {ext.extendedByName || 'HR/Admin'} • {ext.extendedAt ? formatDate(ext.extendedAt) : ''}
                          </span>
                        </div>
                        {ext.reason && <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{ext.reason}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Rejection Alert Banner if candidate is rejected */}
              {(String(interview.status || '').toLowerCase().includes('rejected') || Boolean(stageNotes.rejected)) && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200 flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400">
                        Candidate Rejected
                      </span>
                      <span className="text-[10px] bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 px-2.5 py-0.5 rounded-full font-bold">
                        Stage: {interview.stage || 'Interview Updates'}
                      </span>
                    </div>
                    <p className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed font-medium">
                      <strong>Rejection Reason / Notes:</strong>{' '}
                      {stageNotes.rejected || interview.comments || 'No specific rejection notes recorded.'}
                    </p>
                  </div>
                </div>
              )}

              {(() => {
                const isCandidateRejected =
                  String(interview.status || '').toLowerCase().includes('rejected') ||
                  Boolean(stageNotes.rejected);
                const currentStageLevel = getCandidateStageLevel(interview);
                const stageList = isCandidateRejected
                  ? [...BASE_STAGE_DEFINITIONS, REJECTION_STAGE_DEF]
                  : BASE_STAGE_DEFINITIONS;
                const activeDef =
                  stageList.find((s) => s.key === activeNotesStage) || stageList[0];
                const activeStageIsLocked =
                  activeDef.key !== 'rejected' &&
                  activeDef.level > currentStageLevel &&
                  !stageNotes[activeDef.key]?.trim();
                const priorHistoricalStages = stageList.filter(
                  (def) => def.key !== activeNotesStage && Boolean(stageNotes[def.key]?.trim())
                );

                return (
                  <>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        <span>{activeDef?.label || 'Interviewer Notes'}</span>
                        {activeDef.key === 'rejected' && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-100 dark:bg-rose-950 px-2.5 py-0.5 rounded-full">
                            Rejection Feedback
                          </span>
                        )}
                      </label>
                    </div>

                    {activeStageIsLocked ? (
                      <div className="p-8 bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-2">
                        <Lock className="w-6 h-6 text-slate-400 mx-auto" />
                        <div className="font-bold text-xs text-slate-800 dark:text-slate-200">
                          {activeDef?.label || 'Stage'} is Currently Locked
                        </div>
                        <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                          Candidate has not reached this round yet. Notes will unlock automatically once candidate advances.
                        </p>
                      </div>
                    ) : (
                      <textarea
                        rows={4}
                        value={stageNotes[activeNotesStage] || ''}
                        onChange={(e) =>
                          setStageNotes({
                            ...stageNotes,
                            [activeNotesStage]: e.target.value,
                          })
                        }
                        placeholder={
                          activeNotesStage === 'rejected'
                            ? 'Record detailed reasons why candidate was rejected, interviewer observations, or feedback...'
                            : `Enter detailed evaluation, feedback, questions asked, or observations for ${activeDef?.shortLabel || 'this stage'}...`
                        }
                        className="w-full bg-slate-50/60 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition resize-y font-normal"
                      />
                    )}

                    {/* Historical Notes Overview (Excludes current active stage to prevent repeated data!) */}
                    {priorHistoricalStages.length > 0 && (
                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                        <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">
                          Previous Stages History
                        </h4>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {priorHistoricalStages.map((def) => {
                            const text = stageNotes[def.key]?.trim();
                            if (!text) return null;
                            const isDanger = def.key === 'rejected';
                            return (
                              <div
                                key={def.key}
                                onClick={() => setActiveNotesStage(def.key)}
                                className={`p-3.5 rounded-2xl border text-xs cursor-pointer transition ${
                                  isDanger
                                    ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60'
                                    : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
                                }`}
                              >
                                <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between mb-1.5">
                                  <span className={isDanger ? 'text-rose-700 dark:text-rose-400' : ''}>
                                    {def.shortLabel}
                                  </span>
                                  <span
                                    style={{ color: isDanger ? '#e11d48' : 'var(--erp-primary, #2563eb)' }}
                                    className="text-[10px] font-bold"
                                  >
                                    View / Edit
                                  </span>
                                </div>
                                <p className="text-slate-600 dark:text-slate-400 line-clamp-2 text-[11px] leading-relaxed">
                                  {text}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* Interview Scheduling & Recruiter Remarks Card */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="grid size-7 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <Calendar size={16} />
              </span>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Interview Schedule &amp; Logistics
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
              <div className="flex items-center justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Scheduled Date</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">
                  {interview.interviewDate ? formatDate(interview.interviewDate) : 'Not scheduled'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">1st Round Interviewer</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.firstRoundBy || 'Pending'}</span>
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Scheduled Time</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">
                  {interview.interviewTime || 'Pending'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">2nd Round Interviewer</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.secondRoundBy || 'Pending'}</span>
              </div>
            </div>

            {/* Comments & General Feedback */}
            {(interview.comments || interview.remarks) && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">
                  General Remarks & Recruiter Comments
                </span>
                <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 leading-relaxed">
                  {interview.comments || interview.remarks}
                </p>
              </div>
            )}
          </div>

          {/* Card 4: Professional Details */}
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="grid size-7 place-items-center rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                <Briefcase size={16} />
              </span>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Professional Details
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Applied Position</span>
                <span className="font-bold text-blue-600 dark:text-blue-400 text-right">{interview.candidatePost || 'Fullstack Developer'}</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Department</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.department || 'Technology'}</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Experience Level</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">
                  {interview.experience || 'Fresher'} {interview.experienceType ? `(${interview.experienceType})` : ''}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Degree / Course</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.course || '—'}</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">College / University</span>
                <span className="font-bold text-slate-900 dark:text-white text-right break-words min-w-0">
                  {interview.college || '—'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Reference</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right">{interview.candidateReference || interview.reference || 'Direct'}</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Pipeline Stage</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">{interview.stage || 'Daily Candidates'}</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1.5">
                <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Current Status</span>
                <StatusBadge tone={getStatusTone(interview.status)}>
                  {interview.status}
                </StatusBadge>
              </div>
            </div>
          </div>

          {/* Workflow Stage Progression Action Bar */}
          {!isDroppedOrRejected && !isJoinedOrCompleted && (
            <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 flex items-center justify-between flex-wrap gap-4 shadow-2xs">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Current Status:</span>
                <StatusBadge tone={getStatusTone(interview.status)}>
                  {interview.status}
                </StatusBadge>
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end flex-wrap">
                <button
                  type="button"
                  onClick={handleOpenRejectModal}
                  className="border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 hover:bg-rose-50 text-rose-600 rounded-xl px-4 py-2 text-xs font-bold shadow-2xs transition cursor-pointer"
                >
                  Reject Candidate
                </button>

                <button
                  type="button"
                  disabled={advancingStage}
                  onClick={handleAdvanceStage}
                  style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl px-5 py-2 text-xs font-bold shadow-xs flex items-center gap-2 cursor-pointer transition"
                >
                  <CheckCircle2 size={15} />
                  <span>{advancingStage ? 'Advancing…' : `${nextStage.label} →`}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>


      {/* Reject Candidate or Extend Training (2nd Chance) Modal */}
      <Modal
        open={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title={
          decisionModalMode === 'choose'
            ? `Reject or Give 2nd Chance: ${interview?.candidateName}`
            : decisionModalMode === 'extend'
            ? `Give 2nd Chance & Extend Training: ${interview?.candidateName}`
            : `Reject Candidate: ${interview?.candidateName}`
        }
        size="md"
      >
        <div className="space-y-4">
          {decisionModalMode === 'choose' ? (
            <>
              <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white">{interview?.candidateName}</strong> is in the training stage ({daysInTraining} / {trainingTargetDays} days). Before rejecting, would you like to grant a <strong>2nd chance by extending their training period</strong> with extra days and a reason?
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDecisionModalMode('extend')}
                  className="p-4 rounded-2xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50/60 hover:bg-amber-100/70 dark:bg-amber-950/40 text-left space-y-1 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                    <RotateCcw size={15} />
                    <span>Give 2nd Chance</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Extend training by custom days and record the reason.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDecisionModalMode('reject')}
                  className="p-4 rounded-2xl border-2 border-rose-200 dark:border-rose-900/60 bg-rose-50/50 hover:bg-rose-100/60 dark:bg-rose-950/30 text-left space-y-1 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                    <XCircle size={15} />
                    <span>Reject Candidate</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Proceed with permanent rejection and record reason.
                  </p>
                </button>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                <ToolbarButton
                  variant="outline"
                  size="sm"
                  onClick={() => setRejectModalOpen(false)}
                >
                  Cancel
                </ToolbarButton>
              </div>
            </>
          ) : (
            <>
              {canExtendTraining && !isDroppedOrRejected && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setDecisionModalMode('extend')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      decisionModalMode === 'extend'
                        ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    2nd Chance (Extend Training)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecisionModalMode('reject')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      decisionModalMode === 'reject'
                        ? 'bg-white dark:bg-slate-900 text-rose-600 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Reject Candidate
                  </button>
                </div>
              )}

              {decisionModalMode === 'extend' ? (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Extend {interview?.candidateName}&apos;s {trainingTargetDays}-day training target as a 2nd chance and record the reason. HR will be notified again when the extended training days finish.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Extend Training By (Days)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {TRAINING_EXTENSION_DAY_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setExtendDays(d)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        Number(extendDays) === d
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 text-amber-800 dark:text-amber-200'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      +{d} Days
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={extendDays}
                    onChange={(e) => setExtendDays(e.target.value)}
                    className="w-20 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                    aria-label="Custom training extension days"
                  />
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium mt-1.5">
                  Current target: {trainingTargetDays} days → New target:{' '}
                  <strong>{trainingTargetDays + Math.min(Math.max(Number(extendDays) || 0, 1), 30)} days</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Quick Reason
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {TRAINING_EXTENSION_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setExtendReason(r)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer ${
                        extendReason === r
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <SecondChanceReassignFields
                department={extendDepartment}
                onDepartmentChange={setExtendDepartment}
                roleValue={extendRole}
                onRoleChange={setExtendRole}
                originalDepartment={interview?.department || 'Technology'}
                originalRole={interview?.candidatePost || interview?.positionAppliedFor || ''}
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for 2nd Chance &amp; Extension Notes <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={extendReason}
                  onChange={(e) => setExtendReason(e.target.value)}
                  placeholder="Specify why the trainee is getting a 2nd chance and expectations during the extension..."
                  className="w-full bg-slate-50/50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition resize-y font-normal"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <ToolbarButton
                  variant="outline"
                  size="sm"
                  onClick={() => setRejectModalOpen(false)}
                >
                  Cancel
                </ToolbarButton>
                <button
                  type="button"
                  disabled={probationDeciding}
                  onClick={handleConfirmExtendTraining}
                  className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl px-4 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw size={14} />
                  <span>{probationDeciding ? 'Saving…' : 'Grant 2nd Chance & Extend'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Please specify why this candidate is being marked as Rejected. This will be preserved in their stage notes and recruitment record.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Primary Reason
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_REJECTION_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRejectionReason(reason)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer ${
                        rejectionReason === reason
                          ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Detailed Rejection Reason &amp; Notes
                </label>
                <textarea
                  rows={3}
                  value={customRejectionNote}
                  onChange={(e) => setCustomRejectionNote(e.target.value)}
                  placeholder="Enter rejection reason and evaluation notes..."
                  className="w-full bg-slate-50/50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition resize-y font-normal"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <ToolbarButton
                  variant="outline"
                  size="sm"
                  onClick={() => setRejectModalOpen(false)}
                >
                  Cancel
                </ToolbarButton>
                <button
                  type="button"
                  disabled={savingReject}
                  onClick={handleConfirmReject}
                  className="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl px-4 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition"
                >
                  <XCircle size={14} />
                  <span>{savingReject ? 'Rejecting…' : 'Confirm Rejection'}</span>
                </button>
              </div>
            </>
          )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default InterviewDetails;