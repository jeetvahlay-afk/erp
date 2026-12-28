const test = require('node:test');
const assert = require('node:assert/strict');
const { generateId } = require('../src/db/helpers');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-with-at-least-thirty-two-characters';

const {
  DEFAULT_MONTHLY_CTC,
  calcFromCtc,
  calculateSalarySlip,
  numberToWordsIndian,
  resolveEmployeeCtc,
} = require('../src/utils/salaryStructure');
const SalaryStructure = require('../src/models/SalaryStructure');
const { buildPayroll } = require('../src/controllers/payrollController');

test('resolveEmployeeCtc respects 8-field precedence, latest slip adoption, custom 0, and 25000 fallback', () => {
  const fromJoiningSalary = resolveEmployeeCtc({
    employee: { baseSalary: 0, joiningSalary: 40000, salaryOffer: 35000 },
  });
  assert.deepEqual(fromJoiningSalary, {
    ctc: 40000,
    ctcSource: 'joiningSalary',
    hasExplicitSalary: true,
  });

  const fromSlip = resolveEmployeeCtc({
    employee: { name: 'No Explicit Salary' },
    latestSlip: { grossSalary: 32000 },
  });
  assert.deepEqual(fromSlip, {
    ctc: 32000,
    ctcSource: 'slip',
    hasExplicitSalary: false,
  });

  const fromDefault = resolveEmployeeCtc({ employee: { name: 'Blank' } });
  assert.deepEqual(fromDefault, {
    ctc: DEFAULT_MONTHLY_CTC,
    ctcSource: 'default_25000',
    hasExplicitSalary: false,
  });

  // Explicit 0 override must compute 0 rather than falling back to 25000
  const explicitZero = resolveEmployeeCtc({
    employee: { baseSalary: 30000 },
    customCtc: 0,
  });
  assert.deepEqual(explicitZero, {
    ctc: 0,
    ctcSource: 'custom',
    hasExplicitSalary: true,
  });
});

test('calcFromCtc splits Monthly & Annual CTC into 50/10/20/10/5/5 totaling 100%', () => {
  const monthly = calcFromCtc(30000, 'monthly');
  assert.equal(monthly.basic, 15000);
  assert.equal(monthly.da, 3000);
  assert.equal(monthly.hra, 6000);
  assert.equal(monthly.conveyance, 3000);
  assert.equal(monthly.medical, 1500);
  assert.equal(monthly.special, 1500);
  assert.equal(monthly.gross, 30000);

  const annual = calcFromCtc(360000, 'annual');
  assert.equal(annual.gross, 30000);
  assert.equal(annual.basic, 15000);
});

test('calculateSalarySlip matches worked examples and fixes February LOP > 100% edge case', () => {
  // Worked Example A: Standard Full Month (No LOP)
  const exampleA = calculateSalarySlip({
    ctc: 30000,
    year: 2026,
    monthIndex: 3, // April
    salaryDays: 30,
    lopDays: 0,
    pf: 1800,
    pt: 200,
    tds: 0,
    advance: 2000,
  });
  assert.equal(exampleA.totalGross, 30000);
  assert.equal(exampleA.totalDed, 2000);
  assert.equal(exampleA.displayedTotalDeductions, 4000);
  assert.equal(exampleA.salaryAfterDed, 28000);
  assert.equal(exampleA.netPay, 26000);
  assert.equal(numberToWordsIndian(exampleA.netPay), 'Twenty Six Thousand');

  // Worked Example B: Month with LOP proration (30 salaryDays, 3 LOP => 0.9)
  const exampleB = calculateSalarySlip({
    ctc: 30000,
    year: 2026,
    monthIndex: 3, // April
    salaryDays: 30,
    lopDays: 3,
    pf: 1800,
    pt: 200,
    tds: 0,
    advance: 0,
  });
  assert.equal(exampleB.prorateFactor, 0.9);
  assert.equal(exampleB.payable.basic, 13500);
  assert.equal(exampleB.payable.da, 2700);
  assert.equal(exampleB.payable.hra, 5400);
  assert.equal(exampleB.payable.conveyance, 2700);
  assert.equal(exampleB.payable.medical, 1350);
  assert.equal(exampleB.payable.special, 1350);
  assert.equal(exampleB.totalGross, 27000);
  assert.equal(exampleB.netPay, 25000);

  // Edge Case fix: February (28 days) with salaryDays=30 and lop=1 must NOT exceed 100% of CTC
  const febSlip = calculateSalarySlip({
    ctc: 30000,
    year: 2026,
    monthIndex: 1, // Feb
    salaryDays: 30,
    lopDays: 1,
  });
  assert.ok(febSlip.prorateFactor < 1);
  assert.ok(febSlip.totalGross < 30000);

  // Net pay never drops below 0
  const floored = calculateSalarySlip({
    ctc: 10000,
    pf: 6000,
    advance: 8000,
  });
  assert.equal(floored.netPay, 0);
});

test('SalaryStructure schema validates canonical 6 earnings + 3 statutory deductions + advance', async () => {
  const doc = new SalaryStructure({
    user: generateId(),
    monthlyCtc: 30000,
    ctcType: 'monthly',
    baseSalary: 15000,
    da: 3000,
    hra: 6000,
    conveyance: 3000,
    medical: 1500,
    special: 1500,
    pfDeduction: 1800,
    ptDeduction: 200,
    taxDeduction: 0,
    advance: 2000,
  });
  await doc.validate();

  assert.equal(doc.totalAllowance, 15000);
  assert.equal(doc.totalDeduction, 2000);
  assert.equal(doc.netSalary, 26000);
});

test('buildPayroll applies 25000 default + 50/10/20/10/5/5 split and prorates earnings cleanly on LOP', () => {
  const userId = generateId();
  const fullMonth = buildPayroll({
    user: { _id: userId, name: 'Test User', officeLocation: 'Ahmedabad', pan: 'AAAPL1234K' },
    monthStr: '2026-04',
    year: 2026,
    monthIndex: 4,
    monthStart: new Date('2026-04-01T00:00:00Z'),
    monthEnd: new Date('2026-04-30T23:59:59Z'),
    applyApprovedLeaves: false,
  });

  assert.equal(fullMonth.monthlyCtc, 25000);
  assert.equal(fullMonth.ctcSource, 'default_25000');
  assert.equal(fullMonth.baseSalary, 12500);
  assert.equal(fullMonth.allowances.da, 2500);
  assert.equal(fullMonth.allowances.housing, 5000);
  assert.equal(fullMonth.allowances.conveyance, 2500);
  assert.equal(fullMonth.allowances.medical, 1250);
  assert.equal(fullMonth.allowances.special, 1250);
  assert.equal(fullMonth.grossSalary, 25000);
  assert.equal(fullMonth.netSalary, 25000);

  const lopMonth = buildPayroll({
    user: { _id: userId, baseSalary: 30000, name: 'LOP User' },
    monthStr: '2026-04',
    year: 2026,
    monthIndex: 4,
    monthStart: new Date('2026-04-01T00:00:00Z'),
    monthEnd: new Date('2026-04-30T23:59:59Z'),
    applyApprovedLeaves: true,
    userLeaves: [
      {
        leaveType: 'Sick Leave',
        startDate: new Date('2026-04-10T00:00:00Z'),
        endDate: new Date('2026-04-12T00:00:00Z'),
        createdAt: new Date('2026-04-09T00:00:00Z'),
      },
    ],
  });

  assert.equal(lopMonth.attendance.lopDays, 3);
  assert.equal(lopMonth.prorateFactor, 0.9);
  assert.equal(lopMonth.grossSalary, 27000);
  assert.equal(lopMonth.baseSalary, 13500);
  assert.equal(lopMonth.netSalary, 27000);
});
