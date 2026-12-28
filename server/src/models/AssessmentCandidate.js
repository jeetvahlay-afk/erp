const { createPgModel } = require('../db/pgModel');
const { assessmentCandidates } = require('../db/schema');

module.exports = createPgModel('AssessmentCandidate', assessmentCandidates, {
  populateMap: {
    interviewId: 'RecruitmentManagement',
  },
  defaults: {
    religion: '',
    driveLocation: 'Ahmedabad',
    department: '',
    candidateType: 'Fresher',
    course: '',
    college: '',
    totalExperience: '',
    currentLocation: '',
    cvUrl: '',
    cvFile: null,
    isEmailVerified: false,
    verificationOtp: '',
    status: 'Pending',
    score: 0,
    totalQuestions: 50,
    percentage: 0,
    colorCategory: 'Pending',
    tabSwitchCount: 0,
    answers: {},
  },
});
