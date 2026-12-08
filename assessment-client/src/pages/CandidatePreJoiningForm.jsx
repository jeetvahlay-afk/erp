import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DOCUMENT_FILE_ACCEPT } from '../constants/fileAccept';
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Heart,
  HelpCircle,
  Info,
  Lock,
  Mail,
  MapPin,
  Phone,
  Scale,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import apiClient from '../api/client';
import vahlayLogo from '../assets/vahlay-logo.jpg';
import { AssessmentWatermark } from './AssessmentPortalHeader';
import PhoneInputField from '../components/PhoneInputField';
import { parsePhoneNumber, validatePhoneNumber } from '../constants/countryCodes';

const getApiError = (err, fallback = 'An unexpected error occurred') => {
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;
};

// ============================================================================
// 12 OFFICIAL COMPANY POLICIES (Extracted from terms_and_conditions.txt)
// ============================================================================
const COMPANY_POLICIES = [
  {
    id: 1,
    category: 'Workplace Norms',
    title: '1. Team Policy — Dress Code, ID & Workplace Conduct',
    summary: 'Mandatory dress code, official identification card, perfume guidelines, personal hygiene, and professional conduct.',
    clauses: [
      { subtitle: 'Policy Communication', text: 'The administration has introduced new workplace policies that are mandatory and must be followed strictly by all employees.' },
      { subtitle: 'Dress Code Policy', text: 'From Monday to Thursday, all employees are required to wear formal attire only: formal clothing, closed shoes, belt, and full-length socks. Casual wear is not permitted Monday to Thursday. Friday is exempted as per existing company norms.' },
      { subtitle: 'Identification Card', text: 'Every employee must wear their official ID card displaying their designation during working hours to maintain a secure and professional workplace.' },
      { subtitle: 'Use of Perfume & Fragrances', text: 'Avoid using perfume or fragrances in excessive quantities. Strong fragrances may cause allergic reactions or headaches and disrupt the professional environment.' },
      { subtitle: 'Personal Hygiene & Cleanliness', text: 'Maintain personal hygiene and cleanliness at all times, taking appropriate steps toward personal sanitation during designated breaks.' },
      { subtitle: 'Workplace Conduct & Purpose', text: 'All employees are expected to work responsibly and behave professionally. Clear standards support a friendly, disciplined, and comfortable working environment.' }
    ]
  },
  {
    id: 2,
    category: 'Office Discipline',
    title: '2. Workplace Policy Update — Office Discipline & Safety',
    summary: 'Leave notification, mobile phone restrictions, pantry usage, alcohol-free workplace, and Fun Friday.',
    clauses: [
      { subtitle: 'Leave Communication', text: 'All planned leave must be informed and approved in advance via official company email at least 7 days prior, except in genuine medical emergencies.' },
      { subtitle: 'Mobile Phone Usage', text: 'Personal mobile phone usage during working hours is restricted. Mobile phones may be used only during breaks or with prior management approval.' },
      { subtitle: 'Food & Beverages', text: 'No food or drinks are allowed at workstations. Please utilize the pantry or designated break zones for meals and beverages.' },
      { subtitle: 'Alcohol & Drug-Free Workplace', text: 'Possession, consumption, or reporting to work under the influence of alcohol or prohibited substances is strictly prohibited and leads to immediate termination.' },
      { subtitle: 'Fun Friday Norms', text: 'Fun Fridays are observed on the 2nd and 4th Friday of every month, conducted only after task completion and operational target achievement.' },
      { subtitle: 'Policy Compliance & Penalties', text: 'Non-compliance with office safety and discipline standards attracts fair and uniform disciplinary action.' }
    ]
  },
  {
    id: 3,
    category: 'Quality & Compliance',
    title: '3. Quality Policy — Sales, Operations & Client Standards',
    summary: 'Foundation of service delivery: customer interactions, script compliance, audits, and performance metrics in US/Canada markets.',
    clauses: [
      { subtitle: 'Our Quality Commitment', text: 'Deliver high-quality sales and customer interactions that meet client and regulatory standards with accuracy, honesty, and transparency across all shifts.' },
      { subtitle: 'Call & Sales Quality', text: 'Follow approved scripts, compliance protocols, and client guidelines. False commitments, misleading information, or manipulation are strictly prohibited.' },
      { subtitle: 'Process & Compliance', text: 'Strictly follow company SOPs and legal compliance rules (TCPA, data protection, FTC). Quality audits and call monitoring are conducted regularly.' },
      { subtitle: 'Performance & Continuous Improvement', text: 'Quality is measured through call audits, conversion accuracy, and customer feedback. Training and coaching are provided to maintain benchmark standards.' },
      { subtitle: 'Quality Violations', text: 'Serious breaches such as compliance violations, data misuse, fraud, or misrepresentation result in strict disciplinary action including termination.' }
    ]
  },
  {
    id: 4,
    category: 'Leave & Attendance',
    title: '4. Leave Policy — Paid Leave (PL) & Approval Process',
    summary: 'Paid leave accrual rules, 90% attendance requirement, advance application, medical certificate, and short leave.',
    clauses: [
      { subtitle: 'Paid Leave (PL) Accrual', text: 'Paid leave accrues at 1 day per month and can be availed after completion of 6 months of continuous service. Maximum 1 PL per month is allowed and is not encashable annually.' },
      { subtitle: 'Minimum Attendance Requirement (90%)', text: 'Employees must maintain at least 90% attendance of total scheduled working days in a month to be eligible for PL accrual. Emergency leave, short leave, or half-days do not count toward the 90% attendance threshold.' },
      { subtitle: 'Planned Leave & Approval Process', text: 'Leave must be applied for and approved at least seven (7) days in advance via official email. Leave without prior approval is treated as unauthorized absence.' },
      { subtitle: 'Medical & Short Leave', text: 'Medical leave of more than 2 consecutive working days requires a valid medical certificate. One short leave (up to 1 hour) per month is permitted with prior approval.' },
      { subtitle: 'Unauthorized Absence', text: 'Taking more than 2 consecutive days of unapproved leave is treated as a serious breach of company policy, subject to termination.' }
    ]
  },
  {
    id: 5,
    category: 'Leave & Attendance',
    title: '5. Sandwich Leave Policy',
    summary: 'Deduction rules for leaves applied adjacent to scheduled weekly off days.',
    clauses: [
      { subtitle: 'Sandwich Leave Clause', text: 'The company will deduct leaves of an employee for week-offs if that employee applies for leave the day after and before the scheduled week-offs.' },
      { subtitle: 'Illustrative Example', text: 'If you have week-offs on Saturday and Sunday and you apply for leave on Friday and Monday, all four days (Friday, Saturday, Sunday, and Monday) will be counted and deducted as leave.' },
      { subtitle: 'Mandatory Effectiveness', text: 'This quality policy is mandatory and effective immediately across all departments. All leaves must be planned in accordance with business requirements.' }
    ]
  },
  {
    id: 6,
    category: 'Leave & Benefits',
    title: '6. Birthday Leave Policy',
    summary: 'One annual fully paid leave granted for birthday celebrations.',
    clauses: [
      { subtitle: 'Birthday Leave Entitlement', text: 'Every employee is entitled to one (1) Birthday Leave per calendar year, treated as a fully paid leave.' },
      { subtitle: '7-Day Advance Approval', text: 'Birthday leave must be applied for and approved at least seven (7) days in advance via official company email.' },
      { subtitle: 'Paid Irrespective of Utilization', text: 'This leave is considered paid irrespective of whether utilized or not. It is non-transferable, non-carry forward, and non-adjustable against other leave types.' }
    ]
  },
  {
    id: 7,
    category: 'Code of Conduct',
    title: '7. Workplace Conduct & Professional Behaviour Policy',
    summary: 'Professional decorum, personal relationships, boundaries, zero-tolerance for favouritism, and workplace productivity.',
    clauses: [
      { subtitle: 'Professional Environment & Conduct', text: 'All employees shall uphold the integrity, discipline, and professional standards of the organization. Behavior undermining decorum or respect is prohibited.' },
      { subtitle: 'Personal Relationships in Workplace', text: 'Employees must ensure personal relationships do not interfere with duties, performance expectations, team dynamics, or workplace fairness and objectivity.' },
      { subtitle: 'Boundaries & Workplace Appropriateness', text: 'Maintain appropriate boundaries at all times. Inappropriate familiarity or interactions causing distraction or discomfort are strictly prohibited.' },
      { subtitle: 'Zero Tolerance for Bias & Favouritism', text: 'Enforced zero tolerance toward favouritism, bias arising from personal relationships, and any form of conflict of interest in decision-making.' },
      { subtitle: 'Workplace Discipline & Productivity', text: 'Working hours must be utilized strictly for professional duties. Excessive personal conversations or informal disruptions constitute a breach of discipline.' },
      { subtitle: 'Organizational Impact & Sanctions', text: 'Conduct disrupting team coordination, morale, or reputation is subject to corrective action, including warnings or termination without prior notice.' }
    ]
  },
  {
    id: 8,
    category: 'Separation & Exit',
    title: '8. Termination of Employment Policy & Company Motto',
    summary: 'Company motto, termination with notice, misconduct termination, notice pay withholding, and return of property.',
    clauses: [
      { subtitle: 'Our Motto', text: '"To be a trusted and admired global organization, creating sustained value for our customers through uncompromising quality, disciplined execution, ethical practices, and continuous innovation, while empowering our people and contributing responsibly to growth."' },
      { subtitle: 'Termination by Either Party', text: 'Employment may be terminated by either party as per applicable notice period policy. Salary in lieu of notice applies as per company rules.' },
      { subtitle: 'Termination Due to Misconduct', text: 'Employment may be terminated for serious misconduct, policy breaches, data leaks, or non-performance. In such cases, notice pay and variable incentives may be withheld.' },
      { subtitle: 'Return of Company Property', text: 'All company property, documentation, equipment, data, and access credentials must be surrendered immediately upon separation.' },
      { subtitle: 'Final Settlement Clearance', text: 'Final settlement and formal experience documentation are issued only after complete clearance of exit formalities.' }
    ]
  },
  {
    id: 9,
    category: 'Legal Compliance',
    title: '9. Legal Guidelines & Applicable Laws',
    summary: 'Indian IT Act 2000, IPC / Bharatiya Nyaya Sanhita, US TCPA, FTC regulations, data privacy, and prohibited actions.',
    clauses: [
      { subtitle: 'Legal Compliance Standards', text: 'All employees must follow applicable Indian and international laws in all communications, calls, emails, messages, and client data handling.' },
      { subtitle: 'Applicable Laws — India', text: 'Information Technology Act, 2000: Protect customer and company data; do not misuse or leak confidential records. IPC / BNS: Professional language at all times; harassment, threats, or defamation are strictly prohibited.' },
      { subtitle: 'Applicable Laws — US Client Interactions', text: 'TCPA (Telephone Consumer Protection Act): No intrusive or misleading communication; follow consent protocols. FTC Guidelines: No false promises or deceptive sales practices.' },
      { subtitle: 'Prohibited Actions & Repercussions', text: 'Misleading customers, offensive content, threats, and unauthorized data sharing result in immediate termination, police reporting, and legal prosecution.' }
    ]
  },
  {
    id: 10,
    category: 'Attendance & Grievance',
    title: '10. Time, Attendance & Complaint Policy',
    summary: "Shift punctuality, 15-minute 'Exceed' rule, break discipline, individual representation, and confidential suggestion box.",
    clauses: [
      { subtitle: "Time & Attendance (15-Minute Exceed Rule)", text: "Report to work on time as per assigned shift. Reporting more than 15 minutes late is recorded as one 'Exceed'. 3 Exceeds in a month is treated as a half-day absence." },
      { subtitle: 'Break Time Discipline', text: 'Return from breaks on time as scheduled. Exceeding break duration by more than 5 minutes will be counted as one Exceed.' },
      { subtitle: 'Punctuality Review', text: 'Repeated late punch-ins or break exceeds lead to formal counselling or disciplinary review.' },
      { subtitle: 'Complaint & Grievance Support', text: 'Zero tolerance for harassment or unfair workplace practices. Employees may report concerns confidentially to HR or Management.' },
      { subtitle: 'Individual Representation Only', text: 'Employees must communicate and represent issues strictly on their own behalf. Unauthorized collective representation of others is prohibited.' },
      { subtitle: 'Confidential Suggestion Box', text: 'A confidential suggestion box is available on-premise for anonymous feedback and suggestions.' }
    ]
  },
  {
    id: 11,
    category: 'Zero Tolerance & Exit',
    title: '11. Zero Tolerance (ZT) & Absence, Leave, Exit Policy',
    summary: 'Zero tolerance on tobacco, alcohol, sexism, racism, harassment; plus binding probation & post-confirmation termination terms.',
    clauses: [
      { subtitle: 'Zero Tolerance Statement', text: 'Strict prohibition of tobacco in any form, alcohol, cigarettes, sexism, racism, discrimination, and workplace harassment.' },
      { subtitle: 'Absence of 3 Consecutive Days', text: 'Absence of 3 or more consecutive working days without communication/approval leads to automatic termination of employment without notice.' },
      { subtitle: 'Probationary Termination Terms', text: 'During probation (including any extension), employment may be terminated by either party with one (1) week prior written notice or salary in lieu.' },
      { subtitle: 'Post-Confirmation Termination Terms', text: 'Upon confirmation, appointment may be terminated by either party upon thirty (30) days prior written notice or salary in lieu.' },
      { subtitle: 'Discretionary Dues & Property Surrender', text: 'Immediate property surrender is mandatory. Company reserves discretionary rights on dues adjustments (up to 50%) in cases of misconduct.' }
    ]
  },
  {
    id: 12,
    category: 'Communication & Escalation',
    title: '12. Employee Communication & Escalation Policy',
    summary: 'Official communication channels, general employee concerns, serious matters CEO escalation, CC guidelines, and workplace commitments.',
    clauses: [
      { subtitle: 'General Employee Concerns Channel', text: 'For salary, policies, operational issues, and workplace matters: email concerns@vahlayconsulting.com with your TL in CC.' },
      { subtitle: 'CEO / Founder Escalation', text: 'For serious, urgent, or unresolved matters requiring direct attention from the Executive Board: escalation@vahlayconsulting.com.' },
      { subtitle: 'Mandatory CC Protocol', text: 'Where applicable, keep HR (hr@vahlayconsulting.com), Manager (manager@vahlayconsulting.com), and your respective Team Leader in CC.' },
      { subtitle: 'Our Workplace Commitment', text: 'Communicate openly and respectfully. Use official email/Teams to resolve concerns through dialogue rather than confrontation.' },
      { subtitle: 'Management Assurance', text: '"Every concern matters to us, and so do you. Your voice is important, and we are committed to addressing your concerns with care, fairness, and respect."' }
    ]
  }
];

const POLICY_TAB_TITLES = [
  '1. Team Policy',
  '2. Workplace Policy',
  '3. Quality Policy',
  '4. Leave Policy',
  '5. Sandwich Leave',
  '6. Birthday Leave',
  '7. Working Hours',
  '8. Termination Policy',
  '9. Legal Guidelines',
  '10. Time & Punctuality',
  '11. Zero Tolerance',
  '12. Escalation Policy'
];

// ============================================================================
// PART 1: 17 ONBOARDING TERMS & CONDITIONS (Extracted from terms_and_conditions.txt)
// ============================================================================
const ONBOARDING_TERMS = [
  {
    num: 1,
    title: 'Police Verification Policy (Declaration)',
    text: 'We trust that all employees joining our organization have no criminal records or ongoing legal cases registered under their name.'
  },
  {
    num: 2,
    title: 'Police Verification Requirement',
    text: 'In case of doubts or discrepancies, the company reserves the right to mandate police verification, either before or after joining.'
  },
  {
    num: 3,
    title: 'Action on Discrepancies',
    text: 'Any falsification of information or concealment of legal issues may result in immediate termination and further legal action if necessary.'
  },
  {
    num: 4,
    title: 'Legal Compliance Awareness',
    text: 'You will be briefed on the legal implications of misconduct. Attached is an important case on the consequences of violating company policies (including harassment, abusive language, and unprofessional conduct while handling clients).'
  },
  {
    num: 5,
    title: 'Key Legal Guidelines to Follow',
    text: 'Adhere to professional communication practices. Avoid restricted language, misguiding or harassment. Follow Indian and US laws, including the IT Act, IPC sections, and US Federal Telemarketing Guidelines.'
  },
  {
    num: 6,
    title: 'Consequences of Non-Compliance',
    text: 'Failure to adhere to these guidelines may result in immediate termination for non-compliance, legal actions including police involvement and defamation charges, and financial penalties and other repercussions as per company policy.'
  },
  {
    num: 7,
    title: 'Note for Tele Caller Payout Eligibility',
    text: 'You become eligible for payout during the probation period once you successfully complete your training, receive approval on your mock call from the trainer or management, and begin live calling.'
  },
  {
    num: 8,
    title: 'Salary Revision',
    text: 'Your salary will be reviewed after 1 year from your last increment, or at such other time as the Management may decide. Salary revisions are discretionary and based on effective performance. You may be asked to justify your salary by completing your monthly targets.'
  },
  {
    num: 9,
    title: 'Working Hours & Schedule',
    text: "Working hours will be from 07:00/08:00 PM to 05:00/06:00 AM and may change as per Management's decision. The company typically operates six days a week, but you will work five days a week, with Sunday as your weekly off."
  },
  {
    num: 10,
    title: 'Absence / Leave Rule (Automatic Termination)',
    text: 'If you are absent for a continuous period of 3 days without prior approval, or if you overstay on leave or training, it will lead to automatic termination of your employment without notice.'
  },
  {
    num: 11,
    title: 'Probation / Confirmation & Security Deposit',
    text: "You will be on probation for three months. Based on your performance, your services may be confirmed in writing. During probation, your services can be terminated with seven days' notice on either side. Please note that the security deposit will not be refunded if you leave the position before the appraisal date, and the salary for days worked will not be paid out if you are terminated by the company for a specific reason."
  },
  {
    num: 12,
    title: 'Confidentiality & Public Statements',
    text: "You are not allowed to publish any articles, statements, or make any communications related to the company's products or matters without prior written permission."
  },
  {
    num: 13,
    title: 'Intellectual Property',
    text: 'Any new methods or improvements developed by you during your employment will remain the sole property of the company.'
  },
  {
    num: 14,
    title: 'Responsibilities & Duties',
    text: "You are required to adhere to the company's rules and regulations and perform effectively."
  },
  {
    num: 15,
    title: 'Notice Period upon Confirmation',
    text: "Upon confirmation, your appointment may be terminated by either party with two months' notice or two months' salary in lieu of the notice period."
  },
  {
    num: 16,
    title: 'No Benefits if Leaving Without Notice',
    text: 'Employees leaving without serving the agreed notice period will not receive salary slips, experience letters, or any other formal documentation.'
  },
  {
    num: 17,
    title: 'Termination of Employment & Property Return',
    text: 'Upon termination, all company property must be returned immediately, and no copies of company data should be retained.'
  }
];

// Terms for Fresher candidates (Section 2)
const FRESHER_TERMS = [
  '1. The 8-day training period for freshers will be unpaid. No salary or stipend will be provided during the training duration.',
  '2. Candidates are required to attend the complete training program regularly and maintain proper discipline, punctuality, and professionalism throughout the training period.',
  '3. The training period will be used to assess the candidate’s communication skills, learning capability, work attitude, and overall performance.',
  '4. If the candidate successfully clears the 8-day training program, the company will provide an official confirmation email regarding successful completion of training and selection status.',
  '5. Once the trainer or management assigns the candidate to live customer handling or live work operations, the salary/payment process will officially begin from that date onward.',
  '6. Day Shift: Total shift duration is 9 hours 30 minutes, from 9:30 AM to 7:00 PM, including a 1-hour break. Total working hours are 8 hours 30 minutes (8.5 hours).',
  '7. Night Shift: Total shift duration is 9 hours 30 minutes, from 7:30 PM to 5:00 AM, including a 1-hour break. Total working hours are 8 hours 30 minutes (8.5 hours).',
  '8. Candidates are not allowed to use mobile phones during working hours on the office premises.',
];

// Terms for Experienced candidates (Section 2)
const EXPERIENCED_TERMS = [
  '1. The company will provide an 8-day training and evaluation program from our side.',
  '2. Candidates who are currently working may attend the 8-day training without resigning from their current organization.',
  '3. Upon successful completion and clearance of the 8-day training program, the company will issue an official confirmation email on the 9th day regarding training completion and selection status.',
  '4. After receiving the confirmation email from the company, the candidate may proceed with resignation from their current organization and officially join our company.',
  '5. Salary and employment benefits will begin only from the official joining date after the candidate leaves the previous organization and joins our company.',
  '6. Day Shift: Total shift duration is 9 hours 30 minutes, from 9:30 AM to 7:00 PM, including a 1-hour break. Total working hours are 8 hours 30 minutes (8.5 hours).',
  '7. Night Shift: Total shift duration is 9 hours 30 minutes, from 7:30 PM to 5:00 AM, including a 1-hour break. Total working hours are 8 hours 30 minutes (8.5 hours).',
  '8. Candidates are not allowed to use mobile phones during working hours on the office premises.',
];

export default function CandidatePreJoiningForm() {
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const candidateId = params.id || params.candidateId || searchParams.get('candidateId') || searchParams.get('id');
  const storageKey = `preJoiningToken:${candidateId || 'public'}`;

  const [authToken, setAuthToken] = useState(() => sessionStorage.getItem(storageKey) || '');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeStep, setActiveStep] = useState(1);
  const [candidate, setCandidate] = useState(null);
  const [loading, setLoading] = useState(Boolean(candidateId && sessionStorage.getItem(storageKey)));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [selectedPolicyIndex, setSelectedPolicyIndex] = useState(0);
  const [acceptedPoliciesMap, setAcceptedPoliciesMap] = useState({});
  const policyTabsRef = useRef(null);

  // Uploading state tracking
  const [uploadingField, setUploadingField] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    // Step 1: Personal Info
    firstName: '',
    lastName: '',
    email: '',
    countryCode: '+91',
    phoneNumber: '',
    candidateDOB: '',
    panNumber: '',
    currentAddress: '',
    sameAsCurrent: false,
    permanentAddress: '',
    citizenship: 'India',
    religion: '',
    bloodGroup: 'O+',
    hasMedicalCondition: '',
    medicalConditionDetails: '',
    requiresEmergencyTreatment: '',
    emergencyTreatmentDetails: '',
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyCountryCode: '+91',
    emergencyContactPhone: '',

    // Step 2: Job Details
    positionApplyingFor: '',
    preferredJoiningDate: '',
    branch: 'Ahmedabad',
    isFirstJob: '',
    preferredShift: '',
    workUnderPressure: '',
    experienceInUsCanada: '',
    whyInterested: '',
    fresherTermsChecked: {},
    experiencedTermsChecked: {},

    // Step 3: Documents & Approvals
    noPreviousDoc: false,
    previousCompanyDoc: null,
    typeOfExit: '',
    lastWorkingDate: '',
    reasonForExit: '',
    aadhaarFrontDoc: null,
    aadhaarBackDoc: null,
    panDoc: null,
    resumeDoc: null,
    termsAccepted: false,
    policiesAccepted: false,
    acceptedPoliciesCount: 0,
  });

  const [validationErrors, setValidationErrors] = useState({});

  const populateCandidateState = (data) => {
    setCandidate(data);
    const pre = data.preJoiningData || {};
    const parsedPersonalPhone = parsePhoneNumber(pre.phoneNumber || data.phoneNumber || '');
    const parsedEmergencyPhone = parsePhoneNumber(pre.emergencyContactPhone || '');

    if (data.preJoiningStatus === 'completed' && data.preJoiningData) {
      setIsSuccess(true);
      setFormData((prev) => ({
        ...prev,
        ...data.preJoiningData,
        email: data.email || prev.email,
        countryCode: parsedPersonalPhone.countryCode,
        phoneNumber: parsedPersonalPhone.phoneNumber,
        emergencyCountryCode: parsedEmergencyPhone.countryCode,
        emergencyContactPhone: parsedEmergencyPhone.phoneNumber,
      }));
    } else {
      const rawName = String(data.candidateName || '').trim();
      const parts = rawName.split(' ');
      const fName = parts[0] || '';
      const lName = parts.slice(1).join(' ') || '';

      setFormData((prev) => ({
        ...prev,
        ...pre,
        firstName: pre.firstName || fName,
        lastName: pre.lastName || lName,
        email: data.email || '',
        countryCode: parsedPersonalPhone.countryCode,
        phoneNumber: parsedPersonalPhone.phoneNumber,
        emergencyCountryCode: parsedEmergencyPhone.countryCode,
        emergencyContactPhone: parsedEmergencyPhone.phoneNumber,
        candidateDOB: pre.candidateDOB || (data.candidateDOB ? new Date(data.candidateDOB).toISOString().slice(0, 10) : ''),
        currentAddress: pre.currentAddress || data.address || '',
        permanentAddress: pre.permanentAddress || data.address || '',
        positionApplyingFor: pre.positionApplyingFor || data.candidatePost || data.positionAppliedFor || 'Data Analyst',
        branch: pre.branch || data.branch || 'Ahmedabad',
      }));
    }
  };

  useEffect(() => {
    if (candidateId && authToken) {
      fetchCandidateData(candidateId, authToken);
    } else {
      setLoading(false);
    }
  }, [candidateId, authToken]);

  const unwrapPayload = (payload) =>
    payload && typeof payload === 'object' && payload.success !== undefined && payload.data !== undefined
      ? payload.data
      : payload;

  const fetchCandidateData = async (cId, token = authToken) => {
    try {
      setLoading(true);
      setError('');
      const res = await apiClient.get(`/api/agreements/pre-joining/public/${cId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      populateCandidateState(unwrapPayload(res.data));
    } catch (err) {
      if (err?.response?.status === 401) {
        sessionStorage.removeItem(storageKey);
        setAuthToken('');
        setCandidate(null);
        setLoginError(getApiError(err, 'Please sign in with your assessment credentials.'));
        return;
      }
      setError(getApiError(err, 'Failed to load onboarding application. Link may have expired.'));
    } finally {
      setLoading(false);
    }
  };

  const handlePreJoiningLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    if (!loginIdentifier.trim() || !loginPassword.trim()) {
      setLoginError('Please enter both your Assessment ID / Email and Password.');
      return;
    }
    try {
      setLoggingIn(true);
      const res = await apiClient.post('/api/agreements/pre-joining/public/login', {
        identifier: loginIdentifier.trim(),
        password: loginPassword.trim(),
        ...(candidateId ? { candidateId } : {}),
      });
      const payload = unwrapPayload(res.data) || {};
      const { token, candidate: candData } = payload;
      if (!token || !candData) {
        setLoginError('Unable to verify assessment credentials.');
        return;
      }
      sessionStorage.setItem(storageKey, token);
      setAuthToken(token);
      populateCandidateState(candData);
    } catch (err) {
      setLoginError(getApiError(err, 'Invalid Assessment ID/Email or Password.'));
    } finally {
      setLoggingIn(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox') {
      if (name === 'sameAsCurrent') {
        setFormData((prev) => ({
          ...prev,
          sameAsCurrent: checked,
          permanentAddress: checked ? prev.currentAddress : prev.permanentAddress,
        }));
      } else if (name === 'noPreviousDoc') {
        setFormData((prev) => ({
          ...prev,
          noPreviousDoc: checked,
          ...(checked
            ? { previousCompanyDoc: null, typeOfExit: '', lastWorkingDate: '', reasonForExit: '' }
            : {}),
        }));
      } else {
        setFormData((prev) => ({ ...prev, [name]: checked }));
      }
    } else {
      setFormData((prev) => {
        const next = { ...prev, [name]: value };
        if (name === 'currentAddress' && prev.sameAsCurrent) {
          next.permanentAddress = value;
        }
        if (name === 'hasMedicalCondition' && value === 'No') {
          next.medicalConditionDetails = '';
        }
        if (name === 'requiresEmergencyTreatment' && value === 'No') {
          next.emergencyTreatmentDetails = '';
        }
        if (name === 'isFirstJob') {
          if (value === 'Yes') {
            next.noPreviousDoc = true;
            next.previousCompanyDoc = null;
            next.typeOfExit = '';
            next.lastWorkingDate = '';
            next.reasonForExit = '';
          } else if (value === 'No') {
            next.noPreviousDoc = false;
          }
        }
        return next;
      });
    }

    setValidationErrors((prev) => {
      const clean = { ...prev };
      delete clean[name];
      if (name === 'sameAsCurrent' && checked) delete clean.permanentAddress;
      if (name === 'noPreviousDoc' && checked) {
        delete clean.previousCompanyDoc;
        delete clean.typeOfExit;
        delete clean.lastWorkingDate;
        delete clean.reasonForExit;
      }
      if (name === 'isFirstJob') {
        delete clean.jobTerms;
        if (value === 'Yes') {
          delete clean.previousCompanyDoc;
          delete clean.typeOfExit;
          delete clean.lastWorkingDate;
          delete clean.reasonForExit;
        }
      }
      return clean;
    });
  };

  const handleFileUpload = async (fieldName, file) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      alert('File exceeds 25MB maximum allowed size.');
      return;
    }

    try {
      setUploadingField(fieldName);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fieldName', fieldName);

      const res = await apiClient.post('/api/agreements/pre-joining/public/upload', fd, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${authToken}`,
        },
      });

      const uploadData = unwrapPayload(res.data) || {};
      setFormData((prev) => ({
        ...prev,
        [fieldName]: {
          fileUrl: uploadData.fileUrl || uploadData.url,
          fileName: uploadData.fileName || file.name,
          size: uploadData.size,
          mimeType: uploadData.mimeType || file.type || 'application/pdf',
          fileSize: uploadData.bytes || file.size,
        },
      }));

      if (validationErrors[fieldName]) {
        setValidationErrors((prev) => {
          const clean = { ...prev };
          delete clean[fieldName];
          return clean;
        });
      }
    } catch (err) {
      alert(getApiError(err, 'Failed to upload document. Please ensure valid file format.'));
    } finally {
      setUploadingField(null);
    }
  };

  const validateStep = (stepNumber) => {
    const errs = {};
    const todayStr = new Date().toISOString().slice(0, 10);

    if (stepNumber === 1) {
      if (formData.firstName.trim().length < 2) errs.firstName = 'First Name must be at least 2 characters.';
      if (formData.lastName.trim().length < 2) errs.lastName = 'Last Name must be at least 2 characters.';
      const emailVal = formData.email.trim();
      if (!candidateId && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        errs.email = 'Please enter a valid Email Address.';
      }
      const phoneError = validatePhoneNumber(formData.countryCode, formData.phoneNumber);
      if (phoneError) {
        errs.phoneNumber = phoneError;
      }
      const phoneDigits = String(formData.phoneNumber || '').replace(/\D/g, '');
      const cleanPan = String(formData.panNumber || '').trim().toUpperCase();
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
        errs.panNumber = 'Please enter a valid 10-character PAN number (e.g. ABCDE1234F).';
      }
      if (!formData.candidateDOB) {
        errs.candidateDOB = 'Date of Birth is required.';
      } else {
        const dobDate = new Date(formData.candidateDOB);
        const minAgeDate = new Date();
        minAgeDate.setFullYear(minAgeDate.getFullYear() - 18);
        if (Number.isNaN(dobDate.getTime()) || dobDate > minAgeDate) {
          errs.candidateDOB = 'Candidate must be at least 18 years old.';
        }
      }
      if (!formData.currentAddress.trim()) errs.currentAddress = 'Current Address is required.';
      if (!formData.permanentAddress.trim()) errs.permanentAddress = 'Permanent Address is required.';
      if (!formData.citizenship) errs.citizenship = 'Country of Citizenship is required.';
      if (!formData.religion.trim()) errs.religion = 'Religion is required.';
      if (!formData.bloodGroup) errs.bloodGroup = 'Blood Group is required.';
      if (!['Yes', 'No'].includes(formData.hasMedicalCondition)) {
        errs.hasMedicalCondition = 'Please select Yes or No for medical conditions.';
      } else if (formData.hasMedicalCondition === 'Yes' && !String(formData.medicalConditionDetails || '').trim()) {
        errs.medicalConditionDetails = 'Please mention the medical condition or disease.';
      }
      if (!['Yes', 'No'].includes(formData.requiresEmergencyTreatment)) {
        errs.requiresEmergencyTreatment = 'Please select Yes or No for emergency medical treatment.';
      } else if (
        formData.requiresEmergencyTreatment === 'Yes' &&
        !String(formData.emergencyTreatmentDetails || '').trim()
      ) {
        errs.emergencyTreatmentDetails = 'Please provide details of regular medication, precautions, or emergency care required.';
      }
      if (!formData.emergencyContactName.trim()) errs.emergencyContactName = 'Emergency contact name is required.';
      if (!formData.emergencyContactRelation) errs.emergencyContactRelation = 'Please select a relation.';
      const emPhoneError = validatePhoneNumber(
        formData.emergencyCountryCode,
        formData.emergencyContactPhone
      );
      const emDigits = String(formData.emergencyContactPhone || '').replace(/\D/g, '');
      if (emPhoneError) {
        errs.emergencyContactPhone = emPhoneError;
      } else if (
        phoneDigits &&
        `${formData.countryCode}${phoneDigits}` === `${formData.emergencyCountryCode}${emDigits}`
      ) {
        errs.emergencyContactPhone = 'Emergency contact number cannot be the same as your personal phone.';
      }
    }

    if (stepNumber === 2) {
      if (!formData.positionApplyingFor) errs.positionApplyingFor = 'Please select the position you are applying for.';
      if (!formData.preferredJoiningDate) {
        errs.preferredJoiningDate = 'Preferred Joining Date is required.';
      } else if (formData.preferredJoiningDate < todayStr) {
        errs.preferredJoiningDate = 'Preferred Joining Date cannot be in the past.';
      }
      if (!formData.branch) errs.branch = 'Office location is required.';
      if (!['Yes', 'No'].includes(formData.isFirstJob)) {
        errs.isFirstJob = 'Please select whether this is your first job.';
      }
      if (!formData.preferredShift) errs.preferredShift = 'Please select your preferred shift.';
      if (!['Yes', 'No'].includes(formData.workUnderPressure)) {
        errs.workUnderPressure = 'Please select Yes or No.';
      }
      if (!['Yes', 'No'].includes(formData.experienceInUsCanada)) {
        errs.experienceInUsCanada = 'Please select Yes or No.';
      }

      if (formData.isFirstJob === 'Yes' || formData.isFirstJob === 'No') {
        const isFresher = formData.isFirstJob === 'Yes';
        const targetMap = isFresher ? formData.fresherTermsChecked : formData.experiencedTermsChecked;
        const allChecked = [1, 2, 3, 4, 5, 6, 7, 8].every((n) => Boolean(targetMap?.[n]));
        if (!allChecked) {
          errs.jobTerms = `Please read and check all 8 terms & conditions for ${isFresher ? 'fresher' : 'experienced'} candidates to continue.`;
        }
      }

      if (formData.whyInterested.trim().length < 20) {
        errs.whyInterested = 'Please write at least 20 characters explaining why you are interested in this position.';
      }
    }

    if (stepNumber === 3) {
      const requiresPrevExp = formData.isFirstJob !== 'Yes';
      if (requiresPrevExp && !formData.noPreviousDoc) {
        if (!formData.previousCompanyDoc) {
          errs.previousCompanyDoc = 'Please upload previous company document or check "No Document Available".';
        }
        if (!formData.typeOfExit) errs.typeOfExit = 'Please select your type of exit.';
        if (!formData.lastWorkingDate) {
          errs.lastWorkingDate = 'Last Working Date is required.';
        } else if (formData.lastWorkingDate > todayStr) {
          errs.lastWorkingDate = 'Last Working Date cannot be in the future.';
        }
        if (!formData.reasonForExit.trim()) errs.reasonForExit = 'Please state your reason for exit.';
      }
      if (!formData.resumeDoc) errs.resumeDoc = 'Updated Resume / CV document is required.';
      if (!formData.aadhaarFrontDoc) errs.aadhaarFrontDoc = 'Aadhaar front document is required.';
      if (!formData.aadhaarBackDoc) errs.aadhaarBackDoc = 'Aadhaar back document is required.';
      if (!formData.panDoc) errs.panDoc = 'PAN card document is required.';
      if (!formData.termsAccepted) errs.termsAccepted = 'You must accept the 17 Onboarding Terms and Conditions to proceed.';
      if (!formData.policiesAccepted || (formData.acceptedPoliciesCount || 0) < 12) {
        errs.policiesAccepted = 'You must review and accept all 12 company policies to proceed.';
      }
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = () => {
    if (validateStep(activeStep)) {
      setActiveStep((prev) => Math.min(3, prev + 1));
      window.scrollTo({ top: 80, behavior: 'smooth' });
    }
  };

  const handlePrevStep = () => {
    setActiveStep((prev) => Math.max(1, prev - 1));
    window.scrollTo({ top: 80, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(3)) return;

    try {
      setSubmitting(true);
      const endpoint = candidateId
        ? `/api/agreements/pre-joining/public/${candidateId}`
        : '/api/agreements/pre-joining/public';
      const res = await apiClient.post(
        endpoint,
        {
          ...formData,
          phoneNumber: `${formData.countryCode || '+91'} ${String(formData.phoneNumber || '').replace(/\D/g, '')}`.trim(),
          emergencyContactPhone: `${formData.emergencyCountryCode || '+91'} ${String(formData.emergencyContactPhone || '').replace(/\D/g, '')}`.trim(),
          panNumber: String(formData.panNumber || '').trim().toUpperCase(),
          candidateName: `${formData.firstName} ${formData.lastName}`.trim(),
        },
        {
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const saved = unwrapPayload(res.data)?.candidate || {};
      navigate('/pre-joining/thank-you', {
        replace: true,
        state: {
          summary: {
            candidateId: saved._id || candidateId,
            candidateName: saved.candidateName || `${formData.firstName} ${formData.lastName}`.trim(),
            email: saved.email || formData.email,
            branch: saved.branch || formData.branch,
            positionApplyingFor: saved.positionApplyingFor || formData.positionApplyingFor,
            acceptedPoliciesCount: saved.acceptedPoliciesCount ?? formData.acceptedPoliciesCount,
            preJoiningCompletedAt: saved.preJoiningCompletedAt || new Date().toISOString(),
          },
        },
      });
    } catch (err) {
      setError(getApiError(err, 'Failed to submit onboarding application. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePolicyAccept = (polId) => {
    setAcceptedPoliciesMap((prev) => {
      const isCurrentlyAccepted = Boolean(prev[polId]);
      const next = { ...prev, [polId]: !isCurrentlyAccepted };
      const count = COMPANY_POLICIES.filter((p) => next[p.id]).length;
      const allDone = count === COMPANY_POLICIES.length;
      const acceptedIds = COMPANY_POLICIES.filter((p) => next[p.id]).map((p) => p.id);
      setFormData((f) => ({
        ...f,
        policiesAccepted: allDone,
        acceptedPoliciesCount: count,
        acceptedPolicyIds: acceptedIds,
      }));
      return next;
    });
  };

  const handleAcceptAllPolicies = () => {
    const all = {};
    const allIds = [];
    COMPANY_POLICIES.forEach((p) => {
      all[p.id] = true;
      allIds.push(p.id);
    });
    setAcceptedPoliciesMap(all);
    setFormData((prev) => ({
      ...prev,
      policiesAccepted: true,
      acceptedPoliciesCount: COMPANY_POLICIES.length,
      acceptedPolicyIds: allIds,
    }));
  };

  const scrollTabs = (direction) => {
    if (policyTabsRef.current) {
      policyTabsRef.current.scrollBy({
        left: direction === 'left' ? -200 : 200,
        behavior: 'smooth',
      });
    }
  };

  useEffect(() => {
    if (showPolicyModal && policyTabsRef.current) {
      const activeBtn = policyTabsRef.current.children[selectedPolicyIndex];
      if (activeBtn && activeBtn.scrollIntoView) {
        activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }
  }, [selectedPolicyIndex, showPolicyModal]);

  if (loading) {

  return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Loading Candidate Onboarding Application...</p>
        </div>
      </div>
    );
  }

  if (error && !candidate) {

  return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-[var(--erp-radius,10px)] p-6 text-center shadow-lg space-y-4">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto border border-red-200">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-base font-bold text-slate-900">Unable to Load Form</h2>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
          <p className="text-[11px] text-slate-400">
            Please contact Human Resources if you believe this is an error or need a new link.
          </p>
        </div>
      </div>
    );
  }

  if (!authToken || !candidate) {
    return (
      <div className="min-h-screen bg-[#f6f7fb] relative overflow-hidden flex items-center justify-center p-4 font-sans text-[#17233c]">
        <AssessmentWatermark />
        <div className="relative z-10 max-w-md w-full bg-white border border-[#e4e7ec] rounded-[10px] shadow-sm p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#e4e7ec]">
            <img
              src={vahlayLogo || '/vahlay-logo.jpg'}
              alt="Vahlay Consulting"
              className="w-11 h-11 object-contain rounded-[10px] ring-1 ring-[#e4e7ec] bg-white shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-[#101828]">Vahlay Consulting</h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-[6px] bg-[#eef2ff] text-[#5b5bd6] border border-[#c7d2fe]">
                  PRE-JOINING
                </span>
              </div>
              <p className="text-xs text-[#667085]">Sign in with your assessment credentials</p>
            </div>
          </div>

          {loginError && (
            <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handlePreJoiningLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Email  <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="Enter your email"
                required
                className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#d0d5dd] bg-white text-xs text-[#101828] focus:outline-none focus:border-[#5b5bd6] focus:ring-2 focus:ring-[#5b5bd6]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full px-3.5 py-2.5 pr-10 rounded-[10px] border border-[#d0d5dd] bg-white text-xs text-[#101828] focus:outline-none focus:border-[#5b5bd6] focus:ring-2 focus:ring-[#5b5bd6]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#101828] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 px-4 rounded-[10px] bg-[#5b5bd6] hover:bg-[#4c4cc4] text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
            >
              <Lock size={14} />
              <span>{loggingIn ? 'Signing In…' : 'Sign In'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f7fb] relative overflow-hidden text-[#17233c] font-sans selection:bg-[#5b5bd6] selection:text-white pb-20">
      <AssessmentWatermark />
      <main className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-16 space-y-5">
        {/* Header Card */}
        <div className="bg-white rounded-[10px] shadow-xs border border-[#e4e7ec] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={vahlayLogo || '/vahlay-logo.jpg'}
              alt="Vahlay Consulting"
              className="w-11 h-11 sm:w-12 sm:h-12 object-contain rounded-[10px] shadow-xs ring-1 ring-[#e4e7ec] bg-white shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-[#101828] tracking-tight">
                  Vahlay Consulting
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-[6px] bg-blue-50 text-blue-700 border border-blue-200">
                  PRE-JOINING
                </span>
              </div>
              <p className="text-xs text-[#667085]">
                Pre-Joining Form
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-[#f6f7fb] border border-[#e4e7ec] text-xs font-medium text-[#667085]">
            <Mail size={13} className="text-blue-600" />
            <span>Applicant: <strong className="text-[#101828]">{formData.email || candidate?.email || 'Applicant'}</strong></span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" title="Email Verified" />
          </div>
        </div>

        {/* 3-Step Progress Stepper */}
        <div className="bg-white border border-[#e4e7ec] rounded-[10px] p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between max-w-lg mx-auto relative">
            {/* Step 1 */}
            <div className="flex flex-col items-center gap-1.5 relative z-10">
              <button
                type="button"
                onClick={() => activeStep > 1 && setActiveStep(1)}
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition cursor-pointer ${
                  activeStep > 1
                    ? 'bg-blue-600 text-white shadow-xs'
                    : activeStep === 1
                    ? 'bg-blue-600 text-white shadow-sm ring-4 ring-blue-100'
                    : 'bg-slate-100 text-slate-400 border border-slate-200'
                }`}
              >
                {activeStep > 1 ? <Check size={16} /> : <User size={16} />}
              </button>
              <span className={`text-[11px] font-bold ${activeStep === 1 ? 'text-blue-600' : 'text-slate-500'}`}>
                Personal Info
              </span>
            </div>

            <div className="flex-1 h-0.5 mx-2 bg-slate-200 relative -top-3">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: activeStep >= 2 ? '100%' : '0%' }}
              />
            </div>

            {/* Step 2 */}
            <div className="flex flex-col items-center gap-1.5 relative z-10">
              <button
                type="button"
                onClick={() => activeStep > 2 && setActiveStep(2)}
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition cursor-pointer ${
                  activeStep > 2
                    ? 'bg-blue-600 text-white shadow-xs'
                    : activeStep === 2
                    ? 'bg-blue-600 text-white shadow-sm ring-4 ring-blue-100'
                    : 'bg-slate-100 text-slate-400 border border-slate-200'
                }`}
              >
                {activeStep > 2 ? <Check size={16} /> : <Briefcase size={16} />}
              </button>
              <span className={`text-[11px] font-bold ${activeStep === 2 ? 'text-blue-600' : 'text-slate-500'}`}>
                Job Details
              </span>
            </div>

            <div className="flex-1 h-0.5 mx-2 bg-slate-200 relative -top-3">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: activeStep >= 3 ? '100%' : '0%' }}
              />
            </div>

            {/* Step 3 */}
            <div className="flex flex-col items-center gap-1.5 relative z-10">
              <button
                type="button"
                className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition ${
                  isSuccess
                    ? 'bg-emerald-600 text-white'
                    : activeStep === 3
                    ? 'bg-blue-600 text-white shadow-sm ring-4 ring-blue-100'
                    : 'bg-slate-100 text-slate-400 border border-slate-200'
                }`}
              >
                {isSuccess ? <Check size={16} /> : <FileText size={16} />}
              </button>
              <span className={`text-[11px] font-bold ${activeStep === 3 ? 'text-blue-600' : 'text-slate-500'}`}>
                Documents
              </span>
            </div>
          </div>
        </div>

        {/* Confirmation Screen */}
        {isSuccess ? (
          <div className="bg-white border border-emerald-200 rounded-[var(--erp-radius,10px)] p-8 sm:p-10 text-center shadow-lg space-y-6">
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border-2 border-emerald-500 shadow-sm">
              <CheckCircle2 size={36} />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">Application Submitted!</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Thank you, <strong className="text-slate-900">{formData.firstName} {formData.lastName}</strong>.
                Your pre-joining form and documents have been submitted to HR.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-4 max-w-sm mx-auto text-left text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Selected Branch:</span>
                <span className="font-bold text-slate-800">{formData.branch} Office</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Position Applied:</span>
                <span className="font-bold text-slate-800">{formData.positionApplyingFor}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Documents Status:</span>
                <span className="font-bold text-emerald-600">Uploaded for HR Review</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Terms &amp; Policies:</span>
                <span className="font-bold text-emerald-600">Accepted (17 Terms + 12 Policies)</span>
              </div>
            </div>

            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Pre-Joining Completed! Your application has been submitted and your profile has automatically moved to Agreement Studio &amp; Editor. HR will now generate and issue your official digital agreements.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-[var(--erp-radius,10px)] text-red-700 text-xs flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: PERSONAL INFO */}
            {activeStep === 1 && (
              <div className="bg-white border border-slate-200 rounded-[var(--erp-radius,10px)] p-6 sm:p-8 shadow-sm space-y-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <User className="text-blue-600" size={18} />
                    Personal Information
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Enter your legal personal and contact information as indicated on government IDs.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      name="firstName"
                      value={formData.firstName}
                      onChange={handleChange}
                      placeholder="e.g. John"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    />
                    {validationErrors.firstName && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.firstName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Last Name *
                    </label>
                    <input
                      type="text"
                      name="lastName"
                      value={formData.lastName}
                      onChange={handleChange}
                      placeholder="e.g. Doe"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    />
                    {validationErrors.lastName && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.lastName}</p>
                    )}
                  </div>

                  <PhoneInputField
                    label="Phone Number"
                    required
                    countryCode={formData.countryCode}
                    phoneNumber={formData.phoneNumber}
                    onCountryCodeChange={(code) =>
                      setFormData((prev) => ({ ...prev, countryCode: code }))
                    }
                    onPhoneNumberChange={(digits) =>
                      setFormData((prev) => ({ ...prev, phoneNumber: digits }))
                    }
                    error={validationErrors.phoneNumber}
                  />

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Date of Birth *
                    </label>
                    <input
                      type="date"
                      name="candidateDOB"
                      value={formData.candidateDOB}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                    />
                    {validationErrors.candidateDOB && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.candidateDOB}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      readOnly={Boolean(candidateId && candidate?.email)}
                      placeholder="e.g. john.doe@example.com"
                      className={`w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition ${
                        candidateId && candidate?.email
                          ? 'bg-slate-100 cursor-not-allowed text-slate-600'
                          : 'bg-white'
                      }`}
                    />
                    {validationErrors.email && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      PAN Card Number *
                    </label>
                    <input
                      type="text"
                      name="panNumber"
                      value={formData.panNumber}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          panNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
                        }))
                      }
                      maxLength={10}
                      placeholder="e.g. ABCDE1234F"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 uppercase font-mono tracking-wider focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    />
                    {validationErrors.panNumber && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.panNumber}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Current Address *
                    </label>
                    <textarea
                      rows={2}
                      name="currentAddress"
                      value={formData.currentAddress}
                      onChange={handleChange}
                      placeholder="Street address, apartment, city, state, postal code"
                      className="w-full bg-white border border-slate-300 rounded-lg p-3 text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    />
                    {validationErrors.currentAddress && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.currentAddress}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="sameAsCurrent"
                      name="sameAsCurrent"
                      checked={formData.sameAsCurrent}
                      onChange={handleChange}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <label htmlFor="sameAsCurrent" className="text-xs text-slate-600 font-medium cursor-pointer">
                      Permanent address is the same as current address
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Permanent Address *
                    </label>
                    <textarea
                      rows={2}
                      name="permanentAddress"
                      value={formData.permanentAddress}
                      onChange={handleChange}
                      disabled={formData.sameAsCurrent}
                      placeholder="Permanent residential address"
                      className={`w-full bg-white border border-slate-300 rounded-lg p-3 text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition ${
                        formData.sameAsCurrent ? 'bg-slate-100 opacity-70 cursor-not-allowed' : ''
                      }`}
                    />
                    {validationErrors.permanentAddress && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.permanentAddress}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Country of Citizenship *
                    </label>
                    <select
                      name="citizenship"
                      value={formData.citizenship}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="India">India</option>
                      <option value="United States">United States</option>
                      <option value="Canada">Canada</option>
                      <option value="United Kingdom">United Kingdom</option>
                      <option value="Australia">Australia</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Religion *
                    </label>
                    <input
                      type="text"
                      name="religion"
                      value={formData.religion}
                      onChange={handleChange}
                      placeholder="e.g. Hindu, Christian, etc"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                    />
                    {validationErrors.religion && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.religion}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Blood Group *
                    </label>
                    <select
                      name="bloodGroup"
                      value={formData.bloodGroup}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Subcard: Medical & Health Information */}
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-4">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Heart size={15} className="text-blue-600" />
                      Medical &amp; Health Information
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Please provide your health declarations for workplace readiness, safety, and emergency assistance.
                    </p>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <p className="text-slate-700 font-medium mb-1.5">
                        Do you have any medical conditions or diseases (such as BP, diabetes, etc.)? *
                      </p>
                      <div className="flex items-center gap-3">
                        {['Yes', 'No'].map((opt) => (
                          <label
                            key={opt}
                            className={`flex-1 border rounded-lg py-2 px-4 text-center cursor-pointer font-semibold transition ${
                              formData.hasMedicalCondition === opt
                                ? 'bg-white border-blue-500 text-blue-600 ring-1 ring-blue-500 shadow-2xs'
                                : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                            }`}
                          >
                            <input
                              type="radio"
                              name="hasMedicalCondition"
                              value={opt}
                              checked={formData.hasMedicalCondition === opt}
                              onChange={handleChange}
                              className="sr-only"
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                      {validationErrors.hasMedicalCondition && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.hasMedicalCondition}</p>
                      )}
                      {formData.hasMedicalCondition === 'Yes' && (
                        <div className="mt-2.5">
                          <label className="block text-slate-700 font-medium mb-1">
                            If yes, please mention the condition <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            name="medicalConditionDetails"
                            value={formData.medicalConditionDetails}
                            onChange={handleChange}
                            placeholder="e.g. Blood Pressure, Diabetes, Asthma, etc."
                            maxLength={1000}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                          />
                          {validationErrors.medicalConditionDetails && (
                            <p className="text-[11px] text-red-600 mt-1">{validationErrors.medicalConditionDetails}</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="text-slate-700 font-medium mb-1.5">
                        Do you require any emergency medical treatment or special care? *
                      </p>
                      <div className="flex items-center gap-3">
                        {['Yes', 'No'].map((opt) => (
                          <label
                            key={opt}
                            className={`flex-1 border rounded-lg py-2 px-4 text-center cursor-pointer font-semibold transition ${
                              formData.requiresEmergencyTreatment === opt
                                ? 'bg-white border-blue-500 text-blue-600 ring-1 ring-blue-500 shadow-2xs'
                                : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                            }`}
                          >
                            <input
                              type="radio"
                              name="requiresEmergencyTreatment"
                              value={opt}
                              checked={formData.requiresEmergencyTreatment === opt}
                              onChange={handleChange}
                              className="sr-only"
                            />
                            {opt}
                          </label>
                        ))}
                      </div>
                      {validationErrors.requiresEmergencyTreatment && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.requiresEmergencyTreatment}</p>
                      )}
                      {formData.requiresEmergencyTreatment === 'Yes' && (
                        <div className="mt-2.5">
                          <label className="block text-slate-700 font-medium mb-1">
                            If yes, please provide details <span className="text-red-500">*</span>
                          </label>
                          <textarea
                            name="emergencyTreatmentDetails"
                            value={formData.emergencyTreatmentDetails}
                            onChange={handleChange}
                            rows={2}
                            maxLength={1000}
                            placeholder="Please provide details of any regular medication, precautions, or emergency care required..."
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 resize-y"
                          />
                          {validationErrors.emergencyTreatmentDetails && (
                            <p className="text-[11px] text-red-600 mt-1">{validationErrors.emergencyTreatmentDetails}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Subcard: Emergency Contact Details */}
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-4">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Phone size={15} className="text-blue-600" />
                      Emergency Contact Details
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Authorized primary relations: Mother, Father, Husband, Wife, Brother, Sister.
                    </p>
                  </div>

                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-[11px] leading-relaxed">
                    <p className="font-bold text-amber-900 mb-0.5">IMPORTANT NOTICE:</p>
                    These details will be verified via a call and message (SMS) to the given contact number, so please
                    provide the correct info. This is for direct contact with your guardian in any emergency related to you and your health.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Contact Name *</label>
                      <input
                        type="text"
                        name="emergencyContactName"
                        value={formData.emergencyContactName}
                        onChange={handleChange}
                        placeholder="e.g. Rakesh Sharma"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                      />
                      {validationErrors.emergencyContactName && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.emergencyContactName}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Relation *</label>
                      <select
                        name="emergencyContactRelation"
                        value={formData.emergencyContactRelation}
                        onChange={handleChange}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                      >
                        <option value="">Select relation</option>
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="Husband">Husband</option>
                        <option value="Wife">Wife</option>
                        <option value="Brother">Brother</option>
                        <option value="Sister">Sister</option>
                        <option value="Guardian">Guardian</option>
                      </select>
                      {validationErrors.emergencyContactRelation && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.emergencyContactRelation}</p>
                      )}
                    </div>

                    <PhoneInputField
                      label="Contact Number"
                      required
                      countryCode={formData.emergencyCountryCode}
                      phoneNumber={formData.emergencyContactPhone}
                      onCountryCodeChange={(code) =>
                        setFormData((prev) => ({ ...prev, emergencyCountryCode: code }))
                      }
                      onPhoneNumberChange={(digits) =>
                        setFormData((prev) => ({ ...prev, emergencyContactPhone: digits }))
                      }
                      error={validationErrors.emergencyContactPhone}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Continue</span>
                    <span>&rarr;</span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: JOB DETAILS */}
            {activeStep === 2 && (
              <div className="bg-white border border-slate-200 rounded-[var(--erp-radius,10px)] p-6 sm:p-8 shadow-sm space-y-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Briefcase className="text-blue-600" size={18} />
                    Position &amp; Job Preferences
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select your applied role, reporting office, shift availability, and candidate declarations.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Position Applying For *
                    </label>
                    <select
                      name="positionApplyingFor"
                      value={formData.positionApplyingFor}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="">Select the position</option>
                      <option value="Data Analyst">Data Analyst</option>
                      <option value="Fullstack Developer">Fullstack Developer</option>
                      <option value="Backend Developer">Backend Developer</option>
                      <option value="Frontend Developer">Frontend Developer</option>
                      <option value="QA Engineer">QA Engineer</option>
                      <option value="UI/UX Designer">UI/UX Designer</option>
                      <option value="Operations Associate">Operations Associate</option>
                      <option value="Associate">Associate</option>
                      <option value="HR Executive">HR Executive</option>
                    </select>
                    {validationErrors.positionApplyingFor && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.positionApplyingFor}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Preferred Joining Date *
                    </label>
                    <input
                      type="date"
                      name="preferredJoiningDate"
                      value={formData.preferredJoiningDate}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                    />
                    {validationErrors.preferredJoiningDate && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.preferredJoiningDate}</p>
                    )}
                  </div>
                </div>

                {/* Office Location / Branch Radio Cards */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Office Location / Branch *
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Choose your reporting branch. Official documentation and agreements will be issued through this office.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label
                      className={`border rounded-[var(--erp-radius,10px)] p-4 flex items-center justify-between cursor-pointer transition ${
                        formData.branch === 'Ahmedabad'
                          ? 'bg-blue-50/50 border-blue-500 ring-1 ring-blue-500 shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="branch"
                          value="Ahmedabad"
                          checked={formData.branch === 'Ahmedabad'}
                          onChange={handleChange}
                          className="text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div>
                          <p className="font-bold text-xs text-slate-900">Ahmedabad</p>
                          <p className="text-[11px] text-slate-500">Headquarters (HQ)</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white">
                        PRIMARY
                      </span>
                    </label>

                    <label
                      className={`border rounded-[var(--erp-radius,10px)] p-4 flex items-center justify-between cursor-pointer transition ${
                        formData.branch === 'Vadodara'
                          ? 'bg-blue-50/50 border-blue-500 ring-1 ring-blue-500 shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="branch"
                          value="Vadodara"
                          checked={formData.branch === 'Vadodara'}
                          onChange={handleChange}
                          className="text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div>
                          <p className="font-bold text-xs text-slate-900">Vadodara</p>
                          <p className="text-[11px] text-slate-500">Branch Office</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        BRANCH
                      </span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Is this your first job? *
                    </label>
                    <select
                      name="isFirstJob"
                      value={formData.isFirstJob}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="">Select option</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    {validationErrors.isFirstJob && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.isFirstJob}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Preferred Shift *
                    </label>
                    <select
                      name="preferredShift"
                      value={formData.preferredShift}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="">Select option</option>
                      <option value="Day Shift">Day Shift</option>
                      <option value="Night Shift">Night Shift</option>
                      <option value="Flexible / Rotational">Flexible / Rotational</option>
                    </select>
                    {validationErrors.preferredShift && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.preferredShift}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Able to work under pressure? *
                    </label>
                    <select
                      name="workUnderPressure"
                      value={formData.workUnderPressure}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="">Select option</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    {validationErrors.workUnderPressure && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.workUnderPressure}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Experience in US/Canada Market? *
                    </label>
                    <select
                      name="experienceInUsCanada"
                      value={formData.experienceInUsCanada}
                      onChange={handleChange}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                    >
                      <option value="">Select option</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    {validationErrors.experienceInUsCanada && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.experienceInUsCanada}</p>
                    )}
                  </div>

                  {/* Conditional Terms & Conditions for Fresher vs Experienced Candidates */}
                  {(formData.isFirstJob === 'Yes' || formData.isFirstJob === 'No') ? (
                    <div className="sm:col-span-2 rounded-[var(--erp-radius,10px)] border border-blue-200 bg-blue-50/20 p-5 sm:p-6 shadow-sm space-y-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                        <FileText size={18} />
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-blue-950 tracking-tight">
                        {formData.isFirstJob === 'Yes'
                          ? 'Terms & Conditions for Fresher Candidates'
                          : 'Terms & Conditions for Experienced Candidates'}
                      </h4>
                    </div>

                    <p className="text-xs font-semibold text-blue-700">
                      Please read and check each term below to confirm your acknowledgment:
                    </p>

                    <div className="space-y-2.5">
                      {(formData.isFirstJob === 'Yes' ? FRESHER_TERMS : EXPERIENCED_TERMS).map((termText, idx) => {
                        const itemNum = idx + 1;
                        const isChecked = formData.isFirstJob === 'Yes'
                          ? Boolean(formData.fresherTermsChecked?.[itemNum])
                          : Boolean(formData.experiencedTermsChecked?.[itemNum]);

                        const match = termText.match(/^(\d+\.\s*)(.*)$/);
                        const prefix = match ? match[1] : `${itemNum}. `;
                        const body = match ? match[2] : termText;

  return (
                          <label
                            key={idx}
                            className={`flex items-start gap-3 p-3.5 rounded-lg border transition cursor-pointer ${
                              isChecked
                                ? 'bg-blue-50/60 border-blue-300 text-slate-900 shadow-2xs'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFormData((prev) => {
                                  const key = prev.isFirstJob === 'Yes' ? 'fresherTermsChecked' : 'experiencedTermsChecked';
                                  return {
                                    ...prev,
                                    [key]: {
                                      ...prev[key],
                                      [itemNum]: checked,
                                    },
                                  };
                                });
                                if (validationErrors.jobTerms) {
                                  setValidationErrors((prev) => {
                                    const next = { ...prev };
                                    delete next.jobTerms;
                                    return next;
                                  });
                                }
                              }}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer flex-shrink-0"
                            />
                            <span className="text-xs leading-relaxed select-none text-slate-800">
                              <span className="font-bold text-blue-700 mr-1">{prefix}</span>
                              <span>{body}</span>
                              <span className="text-red-500 font-bold ml-1">*</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {validationErrors.jobTerms && (
                      <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-semibold">
                        <AlertCircle size={16} className="text-red-600 flex-shrink-0" />
                        <span>{validationErrors.jobTerms}</span>
                      </div>
                    )}
                  </div>
                  ) : (
                    <div className="sm:col-span-2 rounded-[var(--erp-radius,10px)] border border-dashed border-blue-200 bg-blue-50/30 p-4 text-xs text-blue-700 flex items-center gap-2.5">
                      <Info size={16} className="shrink-0 text-blue-600" />
                      <span>Please select <strong>Yes</strong> or <strong>No</strong> for <em>"Is this your first job?"</em> above to view and acknowledge the applicable Terms &amp; Conditions.</span>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Why are you interested in this position? *
                    </label>
                    <textarea
                      rows={3}
                      name="whyInterested"
                      value={formData.whyInterested}
                      onChange={handleChange}
                      placeholder="Briefly describe your interest, background, and what makes you a great fit (min 20 characters)..."
                      className="w-full bg-white border border-slate-300 rounded-lg p-3 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                    />
                    {validationErrors.whyInterested && (
                      <p className="text-[11px] text-red-600 mt-1">{validationErrors.whyInterested}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="px-5 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
                  >
                    &larr; Previous
                  </button>

                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Continue</span>
                    <span>&rarr;</span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: DOCUMENTS, NOTICES & POLICIES */}
            {activeStep === 3 && (
              <div className="bg-white border border-slate-200 rounded-[var(--erp-radius,10px)] p-6 sm:p-8 shadow-sm space-y-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="text-blue-600" size={18} />
                    Documents, Terms &amp; Policies
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Upload official identification proofs and accept the company terms &amp; policies.
                  </p>
                </div>

                {/* Subcard 1: Previous Company Experience (Only for Experienced Candidates) */}
                {formData.isFirstJob !== 'Yes' && (
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Briefcase size={15} className="text-blue-600" />
                      Previous Company Experience Details
                    </h4>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-600">
                      <input
                        type="checkbox"
                        name="noPreviousDoc"
                        checked={formData.noPreviousDoc}
                        onChange={handleChange}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>No Document Available</span>
                    </label>
                  </div>

                  {!formData.noPreviousDoc && (
                    <div className="space-y-4 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                          Document of Previous Company *
                        </label>
                        <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-[var(--erp-radius,10px)] p-6 text-center cursor-pointer transition relative">
                          <input
                            type="file"
                            accept={DOCUMENT_FILE_ACCEPT}
                            onChange={(e) => handleFileUpload('previousCompanyDoc', e.target.files?.[0])}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                          />
                          <div className="space-y-1.5">
                            <Upload className="mx-auto text-blue-500" size={24} />
                            <p className="font-semibold text-slate-800 text-xs">
                              {formData.previousCompanyDoc
                                ? formData.previousCompanyDoc.fileName
                                : 'Click to upload PDF or drag & drop'}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {formData.previousCompanyDoc
                                ? `Uploaded (${formData.previousCompanyDoc.size || 'Done'})`
                                : 'PDF or images accepted (max 25MB)'}
                            </p>
                          </div>
                        </div>
                        {validationErrors.previousCompanyDoc && (
                          <p className="text-[11px] text-red-600 mt-1">{validationErrors.previousCompanyDoc}</p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Type of Exit *
                          </label>
                          <select
                            name="typeOfExit"
                            value={formData.typeOfExit}
                            onChange={handleChange}
                            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                          >
                            <option value="">Select exit type</option>
                            <option value="Resignation">Resignation</option>
                            <option value="Completed Contract">Completed Contract</option>
                            <option value="Mutual Separation">Mutual Separation</option>
                            <option value="Relieved">Relieved</option>
                            <option value="Other">Other</option>
                          </select>
                          {validationErrors.typeOfExit && (
                            <p className="text-[11px] text-red-600 mt-1">{validationErrors.typeOfExit}</p>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Last Working Date *
                          </label>
                          <input
                            type="date"
                            name="lastWorkingDate"
                            value={formData.lastWorkingDate}
                            onChange={handleChange}
                            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                          />
                          {validationErrors.lastWorkingDate && (
                            <p className="text-[11px] text-red-600 mt-1">{validationErrors.lastWorkingDate}</p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Reason for Exit *
                          </label>
                          <textarea
                            rows={2}
                            name="reasonForExit"
                            value={formData.reasonForExit}
                            onChange={handleChange}
                            placeholder="State reason for departing from your previous role..."
                            className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:border-blue-500 transition"
                          />
                          {validationErrors.reasonForExit && (
                            <p className="text-[11px] text-red-600 mt-1">{validationErrors.reasonForExit}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                )}

                {/* Subcard 2: Indian Government Verification Documents */}
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-4">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck size={15} className="text-blue-600" />
                    Indian Government Verification Documents
                  </h4>

                  <div className="space-y-3 text-xs">
                    {/* Updated Resume / CV */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Upload Your Updated Resume / CV *
                      </label>
                      <div className="border border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-lg p-4 text-center cursor-pointer transition relative">
                        <input
                          type="file"
                          accept={DOCUMENT_FILE_ACCEPT}
                          onChange={(e) => handleFileUpload('resumeDoc', e.target.files?.[0])}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        <div className="flex items-center justify-center gap-3">
                          <Upload className="text-blue-500" size={18} />
                          <div className="text-left">
                            <p className="font-semibold text-slate-800 text-xs">
                              {formData.resumeDoc
                                ? formData.resumeDoc.fileName
                                : 'Click to upload PDF, DOC, or image'}
                            </p>
                            <p className="text-[10px] text-slate-400">Updated copy of your latest resume / CV</p>
                          </div>
                        </div>
                      </div>
                      {validationErrors.resumeDoc && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.resumeDoc}</p>
                      )}
                    </div>

                    {/* Aadhaar Front */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Upload Aadhaar Card - Front Side *
                      </label>
                      <div className="border border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-lg p-4 text-center cursor-pointer transition relative">
                        <input
                          type="file"
                          accept={DOCUMENT_FILE_ACCEPT}
                          onChange={(e) => handleFileUpload('aadhaarFrontDoc', e.target.files?.[0])}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        <div className="flex items-center justify-center gap-3">
                          <Upload className="text-blue-500" size={18} />
                          <div className="text-left">
                            <p className="font-semibold text-slate-800 text-xs">
                              {formData.aadhaarFrontDoc
                                ? formData.aadhaarFrontDoc.fileName
                                : 'Click to upload PDF or drag & drop'}
                            </p>
                            <p className="text-[10px] text-slate-400">Clear scanned copy or PDF of Aadhaar front</p>
                          </div>
                        </div>
                      </div>
                      {validationErrors.aadhaarFrontDoc && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.aadhaarFrontDoc}</p>
                      )}
                    </div>

                    {/* Aadhaar Back */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Upload Aadhaar Card - Back Side *
                      </label>
                      <div className="border border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-lg p-4 text-center cursor-pointer transition relative">
                        <input
                          type="file"
                          accept={DOCUMENT_FILE_ACCEPT}
                          onChange={(e) => handleFileUpload('aadhaarBackDoc', e.target.files?.[0])}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        <div className="flex items-center justify-center gap-3">
                          <Upload className="text-blue-500" size={18} />
                          <div className="text-left">
                            <p className="font-semibold text-slate-800 text-xs">
                              {formData.aadhaarBackDoc
                                ? formData.aadhaarBackDoc.fileName
                                : 'Click to upload PDF or drag & drop'}
                            </p>
                            <p className="text-[10px] text-slate-400">Clear scanned copy or PDF of Aadhaar back</p>
                          </div>
                        </div>
                      </div>
                      {validationErrors.aadhaarBackDoc && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.aadhaarBackDoc}</p>
                      )}
                    </div>

                    {/* PAN Card */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Upload PAN Card *
                      </label>
                      <div className="border border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-lg p-4 text-center cursor-pointer transition relative">
                        <input
                          type="file"
                          accept={DOCUMENT_FILE_ACCEPT}
                          onChange={(e) => handleFileUpload('panDoc', e.target.files?.[0])}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        <div className="flex items-center justify-center gap-3">
                          <Upload className="text-blue-500" size={18} />
                          <div className="text-left">
                            <p className="font-semibold text-slate-800 text-xs">
                              {formData.panDoc
                                ? formData.panDoc.fileName
                                : 'Click to upload PDF or drag & drop'}
                            </p>
                            <p className="text-[10px] text-slate-400">Clear scanned copy or PDF of PAN card</p>
                          </div>
                        </div>
                      </div>
                      {validationErrors.panDoc && (
                        <p className="text-[11px] text-red-600 mt-1">{validationErrors.panDoc}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Subcard 4: 17 Onboarding Terms and Conditions */}
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileCheck2 size={15} className="text-blue-600" />
                        17 Onboarding Terms and Conditions
                      </h4>
                      <p className="text-[11px] text-slate-500">Key updates to the onboarding and employment process</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      17 Clauses
                    </span>
                  </div>

                  <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-950 text-[11px] leading-relaxed">
                    <p className="font-bold mb-0.5">Dear New Joinee,</p>
                    We are committed to maintaining the highest standards of professionalism. Please read through all 17 terms below
                    and acknowledge your agreement before completing submission:
                  </div>

                  {/* Scrollable Terms Box showing all 17 clauses */}
                  <div className="h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg p-3.5 text-[11px] text-slate-600 space-y-3 leading-relaxed">
                    {ONBOARDING_TERMS.map((t) => (
                      <div key={t.num} className="flex items-start gap-2.5 pb-2.5 border-b border-slate-100 last:border-0 last:pb-0">
                        <span className="font-bold text-blue-600 shrink-0 text-xs">
                          {t.num}.
                        </span>
                        <div>
                          <strong className="text-slate-900 block font-semibold mb-0.5">
                            {t.title}
                          </strong>
                          <p className="text-slate-600">{t.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Mandatory Checkbox */}
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 leading-normal pt-1">
                    <input
                      type="checkbox"
                      name="termsAccepted"
                      checked={formData.termsAccepted}
                      onChange={handleChange}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span>
                      I have read, understood, and accept all 17 Terms and Conditions (including Police Verification, Legal
                      Guidelines, Working Hours &amp; Employment Policies) *
                    </span>
                  </label>
                  {validationErrors.termsAccepted && (
                    <p className="text-[11px] text-red-600 font-semibold">{validationErrors.termsAccepted}</p>
                  )}
                </div>

                {/* Subcard 5: Mandatory Company Policies Review (12 Policies) */}
                <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Shield size={15} className="text-blue-600" />
                        Mandatory Company Policies Review
                      </h4>
                      <p className="text-[11px] text-slate-500">12 Workplace, Quality &amp; Compliance Policies</p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        formData.policiesAccepted
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {formData.policiesAccepted ? '12/12 Accepted' : `${formData.acceptedPoliciesCount}/12 Accepted`}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    To maintain professional standards, all new joinees must read and accept each of the 12 company policies.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const firstUnaccepted = COMPANY_POLICIES.findIndex((p) => !acceptedPoliciesMap[p.id]);
                        setSelectedPolicyIndex(firstUnaccepted !== -1 ? firstUnaccepted : 0);
                        setShowPolicyModal(true);
                      }}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-2xs transition cursor-pointer flex items-center gap-1.5"
                    >
                      <FileCheck2 size={14} />
                      <span>Review &amp; Accept Policies ({formData.acceptedPoliciesCount}/12)</span>
                    </button>

                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        name="policiesAccepted"
                        checked={formData.policiesAccepted && (formData.acceptedPoliciesCount === 12)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            handleAcceptAllPolicies();
                          } else {
                            setAcceptedPoliciesMap({});
                            setFormData((prev) => ({
                              ...prev,
                              policiesAccepted: false,
                              acceptedPoliciesCount: 0,
                            }));
                          }
                        }}
                        className="rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                      />
                      <span>I accept all 12 Company Policies &amp; Conditions *</span>
                    </label>
                  </div>
                  {validationErrors.policiesAccepted && (
                    <p className="text-[11px] text-red-600 font-semibold">{validationErrors.policiesAccepted}</p>
                  )}
                </div>

                {/* Step 3 Footer */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="px-5 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
                  >
                    &larr; Previous
                  </button>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-8 py-3 rounded-[var(--erp-radius,10px)] bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Submitting Application...</span>
                      </>
                    ) : (
                      <span>Submit Application</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </main>

      {/* POLICY REVIEW MODAL (12-Section One-by-One Review & Acceptance matching Vahlay UI) */}
      {showPolicyModal && (() => {
        const currentPolicy = COMPANY_POLICIES[selectedPolicyIndex] || COMPANY_POLICIES[0];
        const isCurrentAccepted = Boolean(acceptedPoliciesMap[currentPolicy.id]);
        const acceptedCount = formData.acceptedPoliciesCount || 0;
        const remainingCount = COMPANY_POLICIES.length - acceptedCount;

  return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-white rounded-[var(--erp-radius,10px)] max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
              
              {/* MODAL HEADER */}
              <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-[var(--erp-radius,10px)] bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldCheck size={22} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-slate-900">
                      Vahlay Consulting Inc. — Company Policies
                    </h3>
                    <p className="text-xs text-slate-500">
                      Policy {selectedPolicyIndex + 1} of 12 &bull; Please review and accept each policy
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                    acceptedCount === 12
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}>
                    {acceptedCount} / 12 Accepted
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPolicyModal(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                    title="Close"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* HORIZONTAL POLICY TABS WITH ARROWS */}
              <div className="px-3 sm:px-4 py-2 border-b border-slate-200 bg-slate-50/80 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollTabs('left')}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition shrink-0 cursor-pointer"
                  title="Scroll Left"
                >
                  <ChevronLeft size={16} />
                </button>

                <div
                  ref={policyTabsRef}
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth flex-1 py-1"
                >
                  {COMPANY_POLICIES.map((pol, idx) => {
                    const isSelected = selectedPolicyIndex === idx;
                    const isPolAccepted = Boolean(acceptedPoliciesMap[pol.id]);
                    const tabTitle = POLICY_TAB_TITLES[idx] || `${pol.id}. ${pol.category}`;

  return (
                      <button
                        key={pol.id}
                        type="button"
                        onClick={() => setSelectedPolicyIndex(idx)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-xs'
                            : isPolAccepted
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {isPolAccepted && <Check size={12} className={isSelected ? 'text-white' : 'text-emerald-600'} />}
                        <span>{tabTitle}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => scrollTabs('right')}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition shrink-0 cursor-pointer"
                  title="Scroll Right"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {/* CURRENT POLICY CLAUSE CONTENT */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-xs">
                {/* Policy Category & Clause Header */}
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
                    {currentPolicy.category}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    Clause {currentPolicy.id} of 12
                  </span>
                </div>

                {/* Title */}
                <h4 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                  {currentPolicy.title}
                </h4>

                {/* Highlighted Summary Card */}
                <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-[var(--erp-radius,10px)] text-xs text-blue-950 leading-relaxed font-medium">
                  {currentPolicy.summary}
                </div>

                {/* Sub-clauses Cards with Blue Bullet */}
                <div className="space-y-3 pt-1">
                  {currentPolicy.clauses && currentPolicy.clauses.map((c, cIdx) => (
                    <div
                      key={cIdx}
                      className="p-3.5 sm:p-4 bg-white border border-slate-200 rounded-[var(--erp-radius,10px)] space-y-1 shadow-2xs"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                        <span className="text-blue-600 font-black text-sm leading-none">&bull;</span>
                        <span>{c.subtitle}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed pl-3.5">
                        {c.text}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Individual Policy Acceptance Checkbox Card */}
                <div className="mt-4 p-4 bg-blue-50/40 border border-blue-200 rounded-[var(--erp-radius,10px)] transition-all">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCurrentAccepted}
                      onChange={() => handleTogglePolicyAccept(currentPolicy.id)}
                      className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-blue-300 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-800 leading-relaxed">
                      I have carefully read, understood, and agree to abide by{' '}
                      <strong className="underline underline-offset-2 font-bold text-blue-600">
                        Policy #{currentPolicy.id}: {currentPolicy.title}
                      </strong>{' '}
                      *
                    </span>
                  </label>
                </div>
              </div>

              {/* MODAL FOOTER */}
              <div className="p-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                <button
                  type="button"
                  disabled={selectedPolicyIndex === 0}
                  onClick={() => setSelectedPolicyIndex((prev) => Math.max(0, prev - 1))}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  &larr; Previous Policy
                </button>

                <div className="text-xs font-bold text-slate-600">
                  {acceptedCount} of 12 Accepted
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPolicyIndex < COMPANY_POLICIES.length - 1) {
                        setSelectedPolicyIndex((prev) => prev + 1);
                      } else {
                        const firstUnaccepted = COMPANY_POLICIES.findIndex((p) => !acceptedPoliciesMap[p.id]);
                        if (firstUnaccepted >= 0) {
                          setSelectedPolicyIndex(firstUnaccepted);
                        } else {
                          setShowPolicyModal(false);
                        }
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black text-white font-bold text-xs shadow-xs transition cursor-pointer"
                  >
                    {selectedPolicyIndex < COMPANY_POLICIES.length - 1
                      ? 'Next Policy \u2192'
                      : remainingCount > 0
                      ? 'Review Remaining'
                      : 'Done Review'}
                  </button>

                  <button
                    type="button"
                    onClick={handleAcceptAllPolicies}
                    className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>Accept All (12)</span>
                  </button>

                  <span className="text-xs text-slate-400 font-medium pl-1">
                    {remainingCount > 0 ? `${remainingCount} Remaining` : 'All Accepted'}
                  </span>
                </div>
              </div>

            </div>
          </div>
        );
      })()}
    </div>
  );
}
