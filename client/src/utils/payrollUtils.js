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
  logoData: '/vahlay-logo.jpg',
  signatureData: '',
  stampData: '',
};

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function calcFromCtc(monthlyCtc) {
  const gross = Math.max(0, round2(monthlyCtc));
  return {
    gross,
    basic: round2(gross * 0.5),
    da: round2(gross * 0.1),
    hra: round2(gross * 0.2),
    conveyance: round2(gross * 0.1),
    medical: round2(gross * 0.05),
    special: round2(gross * 0.05),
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
