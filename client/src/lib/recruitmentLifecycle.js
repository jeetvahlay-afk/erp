/**
 * Shared classification and stage-eligibility helpers for Recruitment,
 * Pre-Joining, Agreement Studio, and Employee/Trainee rosters.
 */

export const normalizeStatus = (status) => String(status || '').trim().toLowerCase();

const DROPPED_STATUSES = new Set(['rejected', 'ineligible', 'left', 'discontinued']);
const TRAINING_STATUSES = new Set(['in training', 'training candidates', 'training', 'all trainees', 'ongoing']);

export const isDroppedStatus = (record) => {
  const norm = normalizeStatus(record?.status);
  const tNorm = normalizeStatus(record?.trainingStatus);
  const empProb = normalizeStatus(record?.convertedEmployee?.probationStatus || record?.probationStatus);
  return DROPPED_STATUSES.has(norm) || DROPPED_STATUSES.has(tNorm) || empProb === 'terminated';
};

export const isUserTrainee = (user) => {
  if (!user) return false;
  const empType = normalizeStatus(user.employmentType);
  const probStatus = normalizeStatus(user.probationStatus);
  const roleName = normalizeStatus(typeof user.role === 'string' ? user.role : user.role?.name);
  const desig = normalizeStatus(user.designation);
  if (empType === 'intern' || roleName === 'trainee') return true;
  return (
    desig.includes('trainee') &&
    empType !== 'full time' &&
    empType !== 'probation' &&
    probStatus !== 'in probation' &&
    probStatus !== 'completed'
  );
};

export const isUserProbation = (user) => {
  if (!user || isUserTrainee(user)) return false;
  const empType = normalizeStatus(user.employmentType);
  const probStatus = normalizeStatus(user.probationStatus);
  return empType === 'probation' || probStatus === 'in probation' || probStatus === 'extended';
};

export const getUserRosterBadge = (user) => {
  if (isUserTrainee(user)) {
    return {
      key: 'trainee',
      label: 'Trainee',
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    };
  }
  if (isUserProbation(user)) {
    return {
      key: 'probation',
      label: 'Probation',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    key: 'employee',
    label: 'Employee',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  };
};

export const getCandidateRosterBadge = (cand) => {
  if (!cand) {
    return {
      key: 'candidate',
      label: 'Candidate',
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    };
  }

  const norm = normalizeStatus(cand.status);
  const tNorm = normalizeStatus(cand.trainingStatus);
  const stageNorm = normalizeStatus(cand.stage);
  const emp = cand.convertedEmployee || null;
  const empType = normalizeStatus(emp?.employmentType);
  const empProb = normalizeStatus(emp?.probationStatus);

  if (isDroppedStatus(cand)) {
    return {
      key: 'dropped',
      label: cand.status || cand.trainingStatus || 'Inactive',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    };
  }

  if (empType === 'full time' || empProb === 'completed' || norm === 'joined' || norm === 'completed' || tNorm === 'completed') {
    return {
      key: 'employee',
      label: 'Official Employee',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }

  if (empType === 'probation' || empProb === 'in probation' || empProb === 'extended' || norm.includes('probation') || tNorm.includes('probation')) {
    return {
      key: 'probation',
      label: 'Probation',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }

  if (
    stageNorm.includes('training') ||
    TRAINING_STATUSES.has(norm) ||
    TRAINING_STATUSES.has(tNorm) ||
    empType === 'intern'
  ) {
    return {
      key: 'trainee',
      label: 'Trainee',
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    };
  }

  return {
    key: 'candidate',
    label: cand.status === 'Selected' ? 'Selected' : (cand.status || 'Candidate'),
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  };
};

export const getPersonCode = (person) => {
  if (!person) return '';
  return String(
    person.employeeId ||
    person.convertedEmployee?.employeeId ||
    person.candidateCode ||
    person.candidateReference ||
    person.rollNo ||
    ''
  ).trim();
};

export const isPreJoiningEligible = (record) => {
  if (!record || isDroppedStatus(record)) return false;
  const norm = normalizeStatus(record.status);
  const tNorm = normalizeStatus(record.trainingStatus);
  const stageNorm = normalizeStatus(record.stage);
  return (
    record.preJoiningStatus === 'completed' ||
    record.preJoiningStatus === 'mail_sent' ||
    norm === 'selected' ||
    norm === 'completed' ||
    tNorm === 'completed' ||
    norm.includes('probation') ||
    norm.includes('joining') ||
    stageNorm.includes('training') ||
    TRAINING_STATUSES.has(norm)
  );
};

export const isFinalStageCandidate = (record) => {
  if (!record || isDroppedStatus(record)) return false;
  const norm = normalizeStatus(record.status);
  const tNorm = normalizeStatus(record.trainingStatus);
  const stageNorm = normalizeStatus(record.stage);
  return (
    norm === 'selected' ||
    norm === 'completed' ||
    tNorm === 'completed' ||
    norm.includes('probation') ||
    norm.includes('joining') ||
    Boolean(record.joiningDateProvided) ||
    Boolean(record.joiningDate) ||
    stageNorm.includes('training') ||
    TRAINING_STATUSES.has(norm)
  );
};
