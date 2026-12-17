export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const DEFAULT_LETTERHEAD = {
  companyName: 'VAHLAY CONSULTING',
  employerPan: 'AAXFV8943Q',
  regions: 'USA | CANADA | BHARAT',
  managerName: 'Mr. Harshad Prajapati',
  managerTitle: 'HR / Manager',
  email: 'info@vahlayconsulting.com',
  address: 'Ahmedabad, Gujarat, India',
  logoData: '/media/brand/vahlay-logo.jpg',
  signatureData: '',
  stampData: '',
};

export const DEFAULT_MONTHLY_CTC = 25000;
export const DEFAULT_SALARY_DAYS = 30;

export const CTC_FIELD_PRECEDENCE = [
  'baseSalary',
  'joiningSalary',
  'salaryOffer',
  'salary',
  'ctc',
  'monthlyCtc',
  'offeredSalary',
  'monthlySalary',
];

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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

export function resolveEmployeeCtc({
  employee = {},
  structure = null,
  latestSlip = null,
  customCtc = undefined,
} = {}) {
  const customNum = toFiniteNonNegative(customCtc);
  if (customNum !== null) {
    return { ctc: round2(customNum), ctcSource: 'custom', hasExplicitSalary: true };
  }

  if (structure && (structure._id || structure.explicitCtcSet)) {
    const structCtc = toFiniteNonNegative(structure.monthlyCtc);
    if (structCtc !== null) {
      return { ctc: round2(structCtc), ctcSource: 'structure', hasExplicitSalary: true };
    }
  }

  for (const field of CTC_FIELD_PRECEDENCE) {
    const val = toFinitePositive(employee?.[field]);
    if (val !== null) {
      return { ctc: round2(val), ctcSource: field, hasExplicitSalary: true };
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
}

export function calcFromCtc(ctc, ctcType = 'monthly') {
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
}

export function calculateSalarySlip({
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
} = {}) {
  const daysInMonth = new Date(Number(year), Number(monthIndex) + 1, 0).getDate();
  const safeSalaryDays = Math.max(0, Number(salaryDays ?? DEFAULT_SALARY_DAYS) || 0);
  const safeLop = Math.max(0, Number(lopDays ?? 0) || 0);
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

  const baselineGross = round2(comp.basic + comp.da + comp.hra + comp.conveyance + comp.medical + comp.special);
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
      leavesTaken: Math.max(0, Number(leavesTaken ?? 0) || 0),
      allowedLeaves: Math.max(0, Number(allowedLeaves ?? 0) || 0),
      lopDays: safeLop,
    },
    baseline: {
      ...comp,
      gross: baselineGross,
    },
    payable,
    totalGross,
    ded,
    totalDed,
    advance: adv,
    displayedTotalDeductions,
    salaryAfterDed,
    netPay,
    netWords: `${numberToWordsIndian(netPay)} Only`,
  };
}

export function numberToWordsIndian(num) {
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
}

export function numberToWordsInternational(num) {
  let n = Math.round(Number(num) || 0);
  if (n <= 0) return 'Zero';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const group = (v) => {
    let s = '';
    if (v >= 100) {
      s += `${ones[Math.floor(v / 100)]} Hundred `;
      v %= 100;
    }
    if (v >= 20) {
      s += tens[Math.floor(v / 10)] + (v % 10 ? ` ${ones[v % 10]}` : '');
    } else if (v > 0) {
      s += ones[v];
    }
    return s.trim();
  };

  const parts = [];
  const billions = Math.floor(n / 1000000000);
  n %= 1000000000;
  const millions = Math.floor(n / 1000000);
  n %= 1000000;
  const thousands = Math.floor(n / 1000);
  n %= 1000;
  if (billions) parts.push(`${group(billions)} Billion`);
  if (millions) parts.push(`${group(millions)} Million`);
  if (thousands) parts.push(`${group(thousands)} Thousand`);
  if (n) parts.push(group(n));
  return parts.join(' ');
}

export function getChequeWords(amountNum, wordsSystem = 'indian', noDecimals = false) {
  const num = Number(amountNum) || 0;
  if (num <= 0) return { line1: 'Zero', line2: '' };
  const intPart = Math.floor(num);
  const decPart = Math.round((num - intPart) * 100);
  const toWords = wordsSystem === 'international' ? numberToWordsInternational : numberToWordsIndian;
  let fullWords = toWords(intPart);
  if (!noDecimals && decPart > 0) {
    fullWords += ` and Paise ${toWords(decPart)}`;
  }
  fullWords += ' Only';

  const words = fullWords.split(' ');
  let line1 = '';
  let line2 = '';
  const maxLen = 42;
  for (let i = 0; i < words.length; i += 1) {
    const next = line1 ? `${line1} ${words[i]}` : words[i];
    if (next.length <= maxLen && !line2) {
      line1 = next;
    } else {
      line2 = line2 ? `${line2} ${words[i]}` : words[i];
    }
  }
  return { line1, line2 };
}

export const getTodayChequeDate = () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear());
  return `${day}${month}${year}`;
};

export const MAJOR_BANKS = [
  { id: 'sbi', name: 'State Bank of India (SBI)', offsets: { payeeX: 0, payeeY: 0, dateX: 0, dateY: 0, words1X: 0, words1Y: 0, words2X: 0, words2Y: 0, amountX: 0, amountY: 0, dateGap: 2.5 } },
  { id: 'hdfc', name: 'HDFC Bank', offsets: { payeeX: 2, payeeY: 1, dateX: 1, dateY: 0, words1X: 2, words1Y: 1, words2X: 2, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.8 } },
  { id: 'icici', name: 'ICICI Bank', offsets: { payeeX: 1, payeeY: 0, dateX: 2, dateY: -1, words1X: 1, words1Y: 0, words2X: 1, words2Y: 0, amountX: 1, amountY: 0, dateGap: 2.6 } },
  { id: 'pnb', name: 'Punjab National Bank (PNB)', offsets: { payeeX: 0, payeeY: 2, dateX: 0, dateY: 1, words1X: 0, words1Y: 2, words2X: 0, words2Y: 2, amountX: 0, amountY: 2, dateGap: 2.5 } },
  { id: 'bob', name: 'Bank of Baroda (BoB)', offsets: { payeeX: 1, payeeY: 1, dateX: 0, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.7 } },
  { id: 'axis', name: 'Axis Bank', offsets: { payeeX: 2, payeeY: 0, dateX: 1, dateY: 0, words1X: 2, words1Y: 0, words2X: 2, words2Y: 0, amountX: 2, amountY: 0, dateGap: 2.6 } },
  { id: 'kotak', name: 'Kotak Mahindra Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 2, dateY: 1, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.9 } },
  { id: 'union', name: 'Union Bank of India', offsets: { payeeX: 1, payeeY: 2, dateX: 0, dateY: 1, words1X: 1, words1Y: 2, words2X: 1, words2Y: 2, amountX: 1, amountY: 2, dateGap: 2.5 } },
  { id: 'boi', name: 'Bank of India (BOI)', offsets: { payeeX: 0, payeeY: 1, dateX: 1, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.5 } },
  { id: 'indusind', name: 'IndusInd Bank', offsets: { payeeX: 2, payeeY: 1, dateX: 2, dateY: 0, words1X: 2, words1Y: 1, words2X: 2, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.8 } },
  { id: 'canara', name: 'Canara Bank', offsets: { payeeX: 0, payeeY: 0, dateX: 0, dateY: 0, words1X: 0, words1Y: 0, words2X: 0, words2Y: 0, amountX: 0, amountY: 0, dateGap: 2.5 } },
  { id: 'cbi', name: 'Central Bank of India (CBI)', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 1, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.5 } },
  { id: 'idfc', name: 'IDFC FIRST Bank', offsets: { payeeX: 2, payeeY: 0, dateX: 1, dateY: 0, words1X: 2, words1Y: 0, words2X: 2, words2Y: 0, amountX: 1, amountY: 0, dateGap: 2.7 } },
  { id: 'yes', name: 'YES Bank', offsets: { payeeX: 1, payeeY: 0, dateX: 1, dateY: 0, words1X: 1, words1Y: 0, words2X: 1, words2Y: 0, amountX: 1, amountY: 0, dateGap: 2.6 } },
  { id: 'federal', name: 'Federal Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 1, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.6 } },
  { id: 'indian', name: 'Indian Bank', offsets: { payeeX: 0, payeeY: 2, dateX: 0, dateY: 1, words1X: 0, words1Y: 2, words2X: 0, words2Y: 2, amountX: 0, amountY: 2, dateGap: 2.5 } },
  { id: 'iob', name: 'Indian Overseas Bank (IOB)', offsets: { payeeX: 1, payeeY: 1, dateX: 0, dateY: 1, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.5 } },
  { id: 'uco', name: 'UCO Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 0, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.5 } },
  { id: 'mah', name: 'Bank of Maharashtra', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.5 } },
  { id: 'psb', name: 'Punjab & Sind Bank', offsets: { payeeX: 0, payeeY: 2, dateX: 0, dateY: 1, words1X: 0, words1Y: 2, words2X: 0, words2Y: 2, amountX: 0, amountY: 2, dateGap: 2.5 } },
  { id: 'rbl', name: 'RBL Bank', offsets: { payeeX: 2, payeeY: 1, dateX: 1, dateY: 0, words1X: 2, words1Y: 1, words2X: 2, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.7 } },
  { id: 'bandhan', name: 'Bandhan Bank', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.6 } },
  { id: 'sib', name: 'South Indian Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 0, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.5 } },
  { id: 'cub', name: 'City Union Bank', offsets: { payeeX: 1, payeeY: 1, dateX: 0, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.5 } },
  { id: 'kvb', name: 'Karur Vysya Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 1, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.6 } },
  { id: 'tmb', name: 'Tamilnad Mercantile Bank', offsets: { payeeX: 1, payeeY: 2, dateX: 0, dateY: 1, words1X: 1, words1Y: 2, words2X: 1, words2Y: 2, amountX: 1, amountY: 2, dateGap: 2.5 } },
  { id: 'jkb', name: 'Jammu & Kashmir Bank', offsets: { payeeX: 0, payeeY: 1, dateX: 0, dateY: 0, words1X: 0, words1Y: 1, words2X: 0, words2Y: 1, amountX: 0, amountY: 1, dateGap: 2.5 } },
  { id: 'karn', name: 'Karnataka Bank', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.6 } },
  { id: 'scb', name: 'Standard Chartered Bank India', offsets: { payeeX: 2, payeeY: 1, dateX: 2, dateY: 0, words1X: 2, words1Y: 1, words2X: 2, words2Y: 1, amountX: 2, amountY: 1, dateGap: 2.8 } },
  { id: 'hsbc', name: 'HSBC India', offsets: { payeeX: 2, payeeY: 0, dateX: 2, dateY: 0, words1X: 2, words1Y: 0, words2X: 2, words2Y: 0, amountX: 1, amountY: 0, dateGap: 2.8 } },
  { id: 'citi', name: 'Citibank India', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.7 } },
  { id: 'db', name: 'Deutsche Bank India', offsets: { payeeX: 2, payeeY: 1, dateX: 2, dateY: 0, words1X: 2, words1Y: 1, words2X: 2, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.8 } },
  { id: 'dbs', name: 'DBS Bank India', offsets: { payeeX: 2, payeeY: 0, dateX: 1, dateY: 0, words1X: 2, words1Y: 0, words2X: 2, words2Y: 0, amountX: 1, amountY: 0, dateGap: 2.7 } },
  { id: 'au', name: 'AU Small Finance Bank', offsets: { payeeX: 1, payeeY: 1, dateX: 1, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.6 } },
  { id: 'equitas', name: 'Equitas Small Finance Bank', offsets: { payeeX: 1, payeeY: 1, dateX: 0, dateY: 0, words1X: 1, words1Y: 1, words2X: 1, words2Y: 1, amountX: 1, amountY: 1, dateGap: 2.5 } },
];

export function parseCsvChequeRows(text, defaultCrossing = 'A/C PAYEE ONLY') {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line) => {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (aliases) => headers.findIndex((h) => aliases.includes(h));

  const payeeIdx = findCol(['payee name', 'name', 'payee']);
  const amountIdx = findCol(['amount', 'net pay', 'net salary']);
  const dateIdx = findCol(['date (ddmmyyyy)', 'date']);
  const crossingIdx = findCol(['crossing']);
  if (payeeIdx === -1) return [];

  return lines
    .slice(1)
    .map((line) => {
      const cols = splitLine(line);
      const payeeName = String(cols[payeeIdx] || '').trim();
      if (!payeeName) return null;
      const rawDate = dateIdx >= 0 ? String(cols[dateIdx] || '') : '';
      const cleanDate = rawDate.replace(/\D/g, '');
      return {
        payeeName,
        amount: amountIdx >= 0 ? Number(String(cols[amountIdx] || '0').replace(/[^0-9.]/g, '')) || 0 : 0,
        date: cleanDate.length >= 8 ? cleanDate.slice(-8) : getTodayChequeDate(),
        crossing: crossingIdx >= 0 && cols[crossingIdx] ? cols[crossingIdx] : defaultCrossing,
      };
    })
    .filter(Boolean);
}
