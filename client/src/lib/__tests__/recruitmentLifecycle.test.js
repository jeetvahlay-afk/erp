import { describe, expect, it } from 'vitest';
import {
  getCandidateRosterBadge,
  getPersonCode,
  getUserRosterBadge,
  isFinalStageCandidate,
  isPreJoiningEligible,
} from '../recruitmentLifecycle';

describe('recruitmentLifecycle helpers', () => {
  it('classifies User records into Trainee, Probation, and Employee badges', () => {
    expect(getUserRosterBadge({ employmentType: 'Intern', designation: 'Software Trainee' }).key).toBe('trainee');
    expect(getUserRosterBadge({ employmentType: 'Probation', probationStatus: 'In Probation' }).key).toBe('probation');
    expect(getUserRosterBadge({ employmentType: 'Full Time', designation: 'HR Manager' }).key).toBe('employee');
    expect(getUserRosterBadge({ designation: 'Software Engineer Trainee' }).key).toBe('trainee');
  });

  it('classifies RecruitmentManagement candidates accurately across stages', () => {
    expect(getCandidateRosterBadge({ stage: 'Training Candidates', status: 'In Training' }).key).toBe('trainee');
    expect(getCandidateRosterBadge({ status: 'Moved to Probation' }).key).toBe('probation');
    expect(getCandidateRosterBadge({ status: 'Selected' }).key).toBe('candidate');
    expect(getCandidateRosterBadge({ status: 'Joined', convertedEmployee: { employmentType: 'Full Time' } }).key).toBe('employee');
    expect(getCandidateRosterBadge({ status: 'Rejected' }).key).toBe('dropped');
  });

  it('filters Pre-Joining and Final Stage candidates consistently', () => {
    expect(isPreJoiningEligible({ status: 'New candidates info', preJoiningStatus: 'pending' })).toBe(false);
    expect(isPreJoiningEligible({ status: 'Rejected', preJoiningStatus: 'mail_sent' })).toBe(false);
    expect(isPreJoiningEligible({ status: 'Selected', preJoiningStatus: 'pending' })).toBe(true);
    expect(isPreJoiningEligible({ stage: 'Training Candidates', status: 'In Training' })).toBe(true);
    expect(isPreJoiningEligible({ status: '1st Round', preJoiningStatus: 'mail_sent' })).toBe(true);

    expect(isFinalStageCandidate({ status: 'New candidates info' })).toBe(false);
    expect(isFinalStageCandidate({ status: 'Selected' })).toBe(true);
    expect(isFinalStageCandidate({ stage: 'Training Candidates', status: 'Ongoing' })).toBe(true);
  });

  it('resolves display codes from employeeId, convertedEmployee, or candidateCode', () => {
    expect(getPersonCode({ employeeId: 'Vah0117' })).toBe('Vah0117');
    expect(getPersonCode({ convertedEmployee: { employeeId: 'Vah0118' }, candidateCode: 'VAH2026' })).toBe('Vah0118');
    expect(getPersonCode({ candidateCode: 'VAH202601' })).toBe('VAH202601');
  });
});
