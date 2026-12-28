const {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  customType,
  index,
  uniqueIndex,
} = require('drizzle-orm/pg-core');
const { generateId } = require('./helpers');

const bytea = customType({
  dataType() {
    return 'bytea';
  },
});

const idCol = () => text('id').primaryKey().$defaultFn(generateId);

const storedFiles = pgTable('stored_files', {
  id: idCol(),
  data: bytea('data').notNull(),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  originalName: text('original_name').notNull().default(''),
  size: integer('size').notNull().default(0),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
});

const counters = pgTable('counters', {
  id: text('id').primaryKey(),
  sequence: integer('sequence').notNull().default(0),
});

const roles = pgTable(
  'roles',
  {
    id: idCol(),
    name: text('name').notNull().unique(),
    description: text('description').notNull(),
    permissions: jsonb('permissions').$type().notNull().default([]),
    allowedRoutes: jsonb('allowed_routes').$type().notNull().default([]),
    dataScope: text('data_scope').notNull().default('all'),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('roles_is_active_idx').on(table.isActive),
    index('roles_name_is_active_idx').on(table.name, table.isActive),
  ]
);

const departments = pgTable(
  'departments',
  {
    id: idCol(),
    name: text('name').notNull().unique(),
    code: text('code').unique(),
    description: text('description').notNull().default(''),
    headName: text('head_name').notNull().default(''),
    location: text('location').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('departments_is_active_idx').on(table.isActive)]
);

const users = pgTable(
  'users',
  {
    id: idCol(),
    name: text('name').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    username: text('username').unique(),
    email: text('email').notNull().unique(),
    password: text('password').notNull(),
    role: text('role').notNull().default('user'),
    dataScope: text('data_scope').notNull().default('all'),
    employeeId: text('employee_id').unique(),
    allowedRoutes: jsonb('allowed_routes').notNull().default([]),
    permissions: jsonb('permissions').notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    baseSalary: doublePrecision('base_salary').notNull().default(0),
    salaryDays: integer('salary_days').notNull().default(30),
    officeLocation: text('office_location'),
    phone: text('phone'),
    emergencyName: text('emergency_name'),
    emergencyPhone: text('emergency_phone'),
    currentAddress: text('current_address'),
    permanentAddress: text('permanent_address'),
    dob: timestamp('dob', { withTimezone: true }),
    gender: text('gender'),
    bloodGroup: text('blood_group'),
    department: text('department'),
    designation: text('designation'),
    pan: text('pan'),
    joiningDate: timestamp('joining_date', { withTimezone: true }),
    employmentType: text('employment_type').notNull().default('Full Time'),
    probationStartDate: timestamp('probation_start_date', { withTimezone: true }),
    probationDurationMonths: integer('probation_duration_months').notNull().default(3),
    probationTrainingDays: integer('probation_training_days').notNull().default(0),
    probationStatus: text('probation_status').notNull().default('None'),
    probation3MonthNotified: boolean('probation_3_month_notified').notNull().default(false),
    probation3MonthNotifiedAt: timestamp('probation_3_month_notified_at', { withTimezone: true }),
    sixMonthReportNotified: boolean('six_month_report_notified').notNull().default(false),
    sixMonthReportNotifiedAt: timestamp('six_month_report_notified_at', { withTimezone: true }),
    probationCandidateId: text('probation_candidate_id'),
    officialConversionDate: timestamp('official_conversion_date', { withTimezone: true }),
    company: text('company'),
    profileImage: text('profile_image'),
    bio: text('bio'),
    reportingManager: text('reporting_manager'),
    autoGrantedAgreementsRoute: boolean('auto_granted_agreements_route').notNull().default(false),
    bankInformation: jsonb('bank_information').notNull().default({}),
    familyInformation: jsonb('family_information').notNull().default([]),
    education: jsonb('education').notNull().default([]),
    experience: jsonb('experience').notNull().default([]),
    documents: jsonb('documents').notNull().default([]),
    shift: text('shift').notNull().default(''),
    separationType: text('separation_type').notNull().default(''),
    exitDate: timestamp('exit_date', { withTimezone: true }),
    exitReason: text('exit_reason'),
    reactivationDate: timestamp('reactivation_date', { withTimezone: true }),
    reactivationReason: text('reactivation_reason'),
    statusHistory: jsonb('status_history').notNull().default([]),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    tokenVersion: integer('token_version').notNull().default(0),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockUntil: timestamp('lock_until', { withTimezone: true }),
    passwordResetTokenHash: text('password_reset_token_hash'),
    passwordResetExpiresAt: timestamp('password_reset_expires_at', { withTimezone: true }),
    breakPasskey: text('break_passkey'),
    preferences: jsonb('preferences').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('users_role_active_deleted_idx').on(table.role, table.isActive, table.deletedAt),
    index('users_department_idx').on(table.department),
    index('users_joining_date_idx').on(table.joiningDate),
    index('users_probation_status_idx').on(table.probationStatus),
  ]
);

const settings = pgTable('settings', {
  id: idCol(),
  type: text('type').notNull().unique(),
  config: jsonb('config').notNull(),
  updatedBy: text('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const reportingPolicies = pgTable('reporting_policies', {
  id: idCol(),
  manager: text('manager').notNull().unique(),
  agreementLimit: integer('agreement_limit').notNull().default(3),
  allowedTemplateIds: jsonb('allowed_template_ids'),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').notNull().default(''),
  updatedBy: text('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const attendances = pgTable(
  'attendances',
  {
    id: idCol(),
    user: text('user').notNull(),
    date: timestamp('date', { withTimezone: true }).notNull(),
    loginTime: timestamp('login_time', { withTimezone: true }),
    logoutTime: timestamp('logout_time', { withTimezone: true }),
    status: text('status').notNull().default('Present'),
    totalHours: doublePrecision('total_hours').notNull().default(0),
    grossHours: doublePrecision('gross_hours').notNull().default(0),
    isLateCheckIn: boolean('is_late_check_in').notNull().default(false),
    lateMinutes: integer('late_minutes').notNull().default(0),
    isLatePenalty: boolean('is_late_penalty').notNull().default(false),
    penaltyDeductionHours: doublePrecision('penalty_deduction_hours').notNull().default(0),
    isEarlyCheckout: boolean('is_early_checkout').notNull().default(false),
    lateCountInMonth: integer('late_count_in_month').notNull().default(0),
    lateReason: text('late_reason'),
    lateReasonSubmittedAt: timestamp('late_reason_submitted_at', { withTimezone: true }),
    earlyCheckoutReason: text('early_checkout_reason'),
    earlyCheckoutReasonSubmittedAt: timestamp('early_checkout_reason_submitted_at', { withTimezone: true }),
    extendedUntil: timestamp('extended_until', { withTimezone: true }),
    overtimeExtensions: integer('overtime_extensions').notNull().default(0),
    autoPunchedOut: boolean('auto_punched_out').notNull().default(false),
    isManualOverride: boolean('is_manual_override').notNull().default(false),
    manualOverrideReason: text('manual_override_reason'),
    updatedBy: text('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('attendances_user_date_uidx').on(table.user, table.date),
    index('attendances_date_status_idx').on(table.date, table.status),
    index('attendances_user_date_late_idx').on(table.user, table.date, table.isLateCheckIn),
  ]
);

const leaves = pgTable(
  'leaves',
  {
    id: idCol(),
    user: text('user').notNull(),
    leaveType: text('leave_type').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('Pending'),
    adminResponse: text('admin_response'),
    attachment: text('attachment'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('leaves_user_dates_idx').on(table.user, table.startDate, table.endDate),
    index('leaves_status_created_idx').on(table.status, table.createdAt),
  ]
);

const dailySchedules = pgTable('daily_schedules', {
  id: idCol(),
  dateText: text('date_text').notNull().unique(),
  breaks: jsonb('breaks').notNull().default([]),
  updatedBy: text('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const breakLogs = pgTable(
  'break_logs',
  {
    id: idCol(),
    user: text('user').notNull(),
    breakType: text('break_type').notNull(),
    startTime: timestamp('start_time', { withTimezone: true }).notNull().defaultNow(),
    endTime: timestamp('end_time', { withTimezone: true }),
    allottedDuration: integer('allotted_duration').notNull(),
    actualDuration: doublePrecision('actual_duration').notNull().default(0),
    isExceeded: boolean('is_exceeded').notNull().default(false),
    exceededDuration: doublePrecision('exceeded_duration').notNull().default(0),
    status: text('status').notNull().default('Ongoing'),
    sourceRequest: text('source_request'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('break_logs_user_status_idx').on(table.user, table.status),
    index('break_logs_user_created_idx').on(table.user, table.createdAt),
  ]
);

const breakRequests = pgTable(
  'break_requests',
  {
    id: idCol(),
    user: text('user').notNull(),
    reason: text('reason').notNull(),
    requestedDuration: integer('requested_duration').notNull(),
    status: text('status').notNull().default('Pending'),
    adminComment: text('admin_comment'),
    isUsed: boolean('is_used').notNull().default(false),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('break_requests_user_status_created_idx').on(table.user, table.status, table.createdAt)]
);

const tasks = pgTable(
  'tasks',
  {
    id: idCol(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    assignee: text('assignee').notNull(),
    assignedBy: text('assigned_by').notNull(),
    isManagementTask: boolean('is_management_task').notNull().default(false),
    status: text('status').notNull().default('pending'),
    priority: text('priority').notNull().default('medium'),
    dueDate: timestamp('due_date', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('tasks_assignee_status_due_idx').on(table.assignee, table.status, table.dueDate)]
);

const workReports = pgTable(
  'work_reports',
  {
    id: idCol(),
    user: text('user').notNull(),
    date: timestamp('date', { withTimezone: true }).notNull(),
    hoursWorked: doublePrecision('hours_worked').notNull(),
    completion: doublePrecision('completion').notNull(),
    accomplishments: text('accomplishments').notNull(),
    blockers: text('blockers').notNull().default(''),
    nextPlan: text('next_plan').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('work_reports_user_date_uidx').on(table.user, table.date)]
);

const personalReminders = pgTable(
  'personal_reminders',
  {
    id: idCol(),
    user: text('user').notNull(),
    remindAt: timestamp('remind_at', { withTimezone: true }).notNull(),
    reason: text('reason').notNull().default(''),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('pending'),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('personal_reminders_user_status_remind_idx').on(table.user, table.status, table.remindAt)]
);

const workspaceContents = pgTable(
  'workspace_contents',
  {
    id: idCol(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    recipients: jsonb('recipients').notNull().default([]),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdBy: text('created_by').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('workspace_contents_kind_active_created_idx').on(table.kind, table.isActive, table.createdAt)]
);

const salaryStructures = pgTable('salary_structures', {
  id: idCol(),
  user: text('user').notNull().unique(),
  monthlyCtc: doublePrecision('monthly_ctc').notNull().default(0),
  ctcType: text('ctc_type').notNull().default('monthly'),
  baseSalary: doublePrecision('base_salary').notNull().default(0),
  da: doublePrecision('da').notNull().default(0),
  hra: doublePrecision('hra').notNull().default(0),
  conveyance: doublePrecision('conveyance').notNull().default(0),
  medical: doublePrecision('medical').notNull().default(0),
  special: doublePrecision('special').notNull().default(0),
  pfDeduction: doublePrecision('pf_deduction').notNull().default(0),
  ptDeduction: doublePrecision('pt_deduction').notNull().default(0),
  taxDeduction: doublePrecision('tax_deduction').notNull().default(0),
  advance: doublePrecision('advance').notNull().default(0),
  salaryDays: integer('salary_days').notNull().default(30),
  officeLocation: text('office_location'),
  totalAllowance: doublePrecision('total_allowance').notNull().default(0),
  totalDeduction: doublePrecision('total_deduction').notNull().default(0),
  netSalary: doublePrecision('net_salary').notNull().default(0),
  updatedBy: text('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const payrolls = pgTable(
  'payrolls',
  {
    id: idCol(),
    user: text('user').notNull(),
    month: text('month').notNull(),
    monthlyCtc: doublePrecision('monthly_ctc').notNull().default(0),
    ctcType: text('ctc_type').notNull().default('monthly'),
    ctcSource: text('ctc_source'),
    baseSalary: doublePrecision('base_salary').notNull().default(0),
    allowances: jsonb('allowances').notNull().default({ da: 0, housing: 0, conveyance: 0, medical: 0, special: 0 }),
    deductions: jsonb('deductions').notNull().default({ pf: 0, pt: 0, tax: 0, advance: 0 }),
    unprorated: jsonb('unprorated').notNull().default({ basic: 0, da: 0, hra: 0, conveyance: 0, medical: 0, special: 0, gross: 0 }),
    grossSalary: doublePrecision('gross_salary').notNull().default(0),
    salaryAfterDeductions: doublePrecision('salary_after_deductions').notNull().default(0),
    prorateFactor: doublePrecision('prorate_factor').notNull().default(1),
    attendance: jsonb('attendance').notNull().default({ salaryDays: 30, presentDays: 30, leavesTaken: 0, allowedLeaves: 0, lopDays: 0 }),
    empPan: text('emp_pan'),
    empNameOverride: text('emp_name_override'),
    empDesignationOverride: text('emp_designation_override'),
    empOfficeLocation: text('emp_office_location'),
    netPayInWords: text('net_pay_in_words'),
    emailed: boolean('emailed').notNull().default(false),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    netSalary: doublePrecision('net_salary').notNull().default(0),
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    paymentDate: timestamp('payment_date', { withTimezone: true }),
    paymentMethod: text('payment_method').notNull().default('bank_transfer'),
    referenceNumber: text('reference_number'),
    generatedBy: text('generated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('payrolls_user_month_uidx').on(table.user, table.month),
    index('payrolls_month_status_idx').on(table.month, table.paymentStatus),
  ]
);

const expenses = pgTable(
  'expenses',
  {
    id: idCol(),
    stream: text('stream').notNull(),
    date: timestamp('date', { withTimezone: true }).notNull(),
    category: text('category').notNull(),
    transactionType: text('transaction_type').notNull(),
    currency: text('currency').notNull().default('INR'),
    amount: doublePrecision('amount').notNull(),
    description: text('description').notNull().default(''),
    notes: text('notes').notNull().default(''),
    receiptUrl: text('receipt_url').notNull().default(''),
    receiptName: text('receipt_name').notNull().default(''),
    receiptFile: jsonb('receipt_file'),
    user: text('user'),
    resident: text('resident'),
    userName: text('user_name').notNull().default(''),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('expenses_stream_date_idx').on(table.stream, table.date),
    index('expenses_user_idx').on(table.user),
    index('expenses_resident_idx').on(table.resident),
  ]
);

const expenseConfigs = pgTable(
  'expense_configs',
  {
    id: idCol(),
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    stream: text('stream').notNull(),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('expense_configs_kind_stream_name_uidx').on(table.kind, table.stream, table.name)]
);

const pgResidents = pgTable(
  'pg_residents',
  {
    id: idCol(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull().default(''),
    monthlyRent: doublePrecision('monthly_rent').notNull().default(0),
    isFreeStay: boolean('is_free_stay').notNull().default(false),
    securityDeposit: doublePrecision('security_deposit').notNull().default(0),
    noDepositRequired: boolean('no_deposit_required').notNull().default(false),
    emergencyContact: text('emergency_contact').notNull().default(''),
    aadhaarUrl: text('aadhaar_url').notNull().default(''),
    aadhaarName: text('aadhaar_name').notNull().default(''),
    aadhaarFile: jsonb('aadhaar_file'),
    status: text('status').notNull().default('active'),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('pg_residents_status_idx').on(table.status)]
);

const pgPayments = pgTable(
  'pg_payments',
  {
    id: idCol(),
    resident: text('resident').notNull(),
    paymentType: text('payment_type').notNull().default('Monthly Rent'),
    paymentDate: timestamp('payment_date', { withTimezone: true }).notNull(),
    amount: doublePrecision('amount').notNull(),
    paymentStatus: text('payment_status').notNull().default('Done'),
    periodDescription: text('period_description').notNull().default(''),
    paymentMethod: text('payment_method').notNull(),
    receiptUrl: text('receipt_url').notNull().default(''),
    receiptName: text('receipt_name').notNull().default(''),
    receiptFile: jsonb('receipt_file'),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('pg_payments_resident_idx').on(table.resident),
    index('pg_payments_date_idx').on(table.paymentDate),
    index('pg_payments_status_idx').on(table.paymentStatus),
  ]
);

const recruitmentManagement = pgTable(
  'recruitment_management',
  {
    id: idCol(),
    entryDate: timestamp('entry_date', { withTimezone: true }).notNull().defaultNow(),
    candidateName: text('candidate_name').notNull(),
    candidateReference: text('candidate_reference'),
    candidateCode: text('candidate_code'),
    email: text('email'),
    phoneNumber: text('phone_number'),
    candidateDOB: timestamp('candidate_dob', { withTimezone: true }),
    gender: text('gender'),
    maritalStatus: text('marital_status'),
    religion: text('religion'),
    address: text('address'),
    currentLocation: text('current_location'),
    branch: text('branch').default('Ahmedabad'),
    department: text('department'),
    candidatePost: text('candidate_post'),
    positionAppliedFor: text('position_applied_for'),
    candidateType: text('candidate_type').notNull().default('Fresher'),
    experience: text('experience'),
    experienceType: text('experience_type'),
    course: text('course'),
    college: text('college'),
    totalExperience: text('total_experience'),
    cvUrl: text('cv_url'),
    cvFile: jsonb('cv_file'),
    stage: text('stage').notNull().default('Daily Candidates Update'),
    status: text('status').notNull().default('New candidates info'),
    interviewScore: text('interview_score'),
    assessmentScore: text('assessment_score'),
    score: doublePrecision('score').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(30),
    percentage: doublePrecision('percentage').notNull().default(0),
    colorCategory: text('color_category').notNull().default('Pending'),
    tabSwitchCount: integer('tab_switch_count').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    answers: jsonb('answers').notNull().default({}),
    assessmentKey: text('assessment_key'),
    interviewDate: timestamp('interview_date', { withTimezone: true }),
    interviewTime: text('interview_time'),
    firstRoundBy: text('first_round_by'),
    secondRoundBy: text('second_round_by'),
    replyStatus: text('reply_status'),
    joiningDateProvided: timestamp('joining_date_provided', { withTimezone: true }),
    joiningTimeProvided: text('joining_time_provided'),
    candidateJoinedOn: timestamp('candidate_joined_on', { withTimezone: true }),
    trainingStatus: text('training_status'),
    trainingStartDate: timestamp('training_start_date', { withTimezone: true }),
    trainingDurationDays: integer('training_duration_days').notNull().default(8),
    trainingExtensions: jsonb('training_extensions').notNull().default([]),
    trainingDay8Notified: boolean('training_day8_notified').notNull().default(false),
    trainingDay8NotifiedAt: timestamp('training_day8_notified_at', { withTimezone: true }),
    trainingDay8Decision: text('training_day8_decision').notNull().default('Pending'),
    probationStartDate: timestamp('probation_start_date', { withTimezone: true }),
    probationDurationMonths: integer('probation_duration_months').notNull().default(3),
    probation3MonthNotified: boolean('probation_3_month_notified').notNull().default(false),
    probation3MonthNotifiedAt: timestamp('probation_3_month_notified_at', { withTimezone: true }),
    probation3MonthDecision: text('probation_3_month_decision').notNull().default('Pending'),
    convertedUserId: text('converted_user_id'),
    reportingManager: text('reporting_manager'),
    reference: text('reference'),
    salaryStructure: text('salary_structure'),
    incentiveStructure: text('incentive_structure'),
    firstMailStatus: text('first_mail_status'),
    finalMailStatus: text('final_mail_status'),
    preJoiningStatus: text('pre_joining_status').notNull().default('pending'),
    preJoiningSentAt: timestamp('pre_joining_sent_at', { withTimezone: true }),
    preJoiningCompletedAt: timestamp('pre_joining_completed_at', { withTimezone: true }),
    preJoiningData: jsonb('pre_joining_data').notNull().default({}),
    remarks: text('remarks'),
    comments: text('comments'),
    stageNotes: jsonb('stage_notes').notNull().default({}),
    createdBy: text('created_by'),
    updatedBy: text('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('recruitment_stage_status_idx').on(table.stage, table.status),
    index('recruitment_status_interview_idx').on(table.status, table.interviewDate),
    index('recruitment_email_idx').on(table.email),
    index('recruitment_converted_user_idx').on(table.convertedUserId),
  ]
);

const assessmentCandidates = pgTable(
  'assessment_candidates',
  {
    id: idCol(),
    candidateCode: text('candidate_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    password: text('password').notNull(),
    mobileNumber: text('mobile_number').notNull(),
    religion: text('religion').notNull().default(''),
    driveLocation: text('drive_location').notNull().default('Ahmedabad'),
    department: text('department').notNull().default(''),
    positionAppliedFor: text('position_applied_for').notNull(),
    assessmentKey: text('assessment_key').notNull(),
    candidateType: text('candidate_type').notNull().default('Fresher'),
    course: text('course').notNull().default(''),
    college: text('college').notNull().default(''),
    totalExperience: text('total_experience').notNull().default(''),
    currentLocation: text('current_location').notNull().default(''),
    cvUrl: text('cv_url').notNull().default(''),
    cvFile: jsonb('cv_file'),
    isEmailVerified: boolean('is_email_verified').notNull().default(false),
    verificationOtp: text('verification_otp').notNull().default(''),
    otpExpiresAt: timestamp('otp_expires_at', { withTimezone: true }),
    status: text('status').notNull().default('Pending'),
    score: doublePrecision('score').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(50),
    percentage: doublePrecision('percentage').notNull().default(0),
    colorCategory: text('color_category').notNull().default('Pending'),
    tabSwitchCount: integer('tab_switch_count').notNull().default(0),
    answers: jsonb('answers').notNull().default({}),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    interviewId: text('interview_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('assessment_candidates_email_idx').on(table.email)]
);

const agreements = pgTable(
  'agreements',
  {
    id: idCol(),
    candidate: text('candidate'),
    employee: text('employee'),
    recipientType: text('recipient_type').notNull().default('candidate'),
    candidateName: text('candidate_name').notNull(),
    candidateEmail: text('candidate_email'),
    candidatePhone: text('candidate_phone'),
    jobTitle: text('job_title'),
    department: text('department'),
    officeLocation: text('office_location').default('Ahmedabad'),
    companyName: text('company_name').default('Vahlay Consulting Inc.'),
    templateId: text('template_id').notNull(),
    templateName: text('template_name'),
    documentTitle: text('document_title'),
    templateContent: text('template_content').notNull().default(''),
    documentContent: text('document_content').notNull().default(''),
    fields: jsonb('fields').notNull().default({}),
    uploadedDocuments: jsonb('uploaded_documents').notNull().default([]),
    questionAnswers: jsonb('question_answers').notNull().default({}),
    status: text('status').notNull().default('pending'),
    signingToken: text('signing_token').notNull().unique(),
    packGroupId: text('pack_group_id'),
    packOrder: integer('pack_order').notNull().default(0),
    candidateHasSigned: boolean('candidate_has_signed').notNull().default(false),
    candidateSignatureImage: text('candidate_signature_image').notNull().default(''),
    signedAt: timestamp('signed_at', { withTimezone: true }),
    signedIp: text('signed_ip'),
    signedUserAgent: text('signed_user_agent'),
    managerSignatureImage: text('manager_signature_image').notNull().default(''),
    managerName: text('manager_name').default('Harshad Prajapati (HR/Manger)'),
    pdfUrl: text('pdf_url'),
    zipDownloadUrl: text('zip_download_url'),
    emailDelivery: jsonb('email_delivery').notNull().default({ sent: false }),
    signedConfirmationDelivery: jsonb('signed_confirmation_delivery').notNull().default({ sentToRecipient: false, sentToAdmin: false }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    updatedBy: text('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('agreements_candidate_template_idx').on(table.candidate, table.templateId),
    index('agreements_status_created_idx').on(table.status, table.createdAt),
    index('agreements_pack_group_idx').on(table.packGroupId),
  ]
);

const profileRequests = pgTable(
  'profile_requests',
  {
    id: idCol(),
    user: text('user').notNull(),
    field: text('field').notNull(),
    newValue: text('new_value').notNull(),
    oldValue: text('old_value'),
    status: text('status').notNull().default('pending'),
    adminComment: text('admin_comment'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('profile_requests_user_field_status_idx').on(table.user, table.field, table.status),
    index('profile_requests_status_created_idx').on(table.status, table.createdAt),
  ]
);

const chatConversations = pgTable(
  'chat_conversations',
  {
    id: idCol(),
    type: text('type').notNull(),
    name: text('name').notNull().default(''),
    members: jsonb('members').notNull().default([]),
    admins: jsonb('admins').notNull().default([]),
    directKey: text('direct_key').unique(),
    createdBy: text('created_by').notNull(),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('chat_conversations_last_msg_idx').on(table.lastMessageAt)]
);

const chatMessages = pgTable(
  'chat_messages',
  {
    id: idCol(),
    conversation: text('conversation').notNull(),
    sender: text('sender').notNull(),
    body: text('body').notNull().default(''),
    type: text('type').notNull().default('text'),
    fileUrl: text('file_url').notNull().default(''),
    fileName: text('file_name').notNull().default(''),
    fileMime: text('file_mime').notNull().default(''),
    replyTo: text('reply_to'),
    forwardedFrom: text('forwarded_from'),
    reactions: jsonb('reactions').notNull().default([]),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('chat_messages_conversation_created_idx').on(table.conversation, table.createdAt)]
);

const notifications = pgTable(
  'notifications',
  {
    id: idCol(),
    recipient: text('recipient').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('info'),
    link: text('link').notNull().default(''),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdBy: text('created_by'),
    metadata: jsonb('metadata'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_recipient_read_created_idx').on(table.recipient, table.readAt, table.createdAt),
    index('notifications_expires_at_idx').on(table.expiresAt),
  ]
);

const auditLogs = pgTable(
  'audit_logs',
  {
    id: idCol(),
    actor: text('actor'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    changes: jsonb('changes'),
    metadata: jsonb('metadata'),
    requestId: text('request_id'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_entity_created_idx').on(table.entityType, table.entityId, table.createdAt),
    index('audit_logs_created_idx').on(table.createdAt),
  ]
);

module.exports = {
  storedFiles,
  counters,
  roles,
  departments,
  users,
  settings,
  reportingPolicies,
  attendances,
  leaves,
  dailySchedules,
  breakLogs,
  breakRequests,
  tasks,
  workReports,
  personalReminders,
  workspaceContents,
  salaryStructures,
  payrolls,
  expenses,
  expenseConfigs,
  pgResidents,
  pgPayments,
  recruitmentManagement,
  assessmentCandidates,
  agreements,
  profileRequests,
  chatConversations,
  chatMessages,
  notifications,
  auditLogs,
};
