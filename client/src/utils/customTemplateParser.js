import { cleanWordHtml, cleanWordText, isHtmlContent, textToHtml } from '../constants/agreementTemplates';

export const ACCEPTED_TEMPLATE_EXTENSIONS = ['.docx', '.xlsx', '.xls', '.csv', '.html', '.htm', '.txt', '.md'];
export const TEMPLATE_FILE_ACCEPT = ACCEPTED_TEMPLATE_EXTENSIONS.join(',');

const escapeHtml = (value = '') =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const decodeXmlEntities = (str = '') =>
  String(str || '').replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (_, entity) => {
    if (entity === 'amp') return '&';
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return '';
  });

/**
 * Lightweight, environment-agnostic XML tree parser (works identically in browser & Node/Vitest).
 */
const parseXmlTree = (xml = '') => {
  const root = { name: '__root__', attrs: {}, children: [], text: '' };
  const stack = [root];
  const src = String(xml || '');
  let i = 0;
  const len = src.length;

  const parseAttrs = (attrText) => {
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = attrRegex.exec(attrText)) !== null) {
      attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
    }
    return attrs;
  };

  while (i < len) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      const tail = src.slice(i);
      if (tail) stack[stack.length - 1].children.push({ text: decodeXmlEntities(tail) });
      break;
    }

    if (lt > i) {
      const textChunk = src.slice(i, lt);
      if (textChunk) stack[stack.length - 1].children.push({ text: decodeXmlEntities(textChunk) });
    }

    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }

    if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt + 9);
      const cdata = end === -1 ? src.slice(lt + 9) : src.slice(lt + 9, end);
      stack[stack.length - 1].children.push({ text: cdata });
      i = end === -1 ? len : end + 3;
      continue;
    }

    if (src.startsWith('<?', lt)) {
      const end = src.indexOf('?>', lt + 2);
      i = end === -1 ? len : end + 2;
      continue;
    }

    if (src.startsWith('<!', lt)) {
      const end = src.indexOf('>', lt + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Find closing '>' while respecting quoted attribute values
    let j = lt + 1;
    let quote = null;
    while (j < len) {
      const ch = src[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j += 1;
    }

    const rawTag = src.slice(lt + 1, j).trim();
    i = j + 1;
    if (!rawTag) continue;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim();
      for (let s = stack.length - 1; s > 0; s -= 1) {
        if (stack[s].name === closeName) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTag.endsWith('/');
    const tagBody = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = tagBody.search(/\s/);
    const name = spaceIdx === -1 ? tagBody : tagBody.slice(0, spaceIdx);
    const attrText = spaceIdx === -1 ? '' : tagBody.slice(spaceIdx + 1);
    const node = { name, attrs: parseAttrs(attrText), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root;
};

const localName = (tag = '') => {
  const idx = String(tag).indexOf(':');
  return idx === -1 ? tag : tag.slice(idx + 1);
};

const findChild = (node, targetLocalName) =>
  (node?.children || []).find((c) => c.name && localName(c.name) === targetLocalName) || null;

const findChildren = (node, targetLocalName) =>
  (node?.children || []).filter((c) => c.name && localName(c.name) === targetLocalName);

const collectText = (node) => {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  return (node.children || []).map(collectText).join('');
};

const renderDocxRun = (runNode) => {
  const rPr = findChild(runNode, 'rPr');
  const bNode = findChild(rPr, 'b');
  const iNode = findChild(rPr, 'i');
  const uNode = findChild(rPr, 'u');
  const isBold = Boolean(bNode && bNode.attrs?.['w:val'] !== '0' && bNode.attrs?.val !== '0');
  const isItalic = Boolean(iNode && iNode.attrs?.['w:val'] !== '0' && iNode.attrs?.val !== '0');
  const isUnderline = Boolean(uNode && uNode.attrs?.['w:val'] !== 'none' && uNode.attrs?.val !== 'none');

  let content = '';
  for (const child of runNode.children || []) {
    if (!child.name) continue;
    const tag = localName(child.name);
    if (tag === 't' || tag === 'delText' || tag === 'instrText') {
      content += escapeHtml(cleanWordTextPreserveWhitespace(collectText(child)));
    } else if (tag === 'br' || tag === 'cr') {
      content += '<br>';
    } else if (tag === 'tab') {
      content += '&nbsp;&nbsp;&nbsp;&nbsp;';
    }
  }

  if (!content) return '';
  if (isUnderline) content = `<u>${content}</u>`;
  if (isItalic) content = `<em>${content}</em>`;
  if (isBold) content = `<strong>${content}</strong>`;
  return content;
};

const cleanWordTextPreserveWhitespace = (raw = '') =>
  String(raw || '')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\uF0B7\uF0A7\uF0A8\u2022\u25CF\u25AA\u25E6]/g, '-');

const renderDocxParagraph = (pNode) => {
  const pPr = findChild(pNode, 'pPr');
  const pStyle = findChild(pPr, 'pStyle');
  const styleVal = String(pStyle?.attrs?.['w:val'] || pStyle?.attrs?.val || '').toLowerCase();
  const isListItem = Boolean(findChild(pPr, 'numPr'));

  let inner = '';
  for (const child of pNode.children || []) {
    if (!child.name) continue;
    const tag = localName(child.name);
    if (tag === 'r') {
      inner += renderDocxRun(child);
    } else if (tag === 'hyperlink') {
      for (const subRun of findChildren(child, 'r')) {
        inner += renderDocxRun(subRun);
      }
    }
  }

  const trimmed = inner.trim();
  if (!trimmed) return { kind: 'empty', html: '' };
  if (isListItem) return { kind: 'li', html: `<li>${trimmed}</li>` };
  if (styleVal.includes('heading1') || styleVal === 'title') return { kind: 'h1', html: `<h1>${trimmed}</h1>` };
  if (styleVal.includes('heading2') || styleVal === 'subtitle') return { kind: 'h2', html: `<h2>${trimmed}</h2>` };
  if (styleVal.includes('heading3') || styleVal.includes('heading')) return { kind: 'h3', html: `<h3>${trimmed}</h3>` };
  return { kind: 'p', html: `<p>${trimmed}</p>` };
};

const renderDocxTable = (tblNode) => {
  const rows = findChildren(tblNode, 'tr');
  if (!rows.length) return '';
  const hasHeader = rows.length > 1;
  const rowsHtml = rows
    .map((tr, rIdx) => {
      const cells = findChildren(tr, 'tc');
      const tag = rIdx === 0 && hasHeader ? 'th' : 'td';
      const cellsHtml = cells
        .map((tc) => {
          const paras = findChildren(tc, 'p').map((p) => renderDocxParagraph(p).html).filter(Boolean);
          const cellInner = paras.length
            ? paras.map((p) => p.replace(/^<(?:p|h[1-3]|li)>|<\/(?:p|h[1-3]|li)>$/gi, '')).join('<br>')
            : '&nbsp;';
          return `<${tag} style="border: 1px solid #cbd5e1; padding: 6px 10px;${tag === 'th' ? ' background: #f8fafc; font-weight: bold; text-align: left;' : ''}">${cellInner}</${tag}>`;
        })
        .join('');
      return `<tr>${cellsHtml}</tr>`;
    })
    .join('');

  return `<table style="width: 100%; border-collapse: collapse; margin: 12px 0;"><tbody>${rowsHtml}</tbody></table>`;
};

export const parseDocxXmlToHtml = (docXml) => {
  const tree = parseXmlTree(docXml);
  const documentNode = findChild(tree, 'document') || tree;
  const bodyNode = findChild(documentNode, 'body') || documentNode;

  const blocks = [];
  let pendingListItems = [];
  const flushList = () => {
    if (pendingListItems.length > 0) {
      blocks.push(`<ul>\n${pendingListItems.join('\n')}\n</ul>`);
      pendingListItems = [];
    }
  };

  for (const child of bodyNode.children || []) {
    if (!child.name) continue;
    const tag = localName(child.name);
    if (tag === 'p') {
      const parsed = renderDocxParagraph(child);
      if (parsed.kind === 'li') {
        pendingListItems.push(`  ${parsed.html}`);
      } else {
        flushList();
        if (parsed.html) blocks.push(parsed.html);
      }
    } else if (tag === 'tbl') {
      flushList();
      const tblHtml = renderDocxTable(child);
      if (tblHtml) blocks.push(tblHtml);
    }
  }
  flushList();

  return blocks.join('\n\n').trim();
};

export const rowsToHtmlTable = (rows = [], title = '') => {
  const nonEmptyRows = rows.filter((row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''));
  if (!nonEmptyRows.length) return '';

  const maxCols = nonEmptyRows.reduce((max, row) => Math.max(max, row.length), 0);
  if (maxCols === 0) return '';

  // Special case: single-column text template exported in CSV/Excel -> render as paragraphs for easy editing
  if (maxCols === 1) {
    const lines = nonEmptyRows.map((row) => cleanWordText(String(row[0] ?? '')));
    const heading = title ? `<h3>${escapeHtml(title)}</h3>\n\n` : '';
    return `${heading}${textToHtml(lines.join('\n\n'))}`;
  }

  const useHeader = nonEmptyRows.length > 1;
  const headHtml = useHeader
    ? `<thead><tr>${Array.from({ length: maxCols }, (_, colIdx) => `<th style="border: 1px solid #cbd5e1; padding: 6px 10px; background: #f8fafc; font-weight: bold; text-align: left;">${escapeHtml(String(nonEmptyRows[0][colIdx] ?? '')) || '&nbsp;'}</th>`).join('')}</tr></thead>`
    : '';

  const bodyRows = useHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const bodyHtml = bodyRows
    .map(
      (row) =>
        `<tr>${Array.from({ length: maxCols }, (_, colIdx) => `<td style="border: 1px solid #cbd5e1; padding: 6px 10px;">${escapeHtml(String(row[colIdx] ?? '')) || '&nbsp;'}</td>`).join('')}</tr>`
    )
    .join('');

  const heading = title ? `<p><strong>${escapeHtml(title)}</strong></p>\n` : '';
  return `${heading}<table style="width: 100%; border-collapse: collapse; margin: 12px 0;">${headHtml}<tbody>${bodyHtml}</tbody></table>`;
};

export const parseCsvTextToRows = (csvText = '') => {
  const cleaned = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
};

const colRefToIndex = (ref = '') => {
  const letters = String(ref).replace(/[0-9]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
};

export const parseXlsxBufferToHtml = async (buffer) => {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const sharedStringsXml = await zip.file('xl/sharedStrings.xml')?.async('text');
  const sharedStrings = [];

  if (sharedStringsXml) {
    const ssTree = parseXmlTree(sharedStringsXml);
    const sstNode = findChild(ssTree, 'sst') || ssTree;
    for (const si of findChildren(sstNode, 'si')) {
      const directT = findChild(si, 't');
      if (directT) {
        sharedStrings.push(collectText(directT));
      } else {
        const runsText = findChildren(si, 'r')
          .map((r) => collectText(findChild(r, 't')))
          .join('');
        sharedStrings.push(runsText);
      }
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  if (!sheetPaths.length) {
    throw new Error('No worksheets found inside the .xlsx file.');
  }

  // Try to read sheet names from xl/workbook.xml
  const sheetNames = [];
  const wbXml = await zip.file('xl/workbook.xml')?.async('text');
  if (wbXml) {
    const wbTree = parseXmlTree(wbXml);
    const workbookNode = findChild(wbTree, 'workbook') || wbTree;
    const sheetsNode = findChild(workbookNode, 'sheets');
    for (const sNode of findChildren(sheetsNode, 'sheet')) {
      sheetNames.push(sNode.attrs?.name || '');
    }
  }

  const tablesHtml = [];
  for (let sIdx = 0; sIdx < sheetPaths.length; sIdx += 1) {
    const sheetXml = await zip.file(sheetPaths[sIdx]).async('text');
    const sheetTree = parseXmlTree(sheetXml);
    const wsNode = findChild(sheetTree, 'worksheet') || sheetTree;
    const sheetData = findChild(wsNode, 'sheetData');
    if (!sheetData) continue;

    const rows = [];
    for (const rowNode of findChildren(sheetData, 'row')) {
      const rowValues = [];
      for (const cellNode of findChildren(rowNode, 'c')) {
        const colIdx = cellNode.attrs?.r ? colRefToIndex(cellNode.attrs.r) : rowValues.length;
        const type = cellNode.attrs?.t || '';
        let val;

        if (type === 'inlineStr') {
          const isNode = findChild(cellNode, 'is');
          val = collectText(isNode);
        } else {
          const vNode = findChild(cellNode, 'v');
          const rawVal = collectText(vNode);
          if (type === 's') {
            const ssIdx = parseInt(rawVal, 10);
            val = Number.isFinite(ssIdx) ? (sharedStrings[ssIdx] ?? '') : '';
          } else if (type === 'b') {
            val = rawVal === '1' ? 'TRUE' : 'FALSE';
          } else {
            val = rawVal;
          }
        }
        rowValues[colIdx] = String(val ?? '').trim();
      }
      rows.push(rowValues);
    }

    const title = sheetPaths.length > 1 ? sheetNames[sIdx] || `Sheet ${sIdx + 1}` : '';
    const html = rowsToHtmlTable(rows, title);
    if (html) tablesHtml.push(html);
  }

  return tablesHtml.join('\n\n').trim();
};

const parseSpreadsheetMlToHtml = (xmlText) => {
  const tree = parseXmlTree(xmlText);
  const wb = findChild(tree, 'Workbook') || tree;
  const worksheets = findChildren(wb, 'Worksheet');
  const tables = [];

  for (let i = 0; i < worksheets.length; i += 1) {
    const ws = worksheets[i];
    const tableNode = findChild(ws, 'Table');
    if (!tableNode) continue;
    const rows = findChildren(tableNode, 'Row').map((rowNode) =>
      findChildren(rowNode, 'Cell').map((cellNode) => collectText(findChild(cellNode, 'Data') || cellNode).trim())
    );
    const title = worksheets.length > 1 ? ws.attrs?.['ss:Name'] || `Sheet ${i + 1}` : '';
    const html = rowsToHtmlTable(rows, title);
    if (html) tables.push(html);
  }
  return tables.join('\n\n').trim();
};

const isOle2BinaryHeader = (bytes) =>
  bytes.length >= 8
  && bytes[0] === 0xd0
  && bytes[1] === 0xcf
  && bytes[2] === 0x11
  && bytes[3] === 0xe0;

const toArrayBuffer = async (fileOrBuffer) => {
  if (fileOrBuffer instanceof ArrayBuffer) return fileOrBuffer;
  if (ArrayBuffer.isView(fileOrBuffer)) {
    return fileOrBuffer.buffer.slice(fileOrBuffer.byteOffset, fileOrBuffer.byteOffset + fileOrBuffer.byteLength);
  }
  if (typeof fileOrBuffer?.arrayBuffer === 'function') {
    return fileOrBuffer.arrayBuffer();
  }
  throw new Error('Unable to read template file contents.');
};

const toText = async (fileOrText) => {
  if (typeof fileOrText === 'string') return fileOrText;
  if (typeof fileOrText?.text === 'function') return fileOrText.text();
  const buf = await toArrayBuffer(fileOrText);
  return new TextDecoder('utf-8').decode(buf);
};

/**
 * Parses a custom template file (.docx, .xlsx, .xls XML/HTML, .csv, .html/.htm, .txt/.md)
 * into clean HTML suitable for the visual Agreement Studio editor.
 */
export async function parseCustomTemplateFile(file, overrideName = '') {
  const fileName = overrideName || file?.name || '';
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';

  if (ext === '.pdf' || ext === '.doc') {
    throw new Error(`Unsupported binary format "${ext}". Please convert or Save As .docx, .xlsx, .csv, .html, or .txt.`);
  }

  if (!ACCEPTED_TEMPLATE_EXTENSIONS.includes(ext)) {
    throw new Error(
      `Unsupported file format "${ext || 'unknown'}". Allowed formats: ${ACCEPTED_TEMPLATE_EXTENSIONS.join(', ')}`
    );
  }

  if (ext === '.docx') {
    const buffer = await toArrayBuffer(file);
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('text');
    if (!docXml) {
      throw new Error('Unable to read word/document.xml from this .docx file.');
    }
    const htmlContent = parseDocxXmlToHtml(docXml);
    if (!htmlContent) {
      throw new Error(`The Word file "${fileName}" appears to be empty.`);
    }
    return { htmlContent, fileName, formatLabel: 'Word (.docx)' };
  }

  if (ext === '.xlsx') {
    const buffer = await toArrayBuffer(file);
    const htmlContent = await parseXlsxBufferToHtml(buffer);
    if (!htmlContent) {
      throw new Error(`The Excel workbook "${fileName}" has no readable cell data.`);
    }
    return { htmlContent, fileName, formatLabel: 'Excel (.xlsx)' };
  }

  if (ext === '.xls') {
    const buffer = await toArrayBuffer(file);
    const bytes = new Uint8Array(buffer);
    if (isOle2BinaryHeader(bytes)) {
      throw new Error(
        'Legacy binary .xls (Excel 97-2003) files cannot be read directly in the browser. Please Save As .xlsx or .csv and re-upload.'
      );
    }
    const raw = new TextDecoder('utf-8').decode(bytes);
    let htmlContent = '';
    if (/<Workbook\b/i.test(raw)) {
      htmlContent = parseSpreadsheetMlToHtml(raw);
    } else if (isHtmlContent(raw)) {
      htmlContent = cleanWordHtml(raw);
    }
    if (!htmlContent) {
      throw new Error(`Unable to parse spreadsheet data from "${fileName}". Please Save As .xlsx or .csv.`);
    }
    return { htmlContent, fileName, formatLabel: 'Excel (.xls)' };
  }

  if (ext === '.csv') {
    const rawCsv = await toText(file);
    const rows = parseCsvTextToRows(rawCsv);
    const htmlContent = rowsToHtmlTable(rows);
    if (!htmlContent) {
      throw new Error(`The CSV file "${fileName}" has no non-empty rows.`);
    }
    return { htmlContent, fileName, formatLabel: 'CSV (.csv)' };
  }

  if (ext === '.html' || ext === '.htm') {
    const rawHtml = await toText(file);
    const cleaned = cleanWordHtml(rawHtml);
    if (!cleaned) {
      throw new Error(`The HTML file "${fileName}" contains no readable content.`);
    }
    return { htmlContent: cleaned, fileName, formatLabel: 'HTML' };
  }

  // .txt / .md
  const rawText = await toText(file);
  const cleanedText = cleanWordText(rawText);
  const htmlContent = textToHtml(cleanedText);
  if (!htmlContent) {
    throw new Error(`The text file "${fileName}" is empty.`);
  }
  return { htmlContent, fileName, formatLabel: 'Text' };
}
