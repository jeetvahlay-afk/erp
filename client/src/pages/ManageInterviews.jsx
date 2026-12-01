import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  KeyRound,
  Link2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import api, { asArray, getApiError } from '../lib/api';
import { downloadCsv } from '../lib/export';
import { feedback } from '../lib/feedback';
import {
  Avatar,
  ErrorState,
  formatDate,
  LoadingState,
  Modal,
  PageHeader,
  SearchInput,
  StatusBadge,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';
import CandidateDetailsModal, { getStageKeyForStatus } from '../components/CandidateDetailsModal';
import PhoneInputField from '../components/PhoneInputField';
import AgreementModule from '../components/AgreementModule';
import ResetCandidatePasswordModal from '../components/ResetCandidatePasswordModal';
import { validatePhoneNumber } from '../constants/countryCodes';
import { to12HourTime, to24HourTime } from '../utils/date';

const BRANCH_OPTIONS = [
  'Ahmedabad',
  'Vadodara',
];

const SECTIONS = {
  daily: {
    id: 'daily',
    title: 'Daily Candidates',
    subtitle: 'Daily candidate records, interview call scheduling, callbacks and status tracking',
    tabs: [
      { id: 'New candidates info', label: 'New candidates info' },
      { id: 'Interview Scheduled', label: 'Interview Scheduled' },
      { id: 'Rescheduled', label: 'Rescheduled' },
      { id: 'No Response', label: 'No Response' },
    ],
  },
  interview: {
    id: 'interview',
    title: 'Interview Pipeline',
    subtitle:
      'Comprehensive interview evaluation stages, HR & technical rounds, selection and rejection records',
    tabs: [
      { id: '1st Round', label: '1st Round' },
      { id: '2nd Round', label: '2nd Round' },
      { id: 'Selected', label: 'Selected' },
      { id: 'Rejected', label: 'Rejected' },
    ],
  },
  assessment: {
    id: 'assessment',
    title: 'Candidate Assessment',
    subtitle: 'Candidate test evaluations, exam performance scores and online exam screening',
    tabs: [
      { id: 'Pending', label: 'Pending Assessment' },
      { id: 'Running', label: 'Running Assessment' },
      { id: 'Red', label: 'Red (Failed)' },
      { id: 'Yellow', label: 'Yellow (Review)' },
      { id: 'Green', label: 'Green (Passed)' },
    ],
  },
  agreements: {
    id: 'agreements',
    title: 'Agreements & Joining',
    subtitle: 'Candidate & employee agreements, policies, joining date assignment & signed vault',
    tabs: [
      { id: 'pre-joining', label: 'Pre-Joining' },
      { id: 'studio', label: 'Agreement Studio & Editor' },
      { id: 'vault', label: 'Signed Vault' },
      { id: 'joining', label: 'Joining Date & Final Stage' },
    ],
  },
  training: {
    id: 'training',
    title: 'Training Candidates',
    subtitle: 'Manage training batches, enrolled candidates & monthly attendance',
    tabs: [
      { id: 'All Trainees', label: 'All Trainees' },
      { id: 'Ongoing', label: 'Ongoing' },
      { id: 'Completed', label: 'Completed' },
      { id: 'Ineligible', label: 'Ineligible' },
      { id: 'Left', label: 'Left' },
      { id: 'Discontinued', label: 'Discontinued' },
    ],
  },
  'joining-schedule': {
    id: 'joining-schedule',
    title: 'Joining Date & Time',
    subtitle: 'Manage official onboarding joining dates and reporting timeslots using your ERP theme',
    tabs: [],
  },
};

const normalizeStatus = (val) => String(val || '').toLowerCase().trim();

const getSectionForRecord = (record) => {
  const norm = normalizeStatus(record.status);
  const trainingNorm = normalizeStatus(record.trainingStatus);
  const stageNorm = normalizeStatus(record.stage);

  // 1. Training Candidates
  if (
    [
      'all trainees',
      'ongoing',
      'completed',
      'ineligible',
      'left',
      'discontinued',
      'in training',
      'training candidates',
      'training',
      'probation',
      'moved to probation',
      'joined',
    ].includes(norm) ||
    ['ongoing', 'completed', 'ineligible', 'left', 'discontinued', 'moved to probation', 'probation'].includes(trainingNorm) ||
    stageNorm.includes('training') ||
    stageNorm.includes('joined')
  ) {
    return 'training';
  }

  // 2. Candidate Assessment (Online Exams & Scores)
  if (
    ['pending', 'running', 'red', 'yellow', 'green', 'assessment done'].includes(norm) ||
    norm.includes('assessment') ||
    stageNorm.includes('assessment')
  ) {
    return 'assessment';
  }

  // 3. Candidate Pipeline (1st Round, 2nd Round, Selected, Rejected)
  if (
    norm.includes('1st round') ||
    norm.includes('2nd round') ||
    norm === 'selected' ||
    norm === 'rejected' ||
    stageNorm.includes('interview')
  ) {
    return 'interview';
  }

  // 4. Daily Candidates Update pipeline
  if (
    norm.includes('new candidate') ||
    norm === 'interview scheduled' ||
    norm === 'scheduled' ||
    norm.includes('reschedule') ||
    norm.includes('no response') ||
    norm.includes('no respones')
  ) {
    return 'daily';
  }

  // Fallback to stage if defined
  if (stageNorm.includes('training')) return 'training';
  if (stageNorm.includes('assessment')) return 'assessment';
  if (stageNorm.includes('interview')) return 'interview';
  return 'daily';
};

const getStatusTone = (status) => {
  const norm = normalizeStatus(status);
  if (norm.includes('new candidate')) return 'info';
  if (norm.includes('interview scheduled') || norm === 'scheduled') return 'primary';
  if (norm.includes('reschedule')) return 'warning';
  if (norm.includes('no response') || norm.includes('no respones')) return 'neutral';
  if (norm === 'pending' || norm.includes('pending')) return 'warning';
  if (norm === 'running' || norm.includes('running')) return 'info';
  if (norm === 'red' || norm.includes('red')) return 'danger';
  if (norm === 'yellow' || norm.includes('yellow')) return 'warning';
  if (norm === 'green' || norm.includes('green')) return 'success';
  if (norm.includes('assessment')) return 'accent';
  if (norm.includes('1st round')) return 'info';
  if (norm.includes('2nd round')) return 'primary';
  if (norm.includes('selected')) return 'success';
  if (norm.includes('rejected')) return 'danger';
  if (norm.includes('probation')) return 'warning';
  if (norm.includes('ongoing') || norm.includes('in training') || norm.includes('training'))
    return 'primary';
  if (norm.includes('completed') || norm.includes('joined')) return 'success';
  if (norm.includes('ineligible') || norm.includes('left') || norm.includes('discontinued'))
    return 'danger';
  return 'neutral';
};

const DAY_MS = 24 * 60 * 60 * 1000;

const getTrainingLifecycle = (record) => {
  const norm = normalizeStatus(record?.status);
  const tNorm = normalizeStatus(record?.trainingStatus);
  const emp = record?.convertedEmployee || null;
  const empType = String(emp?.employmentType || '').toLowerCase();
  const empProbStatus = String(emp?.probationStatus || '').toLowerCase();

  const isDiscontinued = norm === 'discontinued' || tNorm === 'discontinued';
  const isLeft = !isDiscontinued && (norm === 'left' || tNorm === 'left');
  const isIneligible =
    !isDiscontinued &&
    !isLeft &&
    (norm === 'ineligible' || tNorm === 'ineligible' || empProbStatus === 'terminated');
  const isDropped = isDiscontinued || isLeft || isIneligible;

  const isProbation =
    !isDropped &&
    (empType === 'probation' ||
      empProbStatus === 'in probation' ||
      empProbStatus === 'extended' ||
      norm.includes('probation') ||
      tNorm.includes('probation') ||
      (Boolean(record?.convertedUserId && emp) &&
        empType !== 'full time' &&
        empType !== 'intern' &&
        empProbStatus !== 'completed' &&
        empProbStatus !== 'none'));

  const isOfficial =
    !isDropped &&
    !isProbation &&
    (empType === 'full time' ||
      empProbStatus === 'completed' ||
      norm === 'joined' ||
      norm === 'completed' ||
      tNorm === 'completed');

  const nowMs = Date.now();
  const trainingStart =
    record?.trainingStartDate ||
    record?.candidateJoinedOn ||
    record?.joiningDateProvided ||
    record?.entryDate ||
    record?.createdAt;
  const trainingDays = trainingStart
    ? Math.max(0, Math.floor((nowMs - new Date(trainingStart).getTime()) / DAY_MS))
    : 0;
  const isDay8Ready = !isDropped && !isOfficial && !isProbation && trainingDays >= 8;

  const probationStart = emp?.probationStartDate || record?.probationStartDate;
  const probationTotalDays = Math.max(
    30,
    (Number(emp?.probationDurationMonths || record?.probationDurationMonths) || 3) * 30
  );
  const trainingCreditDays = Number(
    emp?.probationTrainingDays ?? (record?.convertedUserId || isProbation ? 8 : 0)
  );
  const daysSinceProbationStart = probationStart
    ? Math.max(0, Math.floor((nowMs - new Date(probationStart).getTime()) / DAY_MS))
    : 0;
  const probationDays = daysSinceProbationStart + trainingCreditDays;
  const isProbationReady = isProbation && probationDays >= probationTotalDays;

  if (isDiscontinued) {
    return {
      bucket: 'Discontinued',
      phase: 'dropped',
      label: 'Discontinued',
      tone: 'danger',
      trainingDays,
      probationDays,
      probationTotalDays,
      trainingCreditDays,
      isDay8Ready: false,
      isProbationReady: false,
      employeeId: emp?._id || record?.convertedUserId || null,
    };
  }
  if (isLeft) {
    return {
      bucket: 'Left',
      phase: 'dropped',
      label: 'Left',
      tone: 'danger',
      trainingDays,
      probationDays,
      probationTotalDays,
      trainingCreditDays,
      isDay8Ready: false,
      isProbationReady: false,
      employeeId: emp?._id || record?.convertedUserId || null,
    };
  }
  if (isIneligible) {
    return {
      bucket: 'Ineligible',
      phase: 'dropped',
      label: 'Ineligible',
      tone: 'danger',
      trainingDays,
      probationDays,
      probationTotalDays,
      trainingCreditDays,
      isDay8Ready: false,
      isProbationReady: false,
      employeeId: emp?._id || record?.convertedUserId || null,
    };
  }
  if (isOfficial) {
    const isEmployeeConverted =
      empType === 'full time' || empProbStatus === 'completed' || norm === 'joined';
    return {
      bucket: 'Completed',
      phase: 'official',
      label: isEmployeeConverted ? 'Official Employee' : 'Completed',
      tone: 'success',
      trainingDays,
      probationDays,
      probationTotalDays,
      trainingCreditDays,
      isDay8Ready: false,
      isProbationReady: false,
      employeeId: emp?._id || record?.convertedUserId || null,
      officialDate: emp?.officialConversionDate || null,
    };
  }
  if (isProbation) {
    return {
      bucket: 'Ongoing',
      phase: 'probation',
      label: 'In Probation',
      tone: 'warning',
      trainingDays,
      probationDays,
      probationTotalDays,
      trainingCreditDays,
      isDay8Ready: false,
      isProbationReady,
      employeeId: emp?._id || record?.convertedUserId || null,
    };
  }
  return {
    bucket: 'Ongoing',
    phase: 'training',
    label: isDay8Ready ? 'Day 8 Ready' : 'Ongoing',
    tone: isDay8Ready ? 'accent' : 'primary',
    trainingDays,
    probationDays,
    probationTotalDays,
    trainingCreditDays,
    isDay8Ready,
    isProbationReady: false,
    employeeId: null,
  };
};

const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyForm = () => ({
  candidateName: '',
  countryCode: '+91',
  phoneNumber: '',
  email: '',
  gender: '',
  maritalStatus: '',
  address: '',
  experience: '',
  experienceType: '',
  entryDate: todayIso(),
  candidatePost: '',
  cvUrl: '',
  candidateReference: '',
  status: 'New candidates info',
  interviewScore: '',
  reference: '',
  interviewDate: '',
  interviewTime: '',
  branch: 'Ahmedabad',
  comments: '',
  remarks: '',
  trainingStatus: '',
});

const validateCandidateForm = (formData) => {
  const errors = {};

  // 1. Candidate Name * (Required, letters, 2-100 chars)
  const name = String(formData.candidateName || '').trim();
  if (!name) {
    errors.candidateName = 'Candidate Name is required.';
  } else if (name.length < 2) {
    errors.candidateName = 'Candidate Name must be at least 2 characters.';
  } else if (name.length > 100) {
    errors.candidateName = 'Candidate Name must not exceed 100 characters.';
  } else if (!/^[a-zA-Z\s.'-]+$/.test(name)) {
    errors.candidateName = 'Candidate Name must contain valid letters without numbers or special symbols.';
  }

  // 2. Mobile / Phone Number * (Validated according to country code standards)
  const phoneErr = validatePhoneNumber(formData.countryCode || '+91', formData.phoneNumber);
  if (phoneErr) {
    errors.phoneNumber = phoneErr;
  }

  // 3. Candidate Post * (Mandatory role)
  const post = String(formData.candidatePost || '').trim();
  if (!post) {
    errors.candidatePost = 'Candidate Post / Designation is required.';
  } else if (post.length < 2) {
    errors.candidatePost = 'Candidate Post must be at least 2 characters.';
  } else if (post.length > 120) {
    errors.candidatePost = 'Candidate Post must not exceed 120 characters.';
  }

  // 4. Entry Date *
  if (!formData.entryDate) {
    errors.entryDate = 'Entry Date is required.';
  } else if (isNaN(new Date(formData.entryDate).getTime())) {
    errors.entryDate = 'Please select a valid entry date.';
  }

  // 5. Schedule Interview Date & Time validation
  const statusNorm = String(formData.status || '').toLowerCase().trim();
  const isScheduledStatus = statusNorm.includes('scheduled') || statusNorm.includes('reschedule');
  if (isScheduledStatus && !formData.interviewDate) {
    errors.interviewDate = 'Schedule Interview Date is required when status is Interview Scheduled / Rescheduled.';
  } else if (formData.interviewDate) {
    const interviewD = new Date(formData.interviewDate);
    if (isNaN(interviewD.getTime())) {
      errors.interviewDate = 'Please select a valid scheduled interview date.';
    }
  }

  // 6. Branch (Ahmedabad or Vadodara)
  const branch = String(formData.branch || '').trim();
  if (!branch) {
    errors.branch = 'Branch selection is required.';
  } else if (!BRANCH_OPTIONS.includes(branch)) {
    errors.branch = 'Branch must be either Ahmedabad or Vadodara.';
  }

  // 7. Comments / Notes * (Mandatory, min 5 chars)
  const notes = String(formData.comments || formData.remarks || '').trim();
  if (!notes) {
    errors.comments = 'Comments / Notes are mandatory (minimum 5 characters).';
  } else if (notes.length < 5) {
    errors.comments = 'Comments / Notes must be at least 5 characters long.';
  } else if (notes.length > 2000) {
    errors.comments = 'Comments / Notes must not exceed 2000 characters.';
  }

  // 8. Email (Optional, but validated if entered)
  const emailVal = String(formData.email || '').trim();
  if (emailVal) {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(emailVal)) {
      errors.email = 'Please enter a valid email address.';
    } else if (emailVal.length > 254) {
      errors.email = 'Email address must not exceed 254 characters.';
    }
  }

  // 9. CV / Resume Link length
  const cv = String(formData.cvUrl || '').trim();
  if (cv && cv.length > 500) {
    errors.cvUrl = 'CV link must not exceed 500 characters.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
};

const ManageInterviews = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active Main Section (daily | interview | assessment | training | agreements)
  const rawSection = searchParams.get('section') || 'daily';
  const activeSectionKey = SECTIONS[rawSection] ? rawSection : 'daily';
  const [selectedAgreementCandidateId, setSelectedAgreementCandidateId] = useState(
    searchParams.get('candidateId') || ''
  );

  useEffect(() => {
    const cid = searchParams.get('candidateId') || '';
    setSelectedAgreementCandidateId(cid);
  }, [searchParams]);

  const setMainSection = (key, extraParams = {}) => {
    const targetKey = SECTIONS[key] ? key : 'daily';
    const nextParams = { section: targetKey, ...extraParams };
    setSearchParams(nextParams);
    const sec = SECTIONS[targetKey] || SECTIONS.daily;
    setActiveSubTab(sec.tabs[0]?.id || '');
  };

  const currentSection = SECTIONS[activeSectionKey] || SECTIONS.daily;
  const [activeSubTab, setActiveSubTab] = useState(currentSection.tabs[0]?.id || '');

  useEffect(() => {
    const validIds = new Set((currentSection.tabs || []).map((t) => t.id));
    if (validIds.size && !validIds.has(activeSubTab)) {
      setActiveSubTab(currentSection.tabs[0]?.id || '');
    }
  }, [activeSectionKey, currentSection, activeSubTab]);

  const [records, setRecords] = useState([]);
  const [joiningSchedules, setJoiningSchedules] = useState([]);
  const [newSchedule, setNewSchedule] = useState({ date: '', time: '' });
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [editingScheduleForm, setEditingScheduleForm] = useState({ date: '', time: '' });
  const [savingSchedules, setSavingSchedules] = useState(false);
  const [agreementsVaultCount, setAgreementsVaultCount] = useState(0);
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [viewingCandidate, setViewingCandidate] = useState(null);
  const [resetPasswordCandidate, setResetPasswordCandidate] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [formErrors, setFormErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingMailId, setSendingMailId] = useState(null);
  const [transitionProcessingId, setTransitionProcessingId] = useState('');
  const [uploadingCv, setUploadingCv] = useState(false);
  const [cvFileName, setCvFileName] = useState('');
  const [pendingCvFile, setPendingCvFile] = useState(null);

  const handleUploadCvFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      feedback.error('File exceeds 25MB maximum size limit.');
      return;
    }

    try {
      setUploadingCv(true);
      const previewUrl = URL.createObjectURL(file);
      setPendingCvFile(file);
      handleFieldChange('cvUrl', previewUrl);
      setCvFileName(file.name);
      feedback.success(`CV "${file.name}" attached and ready to save!`);
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to attach CV document'));
    } finally {
      setUploadingCv(false);
      e.target.value = '';
    }
  };

  const handleFieldChange = (field, value) => {
    let updatedForm = { ...form, [field]: value };

    // Linked logic: Comments and Remarks stay synchronized
    if (field === 'comments') {
      updatedForm.remarks = value;
    } else if (field === 'remarks') {
      updatedForm.comments = value;
    }

    // Linked logic: Experience and Experience Type
    if (field === 'experienceType') {
      if (value === 'Fresher' && (!updatedForm.experience || updatedForm.experience === '0' || updatedForm.experience === '0 Years')) {
        updatedForm.experience = 'Fresher';
      } else if (value === 'Experienced' && updatedForm.experience === 'Fresher') {
        updatedForm.experience = '';
      }
    } else if (field === 'experience') {
      if (String(value).toLowerCase().includes('fresher') && !updatedForm.experienceType) {
        updatedForm.experienceType = 'Fresher';
      }
    }

    setForm(updatedForm);

    if (touched[field] || Object.keys(formErrors).length > 0) {
      const { errors } = validateCandidateForm(updatedForm);
      setFormErrors(errors);
    }
  };

  const handleFieldBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const { errors } = validateCandidateForm(form);
    setFormErrors(errors);
  };

  const handleMoveToProbation = async (record) => {
    if (transitionProcessingId) return;
    const lifecycle = getTrainingLifecycle(record);
    const promptText =
      lifecycle.trainingDays >= 8
        ? `${record.candidateName} has completed ${lifecycle.trainingDays} days of training. Move them to 3-Month Probation (8 training days counted) and activate their Probation Employee account?`
        : `${record.candidateName} is currently on Day ${lifecycle.trainingDays} of 8 in training. Move them to 3-Month Probation early (8 training days will still be counted)?`;
    const confirmed = await feedback.confirm(promptText, {
      title: 'Start Probation Period',
      confirmLabel: 'Move to Probation',
      cancelLabel: 'Cancel',
      tone: 'warning',
    });
    if (!confirmed) return;

    setTransitionProcessingId(record._id);
    try {
      const { data } = await api.post(`/api/interviews/${record._id}/probation-decision`, {
        decision: 'probation',
      });
      feedback.success(data?.message || `${record.candidateName} moved to Probation.`);
      await load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to move trainee to probation'));
    } finally {
      setTransitionProcessingId('');
    }
  };

  const handleConvertToOfficialEmployee = async (record) => {
    if (transitionProcessingId) return;
    const lifecycle = getTrainingLifecycle(record);
    const remainingDays = Math.max(0, lifecycle.probationTotalDays - lifecycle.probationDays);
    const promptText = lifecycle.isProbationReady
      ? `${record.candidateName} has completed ${lifecycle.probationDays} / ${lifecycle.probationTotalDays} probation days. Convert to an Official Full-Time Employee now?`
      : `${record.candidateName} is at ${lifecycle.probationDays} / ${lifecycle.probationTotalDays} probation days (${remainingDays} days remaining). Convert to an Official Full-Time Employee now?`;
    const confirmed = await feedback.confirm(promptText, {
      title: 'Convert to Official Employee',
      confirmLabel: 'Convert to Employee',
      cancelLabel: 'Cancel',
      tone: 'warning',
    });
    if (!confirmed) return;

    setTransitionProcessingId(record._id);
    try {
      let employeeUserId = lifecycle.employeeId;
      if (!employeeUserId) {
        const { data: probRes } = await api.post(`/api/interviews/${record._id}/probation-decision`, {
          decision: 'probation',
        });
        employeeUserId = probRes?.candidate?.convertedUserId;
      }
      if (!employeeUserId) {
        feedback.error('Unable to locate employee profile for conversion.');
        return;
      }
      const { data } = await api.post(`/api/users/${employeeUserId}/probation-decision`, {
        decision: 'official',
      });
      feedback.success(data?.message || `${record.candidateName} converted to an Official Employee!`);
      await load();
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to convert to official employee'));
    } finally {
      setTransitionProcessingId('');
    }
  };

  const loadAgreementsCount = async () => {
    try {
      const res = await api.get('/api/agreements');
      const list = asArray(res.data);
      setAgreementsVaultCount(list.filter((a) => a.status === 'signed' || a.candidateHasSigned).length);
    } catch {
      // ignore
    }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const recordResponse = await api.get('/api/interviews');
      setRecords(asArray(recordResponse.data));
    } catch (requestError) {
      setError(getApiError(requestError, 'Unable to load recruitment records'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    loadAgreementsCount();
  }, []);

  // Synchronize active subtab when switching section
  useEffect(() => {
    if (currentSection.tabs.length && !currentSection.tabs.some((t) => t.id === activeSubTab)) {
      setActiveSubTab(currentSection.tabs[0].id);
    }
  }, [activeSectionKey, currentSection]);

  useEffect(() => {
    if (activeSectionKey !== 'joining-schedule') return;
    api
      .get('/api/interviews/joining-schedules')
      .then((res) => {
        setJoiningSchedules(Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {});
  }, [activeSectionKey]);

  const persistJoiningSchedules = async (nextList) => {
    setSavingSchedules(true);
    try {
      const res = await api.put('/api/interviews/joining-schedules', { schedules: nextList });
      setJoiningSchedules(Array.isArray(res.data) ? res.data : nextList);
      feedback.success('Joining date & time saved');
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to save joining date & time'));
    } finally {
      setSavingSchedules(false);
    }
  };

  // Compute counts for all tabs across all sections
  const counts = useMemo(() => {
    const result = {
      // Daily
      'New candidates info': 0,
      'Interview Scheduled': 0,
      Rescheduled: 0,
      'No Response': 0,
      // Interview
      '1st Round': 0,
      '2nd Round': 0,
      Selected: 0,
      Rejected: 0,
      // Assessment
      Pending: 0,
      Running: 0,
      Red: 0,
      Yellow: 0,
      Green: 0,
      // Training
      'All Trainees': 0,
      Ongoing: 0,
      Completed: 0,
      Ineligible: 0,
      Left: 0,
      Discontinued: 0,
      // Agreements
      'pre-joining': 0,
      studio: records.length,
      vault: agreementsVaultCount,
      joining: 0,
    };

    records.forEach((record) => {
      const norm = normalizeStatus(record.status);
      const tNorm = normalizeStatus(record.trainingStatus);
      const stageNorm = normalizeStatus(record.stage);

      // Pre-joining count (eligible or active in pre-joining workflow)
      if (
        record.preJoiningStatus === 'completed' ||
        record.preJoiningStatus === 'mail_sent' ||
        norm === 'selected' ||
        norm === 'completed' ||
        tNorm === 'completed' ||
        norm.includes('probation') ||
        norm.includes('joining')
      ) {
        result['pre-joining'] += 1;
      }

      // Final stage / joining count
      if (
        norm === 'selected' ||
        norm === 'completed' ||
        tNorm === 'completed' ||
        norm.includes('probation') ||
        norm.includes('joining') ||
        Boolean(record.joiningDateProvided) ||
        Boolean(record.joiningDate) ||
        stageNorm.includes('training')
      ) {
        result.joining += 1;
      }

      // Daily
      if (norm.includes('new candidate')) {
        result['New candidates info'] += 1;
      } else if (norm.includes('interview scheduled') || norm === 'scheduled') {
        result['Interview Scheduled'] += 1;
      } else if (norm.includes('reschedule')) {
        result.Rescheduled += 1;
      } else if (norm.includes('no response') || norm.includes('no respones')) {
        result['No Response'] += 1;
      }

      // Interview
      if (norm.includes('1st round')) result['1st Round'] += 1;
      else if (norm.includes('2nd round')) result['2nd Round'] += 1;
      else if (norm.includes('selected')) result.Selected += 1;
      else if (norm.includes('rejected')) result.Rejected += 1;

      // Assessment
      if (norm === 'running' || norm.includes('running')) {
        result.Running += 1;
      } else if (norm === 'red' || norm.includes('red')) {
        result.Red += 1;
      } else if (norm === 'yellow' || norm.includes('yellow')) {
        result.Yellow += 1;
      } else if (norm === 'green' || norm.includes('green')) {
        result.Green += 1;
      } else if (norm === 'pending' || norm.includes('pending') || norm === 'assessment' || norm.includes('assessment')) {
        result.Pending += 1;
      }

      // Training
      if (getSectionForRecord(record) === 'training') {
        const lifecycle = getTrainingLifecycle(record);
        result['All Trainees'] += 1;
        if (result[lifecycle.bucket] !== undefined) {
          result[lifecycle.bucket] += 1;
        }
      }
    });

    return result;
  }, [records, agreementsVaultCount]);

  // Filter records by current section, active sub-tab, search, and branch
  const filtered = useMemo(() => {
    return records.filter((record) => {
      const sec = getSectionForRecord(record);
      if (sec !== activeSectionKey) return false;

      const norm = normalizeStatus(record.status);

      // Match subtab
      let matchesSubTab = false;
      if (activeSectionKey === 'daily') {
        if (activeSubTab === 'New candidates info')
          matchesSubTab =
            norm.includes('new candidate') ||
            (!norm.includes('interview scheduled') &&
              norm !== 'scheduled' &&
              !norm.includes('reschedule') &&
              !norm.includes('no response') &&
              !norm.includes('no respones'));
        else if (activeSubTab === 'Interview Scheduled')
          matchesSubTab = norm.includes('interview scheduled') || norm === 'scheduled';
        else if (activeSubTab === 'Rescheduled') matchesSubTab = norm.includes('reschedule');
        else if (activeSubTab === 'No Response')
          matchesSubTab = norm.includes('no response') || norm.includes('no respones');
      } else if (activeSectionKey === 'interview') {
        if (activeSubTab === '1st Round') matchesSubTab = norm.includes('1st round');
        else if (activeSubTab === '2nd Round') matchesSubTab = norm.includes('2nd round');
        else if (activeSubTab === 'Selected') matchesSubTab = norm.includes('selected');
        else if (activeSubTab === 'Rejected') matchesSubTab = norm.includes('rejected');
      } else if (activeSectionKey === 'assessment') {
        if (activeSubTab === 'Pending')
          matchesSubTab = norm === 'pending' || norm.includes('pending');
        else if (activeSubTab === 'Running')
          matchesSubTab = norm === 'running' || norm.includes('running');
        else if (activeSubTab === 'Red')
          matchesSubTab = norm === 'red' || norm.includes('red');
        else if (activeSubTab === 'Yellow')
          matchesSubTab = norm === 'yellow' || norm.includes('yellow');
        else if (activeSubTab === 'Green')
          matchesSubTab = norm === 'green' || norm.includes('green');
        else matchesSubTab = norm.includes('assessment');
      } else if (activeSectionKey === 'training') {
        if (activeSubTab === 'All Trainees') {
          matchesSubTab = true;
        } else {
          matchesSubTab = getTrainingLifecycle(record).bucket === activeSubTab;
        }
      }

      if (!matchesSubTab) return false;

      // Branch filter
      if (branchFilter && record.branch !== branchFilter) return false;

      // Search
      const query = search.trim().toLowerCase();
      if (!query) return true;
      return [
        record.candidateName,
        record.phoneNumber,
        record.candidateReference,
        record.candidatePost,
        record.branch,
        record.comments,
        record.remarks,
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [records, activeSectionKey, activeSubTab, branchFilter, search]);

  const openCreate = () => {
    setSelected('new');
    setFormErrors({});
    setTouched({});
    setCvFileName('');
    let defaultStatus = 'New candidates info';
    if (['New candidates info', 'Interview Scheduled', 'Rescheduled', 'No Response'].includes(activeSubTab)) {
      defaultStatus = activeSubTab;
    }

    setForm({
      ...emptyForm(),
      status: defaultStatus,
    });
  };

  const save = async () => {
    const { isValid, errors } = validateCandidateForm(form);
    if (!isValid) {
      setFormErrors(errors);
      const allTouched = {
        candidateName: true,
        phoneNumber: true,
        email: true,
        candidatePost: true,
        entryDate: true,
        interviewDate: true,
        interviewTime: true,
        branch: true,
        comments: true,
      };
      Object.keys(errors).forEach((k) => { allTouched[k] = true; });
      setTouched((prev) => ({ ...prev, ...allTouched }));
      const firstError = Object.values(errors)[0];
      feedback.error(firstError || 'Please fix the errors in the form before saving.');
      return;
    }

    setSubmitting(true);
    try {
      const notes = (form.comments || form.remarks || '').trim();
      const currentKey = getStageKeyForStatus(form.status);
      const prevStageNotes = {};
      if (notes) prevStageNotes[currentKey] = notes;

      const code = form.countryCode || '+91';
      const cleanDigits = (form.phoneNumber || '').replace(/\D/g, '');
      const formattedPhone = cleanDigits ? `${code} ${cleanDigits}` : '';

      const payload = {
        ...form,
        phoneNumber: formattedPhone,
        stageNotes: prevStageNotes,
        comments: notes,
        remarks: notes,
      };
      if (pendingCvFile && String(payload.cvUrl || '').startsWith('blob:')) {
        delete payload.cvUrl;
      }
      const createdRes = await api.post('/api/interviews', payload);
      const createdId = createdRes?.data?._id;
      if (pendingCvFile && createdId) {
        const cvFormData = new FormData();
        cvFormData.append('file', pendingCvFile);
        cvFormData.append('candidateId', createdId);
        await api.post('/api/interviews/upload-cv', cvFormData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      feedback.success('Candidate created successfully');
      setPendingCvFile(null);
      setCvFileName('');
      setSelected(null);
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to save candidate'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendCandidateMail = async (record) => {
    if (!record.email || !String(record.email).includes('@')) {
      feedback.error('Candidate does not have a valid email address. Edit the candidate to add an email first.');
      return;
    }

    const confirmed = await feedback.confirm(
      `Are you sure you want to send the pre-joining email to ${record.candidateName || 'this candidate'} (${record.email})?`,
      {
        title: 'Confirm Pre-Joining Email',
        confirmLabel: 'Yes',
        cancelLabel: 'No',
        tone: 'warning',
      }
    );
    if (!confirmed) return;

    try {
      setSendingMailId(record._id);
      const res = await api.post(`/api/agreements/pre-joining/${record._id}/send-email`);
      feedback.success(res.data?.message || 'Pre-joining email sent successfully via SMTP.');
      setRecords((prev) =>
        prev.map((item) =>
          item._id === record._id
            ? {
                ...item,
                preJoiningStatus: res.data?.preJoiningStatus || 'mail_sent',
                preJoiningSentAt: new Date().toISOString(),
              }
            : item
        )
      );
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Failed to send pre-joining email'));
    } finally {
      setSendingMailId(null);
    }
  };

  const remove = async (record) => {
    const accepted = await feedback.confirm(
      `Delete recruitment record for ${record.candidateName}?`,
      { title: 'Delete candidate record', confirmLabel: 'Delete', tone: 'danger' }
    );
    if (!accepted) return;
    try {
      await api.delete(`/api/interviews/${record._id}`);
      feedback.success('Candidate record deleted');
      load();
    } catch (requestError) {
      feedback.error(getApiError(requestError, 'Unable to delete candidate'));
    }
  };

  if (loading) return <LoadingState label="Loading recruitment data…" />;
  if (error) return <ErrorState message={error} retry={load} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Page Header matching active stage */}
      <PageHeader
        title={currentSection.title}
        breadcrumbs={['Recruitment Management', currentSection.title]}
        actions={
          <div className="flex items-center gap-2">
            {activeSectionKey === 'training' && (
              <div className="inline-flex items-stretch rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                <div
                  style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                  className="px-4 py-2 text-white font-semibold text-xs flex items-center gap-2 select-none"
                >
                  <Users size={15} />
                  <span>Trainee Candidates</span>
                  <span className="bg-white/25 text-white text-[11px] font-bold px-2 py-0.5 rounded-full leading-none">
                    {counts['All Trainees'] || 0}
                  </span>
                </div>
                <div className="w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  onClick={() => {
                    const rows = filtered.map((r) => {
                      const lc = getTrainingLifecycle(r);
                      return {
                        'Candidate Name': r.candidateName,
                        'Phone Number': r.phoneNumber,
                        'Post Applied': r.candidatePost,
                        'Branch': r.branch,
                        'Current Stage': lc.label,
                        'Training Days': `${lc.trainingDays} / 8`,
                        'Probation Days': lc.phase === 'probation' ? `${lc.probationDays} / ${lc.probationTotalDays}` : (lc.phase === 'official' ? 'Completed' : '—'),
                        'Joining / Training Date': r.trainingStartDate || r.candidateJoinedOn || r.joiningDateProvided || r.interviewDate || '',
                        'Remarks / Feedback': r.remarks || r.comments || '',
                      };
                    });
                    downloadCsv(`training-attendance-sheet-${new Date().toISOString().slice(0, 10)}.csv`, rows);
                    feedback.success('Training attendance sheet exported');
                  }}
                  className="px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-2 transition cursor-pointer"
                >
                  <CalendarDays size={15} className="text-slate-500 dark:text-slate-400" />
                  <span>Attendance Sheet</span>
                </button>
              </div>
            )}
            {activeSectionKey === 'assessment' && (
              <ToolbarButton
                icon={Link2}
                onClick={() => {
                  const base = (
                    import.meta.env.VITE_ASSESSMENT_PORTAL_URL ||
                    `${window.location.protocol}//${window.location.hostname}:5174`
                  ).replace(/\/$/, '');
                  const url = `${base}/register`;
                  navigator.clipboard.writeText(url);
                  feedback.success(`Assessment link copied: ${url}`);
                }}
              >
                Copy Assessment Link
              </ToolbarButton>
            )}
            {activeSectionKey !== 'agreements' && activeSectionKey !== 'training' && activeSectionKey !== 'joining-schedule' && (
              <ToolbarButton
                icon={Download}
                onClick={() =>
                  downloadCsv(`recruitment-${activeSectionKey}-candidates.csv`, filtered)
                }
              >
                Export CSV
              </ToolbarButton>
            )}
            {activeSectionKey !== 'agreements' && activeSectionKey !== 'training' && activeSectionKey !== 'joining-schedule' && (
              <button
                type="button"
                onClick={openCreate}
                style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-4 py-2 text-xs font-semibold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus size={14} />
                <span>Add Candidate</span>
              </button>
            )}
          </div>
        }
      >
        {activeSectionKey === 'training' && currentSection.subtitle && (
          <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-1">
            {currentSection.subtitle}
          </p>
        )}
      </PageHeader>

      {/* 2. Pipeline Subtabs with Clean Underline Indicator */}
      {currentSection.tabs.length > 0 && (
        <div className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar pt-1">
        {currentSection.tabs.map((tab) => {
          const isActive = activeSubTab === tab.id;
          const count = counts[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              style={
                isActive
                  ? {
                      borderColor: 'var(--erp-primary, #2563eb)',
                      color: 'var(--erp-primary, #2563eb)',
                    }
                  : undefined
              }
              className={`flex items-center gap-2 pb-2.5 text-xs sm:text-sm font-semibold transition cursor-pointer shrink-0 border-b-2 -mb-px ${
                isActive
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              <span
                style={
                  isActive
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--erp-primary, #2563eb) 14%, transparent)',
                        color: 'var(--erp-primary, #2563eb)',
                      }
                    : undefined
                }
                className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {/* 4. Main Section Body */}
      {activeSectionKey === 'joining-schedule' ? (
        (() => {
          const todayKey = todayIso();
          const sortedSchedules = [...joiningSchedules].sort((a, b) =>
            `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`)
          );
          const upcomingCount = sortedSchedules.filter((s) => (s.date || '') >= todayKey).length;
          const pastCount = sortedSchedules.length - upcomingCount;
          const nextSlot = sortedSchedules.find((s) => (s.date || '') >= todayKey) || null;
          const presetTimes = [
            { value: '09:30', label: '09:30 AM' },
            { value: '10:00', label: '10:00 AM' },
            { value: '10:30', label: '10:30 AM' },
            { value: '11:00', label: '11:00 AM' },
            { value: '14:00', label: '02:00 PM' },
          ];
          const primaryTintBg = 'color-mix(in srgb, var(--erp-primary, #2563eb) 12%, transparent)';
          const primaryTintBorder = 'color-mix(in srgb, var(--erp-primary, #2563eb) 28%, transparent)';

          const handleAddSchedule = (e) => {
            e.preventDefault();
            if (!newSchedule.date || !newSchedule.time) return;
            const next = [
              ...joiningSchedules,
              { id: `${Date.now()}`, date: newSchedule.date, time: newSchedule.time },
            ];
            setNewSchedule({ date: '', time: '' });
            persistJoiningSchedules(next);
          };

          const formatCalendarParts = (iso) => {
            if (!iso) return { day: '--', month: '---', weekday: 'Scheduled' };
            const parsed = new Date(`${iso}T12:00:00`);
            if (Number.isNaN(parsed.getTime())) return { day: '--', month: '---', weekday: iso };
            return {
              day: String(parsed.getDate()).padStart(2, '0'),
              month: parsed.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
              weekday: parsed.toLocaleDateString('en-US', { weekday: 'long' }),
            };
          };

          return (
            <div className="space-y-5">
              {/* Top KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs flex items-center gap-3.5">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: primaryTintBg, color: 'var(--erp-primary, #2563eb)' }}
                  >
                    <CalendarDays size={20} />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Total Joining Slots
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                      {sortedSchedules.length}
                    </span>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Upcoming / Today
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                        {upcomingCount}
                      </span>
                      {nextSlot && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                          Next: {formatDate(nextSlot.date)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Clock size={20} />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Past Schedules
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                      {pastCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* Add New Joining Schedule Card */}
              <form
                onSubmit={handleAddSchedule}
                className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: primaryTintBg, color: 'var(--erp-primary, #2563eb)' }}
                    >
                      <Plus size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Schedule New Joining Date &amp; Time
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pick an official onboarding date and reporting time for candidates
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end text-xs">
                  <div className="md:col-span-4">
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Joining Date
                    </label>
                    <div className="relative">
                      <CalendarDays
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="date"
                        value={newSchedule.date}
                        onChange={(e) => setNewSchedule((prev) => ({ ...prev, date: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-slate-900 dark:text-white font-medium focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 transition"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-5">
                    <div className="flex items-center justify-between mb-1.5 gap-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300">
                        Joining Time
                      </label>
                      <div className="flex items-center gap-1 flex-wrap">
                        {presetTimes.map((preset) => {
                          const isChosen = newSchedule.time === preset.value;
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => setNewSchedule((prev) => ({ ...prev, time: preset.value }))}
                              style={
                                isChosen
                                  ? {
                                      backgroundColor: primaryTintBg,
                                      borderColor: primaryTintBorder,
                                      color: 'var(--erp-primary, #2563eb)',
                                    }
                                  : undefined
                              }
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition ${
                                isChosen
                                  ? 'border-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="relative">
                      <Clock
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="time"
                        value={newSchedule.time}
                        onChange={(e) => setNewSchedule((prev) => ({ ...prev, time: e.target.value }))}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-slate-900 dark:text-white font-medium focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 transition"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={!newSchedule.date || !newSchedule.time || savingSchedules}
                      style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                      className="w-full px-4 py-2.5 rounded-xl text-white font-semibold text-xs shadow-xs flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-45 cursor-pointer transition"
                    >
                      <Plus size={15} />
                      <span>{savingSchedules ? 'Saving…' : 'Add Joining Slot'}</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Saved Joining Schedules List */}
              {sortedSchedules.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
                  <div
                    className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                    style={{ backgroundColor: primaryTintBg, color: 'var(--erp-primary, #2563eb)' }}
                  >
                    <CalendarDays size={22} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                    No Joining Schedules Added Yet
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Use the scheduler above to add upcoming onboarding dates and reporting times for candidates.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {sortedSchedules.map((item) => {
                    const cal = formatCalendarParts(item.date);
                    const isToday = item.date === todayKey;
                    const isPast = (item.date || '') < todayKey;
                    const isEditingThis = editingScheduleId === item.id;
                    const formattedTime = item.time ? to12HourTime(item.time) : '—';

                    return (
                      <div
                        key={item.id}
                        className="group bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs hover:shadow-sm transition-all flex flex-col justify-between gap-3"
                      >
                        {isEditingThis ? (
                          <div className="space-y-3 text-xs">
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                                <input
                                  type="date"
                                  value={editingScheduleForm.date}
                                  onChange={(e) =>
                                    setEditingScheduleForm((prev) => ({ ...prev, date: e.target.value }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Time</label>
                                <input
                                  type="time"
                                  value={editingScheduleForm.time}
                                  onChange={(e) =>
                                    setEditingScheduleForm((prev) => ({ ...prev, time: e.target.value }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingScheduleId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <X size={12} /> Cancel
                              </button>
                              <button
                                type="button"
                                disabled={!editingScheduleForm.date || !editingScheduleForm.time || savingSchedules}
                                onClick={() => {
                                  const next = joiningSchedules.map((s) =>
                                    s.id === item.id
                                      ? { ...s, date: editingScheduleForm.date, time: editingScheduleForm.time }
                                      : s
                                  );
                                  setEditingScheduleId(null);
                                  persistJoiningSchedules(next);
                                }}
                                style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                                className="px-3 py-1.5 rounded-lg text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Check size={12} /> Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div
                                className="w-13 h-14 rounded-xl border flex flex-col items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: primaryTintBg,
                                  borderColor: primaryTintBorder,
                                  color: 'var(--erp-primary, #2563eb)',
                                }}
                              >
                                <span className="text-[10px] font-bold tracking-wider leading-none">
                                  {cal.month}
                                </span>
                                <span className="text-lg font-extrabold leading-tight mt-0.5">
                                  {cal.day}
                                </span>
                              </div>

                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    {formatDate(item.date)}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      isToday
                                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                        : isPast
                                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                          : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                                    }`}
                                    style={
                                      !isToday && !isPast
                                        ? {
                                            backgroundColor: primaryTintBg,
                                            color: 'var(--erp-primary, #2563eb)',
                                          }
                                        : undefined
                                    }
                                  >
                                    {isToday ? 'Today' : isPast ? 'Past' : 'Upcoming'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="truncate">{cal.weekday}</span>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                                    <Clock size={12} style={{ color: 'var(--erp-primary, #2563eb)' }} />
                                    {formattedTime}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={savingSchedules}
                                onClick={() => {
                                  setEditingScheduleId(item.id);
                                  setEditingScheduleForm({ date: item.date || '', time: item.time || '' });
                                }}
                                title="Edit slot"
                                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={savingSchedules}
                                onClick={() =>
                                  persistJoiningSchedules(joiningSchedules.filter((x) => x.id !== item.id))
                                }
                                title="Remove slot"
                                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()
      ) : activeSectionKey === 'agreements' ? (
        <AgreementModule
          initialCandidateId={selectedAgreementCandidateId}
          activeTab={activeSubTab}
          onTabChange={setActiveSubTab}
          onCandidateChange={(cId) => {
            setSelectedAgreementCandidateId(cId || '');
            if (cId) {
              setSearchParams({ section: 'agreements', candidateId: cId });
            } else {
              setSearchParams({ section: 'agreements' });
            }
          }}
          hideSubtabs={true}
        />
      ) : (
        <section className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">

        {/* Integrated Filter Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="w-full sm:max-w-md">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={`Search ${activeSubTab} by name, phone, post, remarks...`}
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto self-end sm:self-auto">
            <div className="relative w-full sm:w-auto">
              <select
                className="appearance-none w-full sm:w-auto bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 pr-8 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 transition focus:outline-none cursor-pointer"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <option value="">All Branches</option>
                {BRANCH_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>

            {(search || branchFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setBranchFilter('');
                }}
                className="border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-600 dark:text-slate-300 rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
                title="Reset Filters"
              >
                <RotateCcw size={13} className="text-slate-400" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Content Area: Candidates Pipeline Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">CANDIDATE</th>
                <th className="py-2.5 px-2.5">PHONE NUMBER</th>
                <th className="py-2.5 px-2.5">POST</th>
                <th className="py-2.5 px-2.5">BRANCH</th>
                <th className="py-2.5 px-2.5">STATUS</th>
                <th className="py-2.5 px-2.5">
                  {activeSectionKey === 'training'
                    ? 'STAGE PROGRESS'
                    : activeSectionKey === 'assessment'
                    ? 'ASSESSMENT SCORE'
                    : 'SCHEDULED TIMING'}
                </th>
                <th className="py-2.5 px-2.5">COMMENTS / NOTES</th>
                <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400 dark:text-slate-500 font-normal">
                    No candidates found.
                  </td>
                </tr>
              ) : (
                filtered.map((record) => {
                  const trainingLifecycle = activeSectionKey === 'training' ? getTrainingLifecycle(record) : null;
                  const statusLabel = trainingLifecycle ? trainingLifecycle.label : record.status;
                  const statusTone = trainingLifecycle ? trainingLifecycle.tone : getStatusTone(record.status);
                  const isBusyTransition = transitionProcessingId === record._id;

                  return (
                  <tr
                    key={record._id}
                    onClick={() => navigate(`/interview/${record._id}`)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/interview/${record._id}`);
                        }}
                        className="flex items-center gap-3 text-left cursor-pointer group"
                      >
                        <Avatar user={record} size="sm" />
                        <div>
                          <strong className="block text-slate-900 dark:text-white font-bold group-hover:text-blue-600 transition-colors">
                            {record.candidateName}
                          </strong>
                          <small className="text-slate-400 font-normal">
                            {record.candidateReference
                              ? `Ref: ${record.candidateReference}`
                              : record.email || 'Direct'}
                          </small>
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-2.5 font-semibold text-slate-700 dark:text-slate-300">
                      {record.phoneNumber || '—'}
                    </td>
                    <td className="py-2.5 px-2.5 font-medium text-slate-700 dark:text-slate-300">
                      {record.candidatePost || '—'}
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600 dark:text-slate-400">
                      <span className="inline-block bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded font-medium text-[11px]">
                        {record.branch || 'Ahmedabad'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <StatusBadge tone={statusTone}>
                        {statusLabel}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600 dark:text-slate-400 min-w-[170px]">
                      {activeSectionKey === 'training' && trainingLifecycle ? (
                        trainingLifecycle.phase === 'probation' ? (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="text-amber-700 dark:text-amber-300">
                                {trainingLifecycle.probationDays} / {trainingLifecycle.probationTotalDays} Days
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {trainingLifecycle.isProbationReady
                                  ? 'Ready!'
                                  : `${Math.max(0, trainingLifecycle.probationTotalDays - trainingLifecycle.probationDays)}d left`}
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-amber-100 dark:bg-amber-950 overflow-hidden">
                              <div
                                className="h-1.5 rounded-full bg-amber-500 transition-all"
                                style={{
                                  width: `${Math.min(100, Math.round((trainingLifecycle.probationDays / trainingLifecycle.probationTotalDays) * 100))}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {trainingLifecycle.trainingCreditDays > 0
                                ? `Includes ${trainingLifecycle.trainingCreditDays} training days`
                                : '3-month probation'}
                            </span>
                          </div>
                        ) : trainingLifecycle.phase === 'official' ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                              Full Time · Official
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {trainingLifecycle.officialDate
                                ? `Converted ${formatDate(trainingLifecycle.officialDate)}`
                                : 'Onboarding completed'}
                            </span>
                          </div>
                        ) : trainingLifecycle.phase === 'dropped' ? (
                          <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            {trainingLifecycle.label}
                          </span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className={trainingLifecycle.isDay8Ready ? 'text-emerald-700 dark:text-emerald-300' : 'text-blue-700 dark:text-blue-300'}>
                                Day {Math.min(trainingLifecycle.trainingDays, 8)} / 8
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {trainingLifecycle.isDay8Ready
                                  ? 'Ready for Probation'
                                  : `${Math.max(0, 8 - trainingLifecycle.trainingDays)}d left`}
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-1.5 rounded-full transition-all ${
                                  trainingLifecycle.isDay8Ready ? 'bg-emerald-500' : 'bg-blue-500'
                                }`}
                                style={{
                                  width: `${Math.min(100, Math.round((trainingLifecycle.trainingDays / 8) * 100))}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] text-slate-400">
                              8-day training period
                            </span>
                          </div>
                        )
                      ) : activeSectionKey === 'assessment' ? (
                        record.interviewScore && record.interviewScore !== 'Pending' ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              record.status === 'Green'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : record.status === 'Yellow'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                : record.status === 'Red'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                : record.status === 'Running'
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 animate-pulse'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {String(record.interviewScore).replace(/\s*\(\d+%\)/g, '')}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-medium text-[11px] italic">
                            {record.status === 'Running' ? 'In progress...' : 'Pending exam'}
                          </span>
                        )
                      ) : record.interviewDate ? (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatDate(record.interviewDate)}
                          </span>
                          {record.interviewTime && (
                            <span className="text-slate-500 block text-[11px]">
                              {record.interviewTime}
                            </span>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-600 dark:text-slate-400 max-w-[240px]">
                      <span
                        className="line-clamp-2 text-slate-700 dark:text-slate-300 font-normal text-[11px]"
                        title={record.comments || record.remarks || ''}
                      >
                        {record.comments || record.remarks || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {activeSectionKey === 'training' && trainingLifecycle && (
                          <>
                            {trainingLifecycle.phase === 'training' && (
                              <button
                                type="button"
                                disabled={isBusyTransition}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMoveToProbation(record);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                  trainingLifecycle.isDay8Ready
                                    ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs'
                                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80'
                                }`}
                                title="Move candidate to 3-Month Probation (counts 8 training days)"
                              >
                                <ArrowRight size={12} />
                                <span>{isBusyTransition ? 'Saving…' : 'Move to Probation'}</span>
                              </button>
                            )}
                            {trainingLifecycle.phase === 'probation' && (
                              <button
                                type="button"
                                disabled={isBusyTransition}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleConvertToOfficialEmployee(record);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                  trainingLifecycle.isProbationReady
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80'
                                }`}
                                title="Convert probationer to Official Full-Time Employee"
                              >
                                <CheckCircle2 size={12} />
                                <span>{isBusyTransition ? 'Saving…' : 'Convert to Employee'}</span>
                              </button>
                            )}
                            {(trainingLifecycle.phase === 'probation' ||
                              trainingLifecycle.phase === 'official') &&
                              trainingLifecycle.employeeId && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/employee/${trainingLifecycle.employeeId}`);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 transition-colors cursor-pointer whitespace-nowrap"
                                  title="Open Employee Profile"
                                >
                                  <UserCheck size={12} />
                                  <span>Profile</span>
                                </button>
                              )}
                          </>
                        )}
                        <button
                          className="w-8 h-8 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingCandidate(record);
                          }}
                          title="View Personal & Professional Information"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          className="w-8 h-8 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          type="button"
                          disabled={sendingMailId === record._id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSendCandidateMail(record);
                          }}
                          title={
                            record.preJoiningStatus === 'mail_sent' || record.preJoiningStatus === 'completed'
                              ? 'Resend Pre-Joining Email via SMTP'
                              : 'Send Pre-Joining Email via SMTP'
                          }
                        >
                          {sendingMailId === record._id ? (
                            <div className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <Send size={14} />
                          )}
                        </button>
                        <button
                          className="w-8 h-8 rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (record.preJoiningStatus === 'completed') {
                              setSelectedAgreementCandidateId(record._id);
                              setMainSection('agreements');
                              setActiveSubTab('studio');
                              setSearchParams({ section: 'agreements', candidateId: record._id });
                            } else {
                              feedback.warning('Candidate must submit the Pre-Joining form before opening Agreement Studio & Editor.');
                              setMainSection('agreements');
                              setActiveSubTab('pre-joining');
                              setSearchParams({ section: 'agreements', tab: 'pre-joining' });
                            }
                          }}
                          title={
                            record.preJoiningStatus === 'completed'
                              ? 'Open in Agreement Studio & Editor'
                              : 'Awaiting Pre-Joining submission — open Pre-Joining dispatch'
                          }
                        >
                          <FileSignature size={14} />
                        </button>
                        <button
                          className="w-8 h-8 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setResetPasswordCandidate(record);
                          }}
                          title="Reset Assessment / Pre-Joining Password"
                        >
                          <KeyRound size={14} />
                        </button>
                        <button
                          className="w-8 h-8 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/edit-candidate/${record._id}`);
                          }}
                          title="Edit"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            remove(record);
                          }}
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Card Footer */}
        <div className="p-3.5 sm:p-4 bg-slate-50/50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Showing {filtered.length} entries</span>
          <span>Pipeline Stage: <strong className="text-slate-700 dark:text-slate-300">{activeSubTab}</strong></span>
        </div>
      </section>
      )}

      {/* 1. Add Candidate Modal - Simple Creation Form */}
      <Modal
        open={selected === 'new'}
        size="lg"
        title="Add New Candidate"
        onClose={() => setSelected(null)}
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 rounded-xl px-4 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={save}
              style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl px-5 py-2 text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              {submitting ? 'Creating…' : 'Create Candidate'}
            </button>
          </div>
        }
      >
        <div className="space-y-3.5 text-xs">
          {/* Row 1: Candidate Name * | Phone Number * */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Candidate Name <span className="text-rose-500">*</span>
              </label>
              <input
                className={`w-full bg-white dark:bg-slate-900 border ${
                  touched.candidateName && formErrors.candidateName
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                    : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none transition`}
                placeholder="Enter candidate name"
                value={form.candidateName}
                onChange={(event) => handleFieldChange('candidateName', event.target.value)}
                onBlur={() => handleFieldBlur('candidateName')}
              />
              {touched.candidateName && formErrors.candidateName && (
                <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                  <AlertCircle size={12} className="flex-shrink-0" />
                  <span>{formErrors.candidateName}</span>
                </p>
              )}
            </div>

            <PhoneInputField
              countryCode={form.countryCode || '+91'}
              phoneNumber={form.phoneNumber}
              placeholder="Enter phone number"
              onCountryCodeChange={(code) => handleFieldChange('countryCode', code)}
              onPhoneNumberChange={(digits) => handleFieldChange('phoneNumber', digits)}
              onBlur={() => handleFieldBlur('phoneNumber')}
              error={formErrors.phoneNumber}
              touched={touched.phoneNumber}
            />
          </div>

          {/* Email ID */}
          <div>
            <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
              Email ID <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="email"
              className={`w-full bg-white dark:bg-slate-900 border ${
                touched.email && formErrors.email
                  ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                  : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
              } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none transition`}
              placeholder="Enter candidate email address (e.g. name@example.com)"
              value={form.email}
              onChange={(event) => handleFieldChange('email', event.target.value)}
              onBlur={() => handleFieldBlur('email')}
            />
            {touched.email && formErrors.email && (
              <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                <AlertCircle size={12} className="flex-shrink-0" />
                <span>{formErrors.email}</span>
              </p>
            )}
          </div>

          {/* Row 2: Candidate Reference | Entry Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Candidate Reference
              </label>
              <input
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition"
                placeholder="Enter candidate reference or source"
                value={form.candidateReference}
                onChange={(event) => handleFieldChange('candidateReference', event.target.value)}
                onBlur={() => handleFieldBlur('candidateReference')}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Entry Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                className={`w-full bg-white dark:bg-slate-900 border ${
                  touched.entryDate && formErrors.entryDate
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                    : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none transition cursor-pointer`}
                value={form.entryDate}
                onChange={(event) => handleFieldChange('entryDate', event.target.value)}
                onBlur={() => handleFieldBlur('entryDate')}
              />
              {touched.entryDate && formErrors.entryDate && (
                <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                  <AlertCircle size={12} className="flex-shrink-0" />
                  <span>{formErrors.entryDate}</span>
                </p>
              )}
            </div>
          </div>

          {/* Row 3: Candidate Post | Interview Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Candidate Post <span className="text-rose-500">*</span>
              </label>
              <input
                className={`w-full bg-white dark:bg-slate-900 border ${
                  touched.candidatePost && formErrors.candidatePost
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                    : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none transition`}
                placeholder="Enter applied post / designation"
                value={form.candidatePost}
                onChange={(event) => handleFieldChange('candidatePost', event.target.value)}
                onBlur={() => handleFieldBlur('candidatePost')}
              />
              {touched.candidatePost && formErrors.candidatePost && (
                <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                  <AlertCircle size={12} className="flex-shrink-0" />
                  <span>{formErrors.candidatePost}</span>
                </p>
              )}
            </div>
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Interview Status
              </label>
              <select
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                value={form.status}
                onChange={(event) => handleFieldChange('status', event.target.value)}
              >
                <option value="New candidates info">New candidates info</option>
                <option value="Interview Scheduled">Interview Scheduled</option>
                <option value="Rescheduled">Rescheduled</option>
                <option value="No Response">No Response</option>
              </select>
            </div>
          </div>

          {/* Row 4: Schedule Interview Date | Schedule Interview Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Schedule Interview Date {['Interview Scheduled', 'Rescheduled'].includes(form.status) && <span className="text-rose-500">*</span>}
              </label>
              <input
                type="date"
                className={`w-full bg-white dark:bg-slate-900 border ${
                  touched.interviewDate && formErrors.interviewDate
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                    : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none transition cursor-pointer`}
                value={form.interviewDate}
                onChange={(event) => handleFieldChange('interviewDate', event.target.value)}
                onBlur={() => handleFieldBlur('interviewDate')}
              />
              {touched.interviewDate && formErrors.interviewDate && (
                <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                  <AlertCircle size={12} className="flex-shrink-0" />
                  <span>{formErrors.interviewDate}</span>
                </p>
              )}
            </div>
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Schedule Interview Time
              </label>
              <input
                type="time"
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                value={to24HourTime(form.interviewTime)}
                onChange={(event) => handleFieldChange('interviewTime', to12HourTime(event.target.value))}
                onBlur={() => handleFieldBlur('interviewTime')}
              />
            </div>
          </div>

          {/* Row 5: Branch and Resume / CV Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Branch <span className="text-rose-500">*</span>
              </label>
              <select
                className={`w-full bg-white dark:bg-slate-900 border ${
                  touched.branch && formErrors.branch
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                    : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
                } rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none transition cursor-pointer`}
                value={form.branch}
                onChange={(event) => handleFieldChange('branch', event.target.value)}
                onBlur={() => handleFieldBlur('branch')}
              >
                {BRANCH_OPTIONS.map((branch) => (
                  <option key={branch} value={branch}>
                    {branch}
                  </option>
                ))}
              </select>
              {touched.branch && formErrors.branch && (
                <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                  <AlertCircle size={12} className="flex-shrink-0" />
                  <span>{formErrors.branch}</span>
                </p>
              )}
            </div>

            <div>
              <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
                Resume / CV Document <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              {form.cvUrl ? (
                <div className="flex items-center justify-between gap-2 border border-purple-200 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-950/30 rounded-lg px-3 py-1.5 mt-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={15} className="text-purple-600 dark:text-purple-400 shrink-0" />
                    <span className="truncate text-xs font-semibold text-purple-900 dark:text-purple-200">
                      {cvFileName || 'CV Document Attached'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={form.cvUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1 text-purple-600 hover:text-purple-800 dark:hover:text-purple-300"
                      title="View CV"
                    >
                      <ExternalLink size={13} />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        handleFieldChange('cvUrl', '');
                        setCvFileName('');
                      }}
                      className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                      title="Remove CV"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 dark:hover:border-purple-400 rounded-lg px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 bg-slate-50 dark:bg-slate-900 cursor-pointer transition">
                  {uploadingCv ? (
                    <div className="w-4 h-4 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload size={14} className="text-purple-600 dark:text-purple-400" />
                  )}
                  <span className="font-medium">
                    {uploadingCv ? 'Uploading CV...' : 'Upload CV / Resume (PDF, DOC)'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.rtf,.txt"
                    onChange={handleUploadCvFile}
                    disabled={uploadingCv}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Row 6: Comments / Notes * (Mandatory) */}
          <div>
            <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
              Comments / Notes <span className="text-rose-500">* (Mandatory)</span>
            </label>
            <textarea
              rows={4}
              className={`w-full bg-white dark:bg-slate-900 border ${
                touched.comments && formErrors.comments
                  ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20 bg-rose-50/15'
                  : 'border-slate-200 dark:border-slate-700 focus:border-blue-500'
              } rounded-lg p-3 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none transition resize-y`}
              placeholder="Enter recruiter feedback or interview notes..."
              value={form.comments}
              onChange={(event) => handleFieldChange('comments', event.target.value)}
              onBlur={() => handleFieldBlur('comments')}
            />
            {touched.comments && formErrors.comments && (
              <p className="text-[11px] text-rose-500 font-medium mt-1 flex items-center gap-1">
                <AlertCircle size={12} className="flex-shrink-0" />
                <span>{formErrors.comments}</span>
              </p>
            )}
          </div>
        </div>
      </Modal>

      {/* Candidate Showcase Details Modal */}
      <CandidateDetailsModal
        candidate={viewingCandidate}
        open={Boolean(viewingCandidate)}
        onClose={() => setViewingCandidate(null)}
        onEdit={(cand) => {
          setViewingCandidate(null);
          navigate(`/edit-candidate/${cand._id}`);
        }}
        onDelete={(cand) => {
          setViewingCandidate(null);
          remove(cand);
        }}
        onUpdate={(updated) => {
          setRecords((prev) => prev.map((r) => (r._id === updated._id ? updated : r)));
          setViewingCandidate(null);
          const nextSec = getSectionForRecord(updated);
          setMainSection(nextSec);
          setActiveSubTab(nextSec === 'training' ? getTrainingLifecycle(updated).bucket : updated.status);
        }}
      />

      <ResetCandidatePasswordModal
        candidate={resetPasswordCandidate}
        onClose={() => setResetPasswordCandidate(null)}
      />
    </div>
  );
};

export default ManageInterviews;
