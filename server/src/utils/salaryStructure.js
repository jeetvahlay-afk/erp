const DEFAULT_MONTHLY_CTC = 25000;
const DEFAULT_SALARY_DAYS = 30;

const CTC_FIELD_PRECEDENCE = [
  'baseSalary',
  'joiningSalary',
  'salaryOffer',
  'salary',
  'ctc',
  'monthlyCtc',
  'offeredSalary',
  'monthlySalary',
];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const toFinitePositive = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
};

const toFiniteNonNegative = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
};

/**
 * Resolves an employee's CTC baseline following precedence rules:
 * 1. Explicit override passed for the calculation (including 0)
 * 2. Saved SalaryStructure monthlyCtc (including explicit 0 if saved)
 * 3. First positive value among the 8 employee/candidate CTC fields
 * 4. Previously saved slip gross salary (when !hasExplicitSalary)
 * 5. Default monthly CTC fallback (25000)
 */
const resolveEmployeeCtc = ({
  employee = {},
  candidate = null,
  structure = null,
  latestSlip = null,
  customCtc = undefined,
} = {}) => {
  const customNum = toFiniteNonNegative(customCtc);
  if (customNum !== null) {
    return { ctc: round2(customNum), ctcSource: 'custom', hasExplicitSalary: true };
  }

  if (structure && structure._id) {
    const structCtc = toFiniteNonNegative(structure.monthlyCtc);
    if (structCtc !== null) {
      return { ctc: round2(structCtc), ctcSource: 'structure', hasExplicitSalary: true };
    }
    const structCompSum = round2(
      Number(structure.baseSalary || 0)
      + Number(structure.da || 0)
      + Number(structure.hra || 0)
      + Number(structure.conveyance || 0)
      + Number(structure.medical || 0)
      + Number(structure.special || 0)
    );
    if (structCompSum > 0) {
      return { ctc: structCompSum, ctcSource: 'structure', hasExplicitSalary: true };
    }
  }

  for (const field of CTC_FIELD_PRECEDENCE) {
    const empVal = toFinitePositive(employee?.[field]);
    if (empVal !== null) {
      return { ctc: round2(empVal), ctcSource: field, hasExplicitSalary: true };
    }
    if (candidate) {
      const candVal = toFinitePositive(candidate?.[field]);
      if (candVal !== null) {
        return { ctc: round2(candVal), ctcSource: `candidate.${field}`, hasExplicitSalary: true };
      }
    }
  }

  if (latestSlip) {
    const slipAllowances = latestSlip.allowances || {};
    const slipGross = toFinitePositive(latestSlip.grossSalary) ?? toFinitePositive(
      Number(latestSlip.baseSalary || 0)
      + Number(slipAllowances.da || 0)
      + Number(slipAllowances.housing || 0)
      + Number(slipAllowances.conveyance || 0)
      + Number(slipAllowances.medical || 0)
      + Number(slipAllowances.special || 0)
    );
    if (slipGross !== null) {
      return { ctc: round2(slipGross), ctcSource: 'slip', hasExplicitSalary: false };
    }
  }

  return { ctc: DEFAULT_MONTHLY_CTC, ctcSource: 'default_25000', hasExplicitSalary: false };
};

/**
 * Splits a Monthly or Annual CTC into the 6 fixed-percentage components totaling 100%:
 * Basic 50%, DA 10%, HRA 20%, Conveyance 10%, Medical 5%, Night/Special 5%.
 */
const calcFromCtc = (ctc, ctcType = 'monthly') => {
  const clean = Math.max(0, Number(ctc) || 0);
  const gross = ctcType === 'annual' ? round2(clean / 12) : round2(clean);
  const basic = round2(gross * 0.5);
  const da = round2(gross * 0.1);
  const hra = round2(gross * 0.2);
  const conveyance = round2(gross * 0.1);
  const medical = round2(gross * 0.05);
  const special = round2(gross * 0.05);

  return {
    ctcType: ctcType === 'annual' ? 'annual' : 'monthly',
    gross: round2(basic + da + hra + conveyance + medical + special),
    basic,
    da,
    hra,
    conveyance,
    medical,
    special,
  };
};

const getDaysInMonth = (year, monthIndex) => {
  const y = Number(year) || new Date().getFullYear();
  const m = Number.isFinite(Number(monthIndex)) ? Number(monthIndex) : new Date().getMonth();
  return new Date(y, m + 1, 0).getDate();
};

/**
 * Calculates full salary slip figures:
 * - Earnings proration: paidDays = max(0, salaryDays - lopDays),
 *   prorateFactor = lopDays > 0 ? min(1, paidDays / effectiveSalaryDays) : 1
 * - Statutory deductions total: PF + PT + TDS
 * - Advance deduction applied separately after statutory deductions
 * - Net pay floored at 0
 */
const calculateSalarySlip = ({
  ctc = 0,
  ctcType = 'monthly',
  baseComponents = null,
  year = new Date().getFullYear(),
  monthIndex = new Date().getMonth(),
  salaryDays = DEFAULT_SALARY_DAYS,
  presentDays = undefined,
  leavesTaken = 0,
  allowedLeaves = 0,
  lopDays = 0,
  pf = 0,
  pt = 0,
  tds = 0,
  advance = 0,
  isAlreadyProrated = false,
} = {}) => {
  const daysInMonth = getDaysInMonth(year, monthIndex);
  const safeSalaryDays = Math.max(0, Number(salaryDays ?? DEFAULT_SALARY_DAYS) || 0);
  const safeLop = Math.max(0, Number(lopDays ?? 0) || 0);
  const safeLeaves = Math.max(0, Number(leavesTaken ?? 0) || 0);
  const safeAllowed = Math.max(0, Number(allowedLeaves ?? 0) || 0);
  const paidDays = Math.max(0, safeSalaryDays - safeLop);
  const safePresent = presentDays !== undefined && presentDays !== null
    ? Math.max(0, Number(presentDays) || 0)
    : paidDays;

  const comp = baseComponents
    ? {
        basic: round2(Math.max(0, Number(baseComponents.basic ?? baseComponents.baseSalary ?? 0) || 0)),
        da: round2(Math.max(0, Number(baseComponents.da ?? 0) || 0)),
        hra: round2(Math.max(0, Number(baseComponents.hra ?? baseComponents.housing ?? 0) || 0)),
        conveyance: round2(Math.max(0, Number(baseComponents.conveyance ?? 0) || 0)),
        medical: round2(Math.max(0, Number(baseComponents.medical ?? 0) || 0)),
        special: round2(Math.max(0, Number(baseComponents.special ?? 0) || 0)),
      }
    : calcFromCtc(ctc, ctcType);

  const compGross = round2(comp.basic + comp.da + comp.hra + comp.conveyance + comp.medical + comp.special);

  const denom = safeSalaryDays > 0 ? safeSalaryDays : daysInMonth;
  const prorateFactor = isAlreadyProrated
    ? 1
    : safeLop > 0 && denom > 0
      ? Math.min(1, Math.max(0, paidDays / denom))
      : 1;

  const payable = {
    basic: round2(comp.basic * prorateFactor),
    da: round2(comp.da * prorateFactor),
    hra: round2(comp.hra * prorateFactor),
    conveyance: round2(comp.conveyance * prorateFactor),
    medical: round2(comp.medical * prorateFactor),
    special: round2(comp.special * prorateFactor),
  };

  const totalGross = round2(
    payable.basic + payable.da + payable.hra + payable.conveyance + payable.medical + payable.special
  );

  const ded = {
    pf: round2(Math.max(0, Number(pf) || 0)),
    pt: round2(Math.max(0, Number(pt) || 0)),
    tds: round2(Math.max(0, Number(tds) || 0)),
  };

  const totalDed = round2(ded.pf + ded.pt + ded.tds);
  const adv = round2(Math.max(0, Number(advance) || 0));
  const displayedTotalDeductions = round2(totalDed + adv);
  const salaryAfterDed = round2(totalGross - totalDed);
  const netPay = Math.max(0, round2(salaryAfterDed - adv));

  return {
    daysInMonth,
    paidDays,
    prorateFactor,
    attendance: {
      salaryDays: safeSalaryDays,
      presentDays: safePresent,
      leavesTaken: safeLeaves,
      allowedLeaves: safeAllowed,
      lopDays: safeLop,
    },
    baseline: {
      ...comp,
      gross: compGross,
    },
    payable,
    totalGross,
    ded,
    totalDed,
    advance: adv,
    displayedTotalDeductions,
    salaryAfterDed,
    netPay,
  };
};

const numberToWordsIndian = (num) => {
  let n = Math.round(Number(num) || 0);
  if (n <= 0) return 'Zero';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigit = (v) => (v < 20 ? ones[v] : tens[Math.floor(v / 10)] + (v % 10 ? ` ${ones[v % 10]}` : ''));
  const threeDigit = (v) => (v < 100 ? twoDigit(v) : `${ones[Math.floor(v / 100)]} Hundred${v % 100 ? ` ${twoDigit(v % 100)}` : ''}`);

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  const parts = [];
  if (crore) parts.push(`${threeDigit(crore)} Crore`);
  if (lakh) parts.push(`${threeDigit(lakh)} Lakh`);
  if (thousand) parts.push(`${threeDigit(thousand)} Thousand`);
  if (n) parts.push(threeDigit(n));
  return parts.join(' ');
};

module.exports = {
  DEFAULT_MONTHLY_CTC,
  DEFAULT_SALARY_DAYS,
  CTC_FIELD_PRECEDENCE,
  round2,
  resolveEmployeeCtc,
  calcFromCtc,
  getDaysInMonth,
  calculateSalarySlip,
  numberToWordsIndian,
};
