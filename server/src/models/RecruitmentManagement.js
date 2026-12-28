const { createPgModel } = require('../db/pgModel');
const { recruitmentManagement } = require('../db/schema');

const STATUSES = [
  'New Candidate Info',
  'New candidates info',
  'Interview Scheduled',
  'interview scheduled',
  'Reschedule',
  'Rescheduled',
  'No Response',
  'no respones',
  'Pending',
  'pending',
  'Running',
  'running',
  'Red',
  'red',
  'Yellow',
  'yellow',
  'Green',
  'green',
  'Assessment Done',
  'assessment done',
  '1st Round',
  '1st round',
  '2nd Round',
  '2nd round',
  'Selected',
  'selected',
  'Rejected',
  'rejected',
  'In Training',
  'Training Candidates',
  'training candidates',
  'Training',
  'All Trainees',
  'Ongoing',
  'ongoing',
  'Completed',
  'completed',
  'Ineligible',
  'ineligible',
  'Left',
  'left',
  'Discontinued',
  'discontinued',
  'Joined',
  'Scheduled',
  'Probation',
  'probation',
  'Moved to Probation',
  'moved to probation',
];

const STAGES = [
  'Daily Candidates Update',
  'Daily Candidate Update',
  'Assessment Update',
  'Interview Candidate Updates',
  'Training Candidates',
  'Joined Candidates',
];

const getStageForStatus = (status) => {
  const s = String(status || '').toLowerCase();
  if (['new candidate info', 'new candidates info', 'interview scheduled', 'scheduled', 'reschedule', 'rescheduled', 'no response', 'no respones'].includes(s)) {
    return 'Daily Candidates Update';
  }
  if (['assessment done', 'assessment', 'pending', 'running', 'red', 'yellow', 'green'].some((k) => s.includes(k))) {
    return 'Assessment Update';
  }
  if (['1st round', '2nd round', 'selected', 'rejected'].includes(s)) {
    return 'Interview Candidate Updates';
  }
  if (['in training', 'training candidates', 'training', 'all trainees', 'ongoing', 'completed', 'ineligible', 'left', 'discontinued', 'probation', 'moved to probation'].includes(s)) {
    return 'Training Candidates';
  }
  if (['joined'].includes(s)) {
    return 'Joined Candidates';
  }
  return 'Daily Candidates Update';
};

module.exports = createPgModel('RecruitmentManagement', recruitmentManagement, {
  textSearchFields: ['candidateName', 'email', 'phoneNumber', 'candidatePost'],
  populateMap: {
    convertedUserId: 'User',
    reportingManager: 'User',
    createdBy: 'User',
    updatedBy: 'User',
  },
  defaults: {
    branch: 'Ahmedabad',
    candidateType: 'Fresher',
    cvFile: null,
    stage: 'Daily Candidates Update',
    status: 'New candidates info',
    score: 0,
    totalQuestions: 30,
    percentage: 0,
    colorCategory: 'Pending',
    tabSwitchCount: 0,
    answers: {},
    trainingDurationDays: 8,
    trainingExtensions: [],
    trainingDay8Notified: false,
    trainingDay8Decision: 'Pending',
    probationDurationMonths: 3,
    probation3MonthNotified: false,
    probation3MonthDecision: 'Pending',
    reportingManager: null,
    preJoiningStatus: 'pending',
    preJoiningData: {},
    stageNotes: {},
  },
  preValidate: function syncFields() {
    if (this.status && (!this.stage || this.isModified('status'))) {
      this.stage = getStageForStatus(this.status);
    }
    const statusLower = String(this.status || '').toLowerCase();
    const stageLower = String(this.stage || '').toLowerCase();
    const isTrainingActive = stageLower.includes('training') || ['ongoing', 'in training', 'training', 'all trainees'].includes(statusLower);

    if (isTrainingActive && !this.trainingStartDate) {
      this.trainingStartDate = this.candidateJoinedOn || this.joiningDateProvided || this.entryDate || new Date();
    }
    if (['probation', 'moved to probation'].includes(statusLower)) {
      this.trainingDay8Decision = 'Moved to Probation';
      if (!this.probationStartDate) this.probationStartDate = new Date();
    }
    if (this.comments && !this.remarks) this.remarks = this.comments;
    if (this.remarks && !this.comments) this.comments = this.remarks;
    if (this.candidateReference && !this.candidateCode) this.candidateCode = this.candidateReference;
    if (this.candidateCode && !this.candidateReference) this.candidateReference = this.candidateCode;
    if (this.interviewScore && !this.assessmentScore) this.assessmentScore = this.interviewScore;
    if (this.assessmentScore && !this.interviewScore) this.interviewScore = this.assessmentScore;
  },
  statics: {
    statuses: STATUSES,
    stages: STAGES,
    getStageForStatus,
  },
});
