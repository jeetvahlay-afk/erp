const REQUIRED_FIELDS_HINT = ['Candidate Name', 'Phone Number', 'Email', 'Applied Position', 'Department', 'Branch', 'Status', 'Score', 'Notes'];

const normalizeHeaderKey = (raw) =>
  String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const HEADER_ALIASES = {
  candidatename: 'candidateName',
  name: 'candidateName',
  fullname: 'candidateName',
  candidate: 'candidateName',
  phonenumber: 'phoneNumber',
  phone: 'phoneNumber',
  mobile: 'phoneNumber',
  mobilenumber: 'phoneNumber',
  contact: 'phoneNumber',
  contactnumber: 'phoneNumber',
  email: 'email',
  emailaddress: 'email',
  mail: 'email',
  candidatepost: 'candidatePost',
  post: 'candidatePost',
  appliedposition: 'candidatePost',
  position: 'candidatePost',
  positionappliedfor: 'candidatePost',
  role: 'candidatePost',
  designation: 'candidatePost',
  department: 'department',
  dept: 'department',
  branch: 'branch',
  location: 'branch',
  city: 'branch',
  status: 'status',
  stage: 'stage',
  candidatecode: 'candidateCode',
  candidateid: 'candidateCode',
  candidatereference: 'candidateReference',
  reference: 'reference',
  ref: 'reference',
  interviewscore: 'interviewScore',
  assessmentscore: 'assessmentScore',
  score: 'interviewScore',
  experience: 'experience',
  experiencetype: 'experienceType',
  candidatetype: 'candidateType',
  course: 'course',
  degree: 'course',
  college: 'college',
  university: 'college',
  address: 'address',
  gender: 'gender',
  maritalstatus: 'maritalStatus',
  comments: 'comments',
  remarks: 'remarks',
  notes: 'comments',
  feedback: 'comments',
  interviewdate: 'interviewDate',
  interviewtime: 'interviewTime',
  entrydate: 'entryDate',
};

export const SECTION_DEFAULT_STATUS = {
  daily: 'New candidates info',
  assessment: 'Pending',
  interview: '1st Round',
  agreements: 'Selected',
};

const stripBom = (text) => String(text || '').replace(/^\uFEFF/, '');

const normalizeRowMatrix = (matrix) => {
  const cleaned = matrix
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell !== ''));

  if (cleaned.length < 2) {
    return { headers: cleaned[0] || [], rows: [] };
  }

  const rawHeaders = cleaned[0];
  const headers = rawHeaders.map((h, idx) => h || `Column_${idx + 1}`);
  const rows = cleaned.slice(1).map((cells) => {
    const obj = {};
    headers.forEach((header, idx) => {
      obj[header] = cells[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
};

export const parseCsvText = (rawText) => {
  const text = stripBom(rawText);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return normalizeRowMatrix(rows);
};

const colRefToIndex = (ref) => {
  const letters = String(ref || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  if (!letters) return -1;
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
};

const parseXmlDocument = (xmlText) => {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(xmlText, 'application/xml');
  }
  return null;
};

const decodeXmlEntities = (str) =>
  String(str || '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'");

const parseSpreadsheetXmlRegex = (text) => {
  const rowMatches = text.match(/<Row\b[^>]*>[\s\S]*?<\/Row>/gi) || [];
  if (!rowMatches.length) return [];
  return rowMatches.map((rowXml) => {
    const cells = [];
    let cursor = 0;
    const cellRegex = /<Cell([^>]*)>([\s\S]*?)<\/Cell>/gi;
    let m;
    while ((m = cellRegex.exec(rowXml)) !== null) {
      const attrs = m[1] || '';
      const inner = m[2] || '';
      const idxMatch = attrs.match(/(?:ss:)?Index=["'](\d+)["']/i);
      if (idxMatch) cursor = Math.max(0, Number(idxMatch[1]) - 1);
      const dataMatch = inner.match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i);
      cells[cursor] = decodeXmlEntities((dataMatch ? dataMatch[1] : inner).replace(/<[^>]+>/g, ''));
      cursor += 1;
    }
    return cells;
  });
};

const parseXlsxXmlFallback = (sharedXml, sheetXml) => {
  const sharedStrings = [];
  if (sharedXml) {
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
    let siMatch;
    while ((siMatch = siRegex.exec(sharedXml)) !== null) {
      const tParts = [];
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
      let tm;
      while ((tm = tRegex.exec(siMatch[1])) !== null) {
        tParts.push(decodeXmlEntities(tm[1]));
      }
      sharedStrings.push(tParts.join(''));
    }
  }
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rMatch;
  while ((rMatch = rowRegex.exec(sheetXml)) !== null) {
    const cells = [];
    let fallbackCursor = 0;
    const cRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let cMatch;
    while ((cMatch = cRegex.exec(rMatch[1])) !== null) {
      const attrs = cMatch[1] || '';
      const inner = cMatch[2] || '';
      const refMatch = attrs.match(/\br=["']([^"']+)["']/i);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : fallbackCursor;
      const targetIdx = colIdx >= 0 ? colIdx : fallbackCursor;
      fallbackCursor = targetIdx + 1;
      const typeMatch = attrs.match(/\bt=["']([^"']+)["']/i);
      const type = typeMatch ? typeMatch[1] : '';
      const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
      let val = '';
      if (type === 's' && vMatch) {
        val = sharedStrings[Number(vMatch[1])] ?? '';
      } else if (type === 'inlineStr') {
        const tParts = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
        let tm;
        while ((tm = tRegex.exec(inner)) !== null) tParts.push(decodeXmlEntities(tm[1]));
        val = tParts.join('');
      } else if (type === 'b' && vMatch) {
        val = vMatch[1] === '1' ? 'TRUE' : 'FALSE';
      } else if (vMatch) {
        val = decodeXmlEntities(vMatch[1]);
      }
      cells[targetIdx] = val;
    }
    rows.push(cells);
  }
  return rows;
};

export const parseSpreadsheetXml = (rawText) => {
  const text = stripBom(rawText);
  const doc = parseXmlDocument(text);
  if (doc) {
    const rowNodes = Array.from(doc.getElementsByTagName('Row'));
    if (rowNodes.length > 0) {
      const matrix = rowNodes.map((rowNode) => {
        const cells = [];
        let cursor = 0;
        Array.from(rowNode.children).forEach((cellNode) => {
          if (cellNode.localName !== 'Cell') return;
          const explicitIdx = cellNode.getAttribute('ss:Index') || cellNode.getAttribute('Index');
          if (explicitIdx) {
            cursor = Math.max(0, Number(explicitIdx) - 1);
          }
          const dataNode = Array.from(cellNode.children).find((c) => c.localName === 'Data');
          cells[cursor] = (dataNode ? dataNode.textContent : cellNode.textContent) || '';
          cursor += 1;
        });
        return cells;
      });
      return normalizeRowMatrix(matrix);
    }
  } else {
    const fallbackMatrix = parseSpreadsheetXmlRegex(text);
    if (fallbackMatrix.length > 0) return normalizeRowMatrix(fallbackMatrix);
  }

  if (/<table[\s>]/i.test(text) && typeof DOMParser !== 'undefined') {
    const htmlDoc = new DOMParser().parseFromString(text, 'text/html');
    const trs = Array.from(htmlDoc.querySelectorAll('tr'));
    if (trs.length > 0) {
      const matrix = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((td) => td.textContent || '')
      );
      return normalizeRowMatrix(matrix);
    }
  }

  throw new Error('Could not find worksheet rows in this Excel XML file.');
};

export const parseXlsxBuffer = async (arrayBuffer) => {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(arrayBuffer);

  let sharedStrings = [];
  let ssXml = '';
  const sharedStringsFile = zip.file('xl/sharedStrings.xml');
  if (sharedStringsFile) {
    ssXml = await sharedStringsFile.async('string');
    const ssDoc = parseXmlDocument(ssXml);
    if (ssDoc) {
      sharedStrings = Array.from(ssDoc.getElementsByTagName('si')).map((si) => {
        const tNodes = Array.from(si.getElementsByTagName('t'));
        return tNodes.map((t) => t.textContent || '').join('');
      });
    }
  }

  let firstSheetPath = 'xl/worksheets/sheet1.xml';
  if (!zip.file(firstSheetPath)) {
    const sheetPaths = Object.keys(zip.files)
      .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort();
    if (sheetPaths.length === 0) {
      throw new Error('No worksheets found inside .xlsx workbook.');
    }
    firstSheetPath = sheetPaths[0];
  }

  const sheetXml = await zip.file(firstSheetPath).async('string');
  const sheetDoc = parseXmlDocument(sheetXml);
  if (!sheetDoc) {
    return normalizeRowMatrix(parseXlsxXmlFallback(ssXml, sheetXml));
  }

  const rowNodes = Array.from(sheetDoc.getElementsByTagName('row'));
  const matrix = rowNodes.map((rowNode) => {
    const cells = [];
    let fallbackCursor = 0;

    Array.from(rowNode.children).forEach((cell) => {
      if (cell.localName !== 'c') return;
      const ref = cell.getAttribute('r');
      const colIdx = ref ? colRefToIndex(ref) : fallbackCursor;
      const targetIdx = colIdx >= 0 ? colIdx : fallbackCursor;
      fallbackCursor = targetIdx + 1;

      const type = cell.getAttribute('t') || '';
      const vNode = Array.from(cell.children).find((c) => c.localName === 'v');
      const isNode = Array.from(cell.children).find((c) => c.localName === 'is');

      let value = '';
      if (type === 's' && vNode) {
        value = sharedStrings[Number(vNode.textContent)] ?? '';
      } else if (type === 'inlineStr' && isNode) {
        const tNodes = Array.from(isNode.getElementsByTagName('t'));
        value = tNodes.map((t) => t.textContent || '').join('');
      } else if (type === 'b' && vNode) {
        value = vNode.textContent === '1' ? 'TRUE' : 'FALSE';
      } else if (vNode) {
        value = vNode.textContent || '';
      }
      cells[targetIdx] = value;
    });

    return cells;
  });

  return normalizeRowMatrix(matrix);
};

export const parseSpreadsheetFile = async (file, expectedMode = 'csv') => {
  if (!file) throw new Error('Please choose a file to import.');
  const name = String(file.name || '').toLowerCase();

  if (expectedMode === 'csv' || name.endsWith('.csv')) {
    if (expectedMode === 'csv' && !name.endsWith('.csv')) {
      throw new Error('Please select a valid .csv file.');
    }
    const text = await file.text();
    return parseCsvText(text);
  }

  if (name.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    return parseXlsxBuffer(buf);
  }

  if (name.endsWith('.xml') || name.endsWith('.xls')) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf.slice(0, 8));
    const isOleBinary =
      bytes.length >= 4 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0;
    if (isOleBinary) {
      throw new Error('Legacy binary .xls format is not supported. Please save the workbook as .xlsx or .csv and upload again.');
    }
    const text = new TextDecoder('utf-8').decode(buf);
    if (/<Workbook[\s>]/i.test(text) || /<table[\s>]/i.test(text)) {
      return parseSpreadsheetXml(text);
    }
    return parseCsvText(text);
  }

  throw new Error('Please upload an Excel (.xlsx / .xls XML) or .csv file.');
};

export const mapCandidateImportRows = (rawRows = [], options = {}) => {
  const { defaultStatus = 'New candidates info', defaultBranch = 'Ahmedabad' } = options;

  return rawRows.map((raw, idx) => {
    const mapped = {};
    Object.entries(raw || {}).forEach(([header, val]) => {
      const alias = HEADER_ALIASES[normalizeHeaderKey(header)];
      if (!alias) return;
      const cleanVal = String(val ?? '').trim();
      if (cleanVal !== '') mapped[alias] = cleanVal;
    });

    const candidateName = (mapped.candidateName || '').trim();
    const phoneDigits = String(mapped.phoneNumber || '').replace(/\D/g, '');
    const email = (mapped.email || '').trim();
    const errors = [];

    if (candidateName.length < 2) errors.push('Name is required (min 2 chars)');
    if (phoneDigits.length < 7) errors.push('Valid phone number is required');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Invalid email format');

    const branchRaw = (mapped.branch || defaultBranch || 'Ahmedabad').trim();
    const normalizedBranch = /vadodara/i.test(branchRaw) ? 'Vadodara' : 'Ahmedabad';

    const record = {
      rowNumber: idx + 2,
      candidateName,
      phoneNumber: mapped.phoneNumber || '',
      email,
      candidatePost: mapped.candidatePost || 'Candidate',
      department: mapped.department || 'Technology',
      branch: normalizedBranch,
      status: mapped.status || defaultStatus,
      candidateCode: mapped.candidateCode || '',
      candidateReference: mapped.candidateReference || mapped.candidateCode || '',
      reference: mapped.reference || '',
      interviewScore: mapped.interviewScore || '',
      assessmentScore: mapped.assessmentScore || mapped.interviewScore || '',
      experience: mapped.experience || 'Fresher',
      experienceType: mapped.experienceType || 'Fresher',
      course: mapped.course || '',
      college: mapped.college || '',
      address: mapped.address || '',
      gender: mapped.gender || '',
      maritalStatus: mapped.maritalStatus || '',
      comments: mapped.comments || mapped.remarks || 'Imported via spreadsheet',
      remarks: mapped.remarks || mapped.comments || 'Imported via spreadsheet',
      interviewDate: mapped.interviewDate || '',
      interviewTime: mapped.interviewTime || '',
      entryDate: mapped.entryDate || '',
      _errors: errors,
      _valid: errors.length === 0,
    };

    return record;
  });
};

export const downloadCandidateImportTemplate = (sectionKey = 'daily', format = 'csv') => {
  const defaultStatus = SECTION_DEFAULT_STATUS[sectionKey] || 'New candidates info';
  const sampleRows = [
    {
      'Candidate Name': 'Aarav Patel',
      'Phone Number': '+91 9876543210',
      Email: 'aarav.patel@example.com',
      'Applied Position': 'Software Trainee',
      Department: 'Technology',
      Branch: 'Ahmedabad',
      Status: defaultStatus,
      Score: sectionKey === 'assessment' ? '24/30' : '',
      Notes: 'Referred via campus placement',
    },
  ];

  if (format === 'excel') {
    const keys = Object.keys(sampleRows[0]);
    const escapeXml = (value) =>
      String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
    const rowXml = (vals, header = false) =>
      `<Row>${vals.map((v) => `<Cell${header ? ' ss:StyleID="Header"' : ''}><Data ss:Type="String">${escapeXml(v)}</Data></Cell>`).join('')}</Row>`;
    const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#EDEFF5" ss:Pattern="Solid"/></Style></Styles>
 <Worksheet ss:Name="Candidates Template"><Table>
  ${rowXml(keys, true)}
  ${sampleRows.map((r) => rowXml(keys.map((k) => r[k]))).join('')}
 </Table></Worksheet>
</Workbook>`;
    const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `candidates-import-${sectionKey}-template.xls`;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }

  const keys = REQUIRED_FIELDS_HINT.filter((k) => k in sampleRows[0]);
  const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const csv = [keys.map(esc).join(','), ...sampleRows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `candidates-import-${sectionKey}-template.csv`;
  link.click();
  URL.revokeObjectURL(url);
};
