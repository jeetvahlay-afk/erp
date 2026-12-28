const bcrypt = require('bcryptjs');
const env = require('../config/env');
const Counter = require('./Counter');
const { createPgModel } = require('../db/pgModel');
const { users } = require('../db/schema');

module.exports = createPgModel('User', users, {
  defaultHidden: [
    'password',
    'breakPasskey',
    'tokenVersion',
    'failedLoginAttempts',
    'lockUntil',
    'passwordResetTokenHash',
    'passwordResetExpiresAt',
  ],
  textSearchFields: ['name', 'email', 'employeeId'],
  populateMap: {
    reportingManager: 'User',
    probationCandidateId: 'RecruitmentManagement',
  },
  defaults: {
    role: 'user',
    dataScope: 'all',
    allowedRoutes: [],
    permissions: [],
    isActive: true,
    deletedAt: null,
    baseSalary: 0,
    salaryDays: 30,
    employmentType: 'Full Time',
    probationDurationMonths: 3,
    probationTrainingDays: 0,
    probationStatus: 'None',
    probation3MonthNotified: false,
    sixMonthReportNotified: false,
    autoGrantedAgreementsRoute: false,
    bankInformation: {},
    familyInformation: [],
    education: [],
    experience: [],
    documents: [],
    shift: '',
    separationType: '',
    statusHistory: [],
    tokenVersion: 0,
    failedLoginAttempts: 0,
    preferences: {},
  },
  preValidate: async function assignEmployeeId() {
    if (!this.isNew || this.employeeId) return;
    const counter = await Counter.findByIdAndUpdate(
      'employeeId',
      { $inc: { sequence: 1 } },
      { returnDocument: 'after', upsert: true }
    );
    this.employeeId = `Vah${String(counter.sequence).padStart(4, '0')}`;
  },
  preSave: async function hashPassword() {
    if (this.isModified('password') && this.password) {
      this.password = await bcrypt.hash(this.password, env.bcryptRounds);
      this.passwordChangedAt = new Date();
      if (!this.isNew) this.tokenVersion = (this.tokenVersion || 0) + 1;
    }
    if (this.isModified('breakPasskey') && this.breakPasskey) {
      this.breakPasskey = await bcrypt.hash(this.breakPasskey, env.bcryptRounds);
    }
  },
  methods: {
    matchPassword(enteredPassword) {
      return bcrypt.compare(enteredPassword, this.password);
    },
    async matchBreakPasskey(enteredPasskey) {
      const candidate = String(enteredPasskey || '');
      if (!this.breakPasskey) {
        return candidate === '000000';
      }
      return bcrypt.compare(candidate, this.breakPasskey);
    },
    isLocked() {
      if (env.nodeEnv === 'development') return false;
      return Boolean(this.lockUntil && new Date(this.lockUntil) > new Date());
    },
    async recordFailedLogin() {
      this.failedLoginAttempts = (this.failedLoginAttempts || 0) + 1;
      if (this.failedLoginAttempts >= 5) {
        this.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        this.failedLoginAttempts = 0;
      }
      await this.save();
    },
    async recordSuccessfulLogin() {
      this.failedLoginAttempts = 0;
      this.lockUntil = null;
      this.lastLoginAt = new Date();
      await this.save();
    },
  },
});
