const path = require('path');
const sharp = require('sharp');
const JSZip = require('jszip');
const WordExtractor = require('word-extractor');
const { PDFDocument, PDFDict, PDFArray, PDFName, StandardFonts, rgb } = require('pdf-lib');
const AppError = require('./AppError');

const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.tif',
  '.tiff',
  '.avif',
  '.heic',
]);

const ALLOWED_TEXT_DOC_EXTENSIONS = new Set(['.doc', '.docx', '.txt', '.rtf']);
const ALLOWED_PDF_EXTENSIONS = new Set(['.pdf']);

const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  ...ALLOWED_PDF_EXTENSIONS,
  ...ALLOWED_TEXT_DOC_EXTENSIONS,
  ...ALLOWED_IMAGE_EXTENSIONS,
]);

const BLOCKED_MIME_TYPES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
  'application/x-sh',
  'application/x-msdownload',
  'application/x-executable',
  'application/xml',
  'text/xml',
  'application/vnd.ms-word.document.macroenabled.12',
]);

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
  'image/gif',
  'image/tiff',
  'image/avif',
  'image/heic',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/rtf',
  'text/rtf',
  'application/octet-stream',
]);

const DANGEROUS_PDF_KEYS = new Set([
  'JS',
  'JavaScript',
  'Launch',
  'RichMedia',
  'SubmitForm',
  'ImportData',
  'GoToE',
]);

const MAX_IMAGE_PIXELS = 50_000_000;
const MAX_PDF_OBJECTS = 25_000;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const PAGE_MARGIN = 44;

const isAllowedDocumentFile = (file) => {
  if (!file) return false;
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) return false;
  if (BLOCKED_MIME_TYPES.has(mime)) return false;
  if (mime && !ALLOWED_DOCUMENT_MIME_TYPES.has(mime)) return false;
  return true;
};

const normalizeSafeBaseName = (originalName, fallback = 'document') => {
  const base = path.basename(String(originalName || fallback), path.extname(String(originalName || '')));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
};

const normalizePdfFilename = (originalName, fallback = 'document') => {
  return `${normalizeSafeBaseName(originalName, fallback)}.pdf`;
};

const startsWithBytes = (buf, bytes, offset = 0) => {
  if (!buf || buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
};

const hasDangerousMarkupHeader = (buf) => {
  const head = buf
    .subarray(0, Math.min(buf.length, 512))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith('<!doctype')
    || head.startsWith('<html')
    || head.startsWith('<svg')
    || head.startsWith('<script')
    || head.startsWith('<?xml')
    || head.startsWith('<?php')
    || head.startsWith('#!')
  );
};

const detectImageSignature = (buf) => {
  if (startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWithBytes(buf, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') return 'gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (startsWithBytes(buf, [0x49, 0x49, 0x2a, 0x00]) || startsWithBytes(buf, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff';
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1'].includes(brand)) return brand;
  }
  return null;
};

const detectValidatedKind = async (buf, ext) => {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    throw new AppError('Uploaded file is empty', 400, 'EMPTY_FILE');
  }
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    throw new AppError('Only PDF, Word/text documents, and standard images are allowed', 400, 'INVALID_FILE_TYPE');
  }
  if (hasDangerousMarkupHeader(buf)) {
    throw new AppError('HTML, SVG, XML, and script files are not allowed for security reasons', 400, 'UNSAFE_FILE_CONTENT');
  }

  if (ext === '.pdf') {
    const headerIdx = buf.subarray(0, Math.min(buf.length, 1024)).indexOf('%PDF-');
    if (headerIdx === -1) {
      throw new AppError('File extension is .pdf, but contents are not a valid PDF document', 400, 'INVALID_FILE_SIGNATURE');
    }
    return 'pdf';
  }

  if (ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    const sig = detectImageSignature(buf);
    if (!sig) {
      throw new AppError('Uploaded image signature is invalid or unsupported', 400, 'INVALID_FILE_SIGNATURE');
    }
    return 'image';
  }

  if (ext === '.docx') {
    if (!startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) && !startsWithBytes(buf, [0x50, 0x4b, 0x05, 0x06])) {
      throw new AppError('File extension is .docx, but contents are not a valid Word document', 400, 'INVALID_FILE_SIGNATURE');
    }
    let zip;
    try {
      zip = await JSZip.loadAsync(buf);
    } catch {
      throw new AppError('Uploaded .docx document is corrupted or unreadable', 400, 'CORRUPT_FILE');
    }
    if (zip.file('word/vbaProject.bin')) {
      throw new AppError('Macro-enabled Word documents are not allowed for security reasons', 400, 'UNSAFE_FILE_CONTENT');
    }
    if (!zip.file('word/document.xml') || !zip.file('[Content_Types].xml')) {
      throw new AppError('Uploaded .docx file is missing required Word document structure', 400, 'INVALID_FILE_SIGNATURE');
    }
    return 'docx';
  }

  if (ext === '.doc') {
    if (!startsWithBytes(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
      throw new AppError('File extension is .doc, but contents are not a valid Word document', 400, 'INVALID_FILE_SIGNATURE');
    }
    return 'doc';
  }

  if (ext === '.rtf') {
    const head = buf.subarray(0, 16).toString('ascii').trimStart().toLowerCase();
    if (!head.startsWith('{\\rtf')) {
      throw new AppError('File extension is .rtf, but contents are not a valid RTF document', 400, 'INVALID_FILE_SIGNATURE');
    }
    return 'rtf';
  }

  if (ext === '.txt') {
    if (buf.includes(0x00)) {
      throw new AppError('Binary files cannot be uploaded as plain text documents', 400, 'INVALID_FILE_SIGNATURE');
    }
    if (startsWithBytes(buf, [0x4d, 0x5a]) || startsWithBytes(buf, [0x7f, 0x45, 0x4c, 0x46])) {
      throw new AppError('Executable files are not allowed', 400, 'UNSAFE_FILE_CONTENT');
    }
    return 'txt';
  }

  throw new AppError('Unsupported document format', 400, 'INVALID_FILE_TYPE');
};

const validateCleanPdfBuffer = async (buffer) => {
  let pdfDoc;
  try {
    pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new AppError('Uploaded PDF is corrupted or cannot be parsed safely', 400, 'CORRUPT_FILE');
  }

  if (pdfDoc.getPageCount() === 0) {
    throw new AppError('Uploaded PDF contains no pages', 400, 'CORRUPT_FILE');
  }

  if (pdfDoc.isEncrypted) {
    const rawText = buffer.toString('latin1');
    if (/\/(JavaScript|JS|Launch|RichMedia|SubmitForm|ImportData)\b/.test(rawText)) {
      throw new AppError('PDF files with active scripts or launch actions are not allowed', 400, 'UNSAFE_FILE_CONTENT');
    }
    return buffer;
  }

  const objects = pdfDoc.context.enumerateIndirectObjects();
  if (objects.length > MAX_PDF_OBJECTS) {
    throw new AppError('Uploaded PDF exceeds structural complexity limits', 400, 'CORRUPT_FILE');
  }

  const visited = new Set();
  const inspectPdfNode = (node) => {
    if (!node || visited.has(node)) return;
    if (node instanceof PDFName) {
      if (DANGEROUS_PDF_KEYS.has(node.decodeText())) {
        throw new AppError('PDF files containing embedded scripts or launch actions are not allowed', 400, 'UNSAFE_FILE_CONTENT');
      }
      return;
    }
    if (node instanceof PDFDict) {
      visited.add(node);
      for (const [key, value] of node.entries()) {
        const keyName = key instanceof PDFName ? key.decodeText() : '';
        if (DANGEROUS_PDF_KEYS.has(keyName)) {
          throw new AppError('PDF files containing embedded scripts or launch actions are not allowed', 400, 'UNSAFE_FILE_CONTENT');
        }
        inspectPdfNode(value);
      }
      return;
    }
    if (node instanceof PDFArray) {
      visited.add(node);
      for (let i = 0; i < node.size(); i += 1) {
        inspectPdfNode(node.get(i));
      }
    }
  };

  for (const [, obj] of objects) {
    inspectPdfNode(obj);
  }

  return buffer;
};

const sanitizeImageBuffer = async (buffer) => {
  try {
    const pipeline = sharp(buffer, {
      failOn: 'error',
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    });
    const metadata = await pipeline.metadata();
    if (!metadata?.width || !metadata?.height) {
      throw new AppError('Uploaded image has invalid dimensions', 400, 'CORRUPT_FILE');
    }
    if (metadata.format === 'svg') {
      throw new AppError('SVG images are not allowed for security reasons', 400, 'UNSAFE_FILE_CONTENT');
    }

    const rotated = pipeline.rotate();
    if (metadata.format === 'jpeg' && !metadata.hasAlpha) {
      const cleanBuffer = await rotated.jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
      return { buffer: cleanBuffer, format: 'jpeg', mimeType: 'image/jpeg', ext: '.jpg' };
    }

    const cleanBuffer = await rotated.png({ compressionLevel: 6 }).toBuffer();
    return { buffer: cleanBuffer, format: 'png', mimeType: 'image/png', ext: '.png' };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Uploaded image is corrupted or cannot be processed safely', 400, 'CORRUPT_FILE');
  }
};

const convertImageToPdfBuffer = async (buffer) => {
  const sanitized = await sanitizeImageBuffer(buffer);
  const pdfDoc = await PDFDocument.create();
  const embedded = sanitized.format === 'jpeg'
    ? await pdfDoc.embedJpg(sanitized.buffer)
    : await pdfDoc.embedPng(sanitized.buffer);

  const imgW = embedded.width;
  const imgH = embedded.height;
  const maxDim = Math.max(imgW, imgH);
  const minDim = Math.min(imgW, imgH);

  let scale = 1;
  if (maxDim > 1190) {
    scale = 1190 / maxDim;
  } else if (minDim < 320 && maxDim < 842) {
    scale = Math.min(595 / maxDim, 320 / minDim);
  }

  const pageWidth = Math.max(100, Math.round(imgW * scale * 100) / 100);
  const pageHeight = Math.max(100, Math.round(imgH * scale * 100) / 100);

  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: pageWidth,
    height: pageHeight,
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
};

const toWinAnsiSafe = (input) => {
  const normalized = String(input || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ')
    .replace(/\u00a0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[•●◦▪]/g, '*')
    .replace(/₹/g, 'Rs. ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ');

  let out = '';
  for (const ch of normalized) {
    const code = ch.codePointAt(0);
    if (ch === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += ch;
    } else if (code >= 0x00 && code < 0x20) {
      // Strip non-printable ASCII control characters
    } else {
      out += '?';
    }
  }
  return out;
};

const wrapParagraph = (text, font, fontSize, maxWidth) => {
  if (!text) return [''];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];

  const lines = [];
  let currentLine = '';

  const pushOversizedWord = (word) => {
    let chunk = '';
    for (const ch of word) {
      const next = chunk + ch;
      if (font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    return chunk;
  };

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      currentLine = candidate;
      continue;
    }
    if (currentLine) lines.push(currentLine);
    if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
      currentLine = pushOversizedWord(word);
    } else {
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
};

const renderTextToPdfBuffer = async (rawText, title = '') => {
  const safeText = toWinAnsiSafe(rawText).trim();
  if (!safeText) {
    throw new AppError('Uploaded document contains no readable text to convert', 400, 'EMPTY_FILE');
  }

  const pdfDoc = await PDFDocument.create();
  const bodyFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const titleFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const fontSize = 10.5;
  const lineHeight = 15;
  const maxTextWidth = A4_WIDTH - PAGE_MARGIN * 2;
  const paragraphs = safeText.split('\n');
  const wrappedLines = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      wrappedLines.push('');
    } else {
      wrappedLines.push(...wrapParagraph(trimmed, bodyFont, fontSize, maxTextWidth));
    }
  }

  let page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - PAGE_MARGIN;

  const cleanTitle = toWinAnsiSafe(title).trim();
  if (cleanTitle) {
    const titleLines = wrapParagraph(cleanTitle, titleFont, 12, maxTextWidth);
    for (const tLine of titleLines.slice(0, 2)) {
      page.drawText(tLine, {
        x: PAGE_MARGIN,
        y,
        size: 12,
        font: titleFont,
        color: rgb(0.08, 0.12, 0.2),
      });
      y -= 18;
    }
    y -= 6;
  }

  for (const line of wrappedLines) {
    if (y < PAGE_MARGIN + lineHeight) {
      page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - PAGE_MARGIN;
    }
    if (line) {
      page.drawText(line, {
        x: PAGE_MARGIN,
        y,
        size: fontSize,
        font: bodyFont,
        color: rgb(0.12, 0.15, 0.2),
      });
    }
    y -= lineHeight;
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
};

const extractRtfText = (buffer) => {
  const src = buffer.toString('latin1');
  const skipDestinations = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object',
    'header', 'footer', 'headerl', 'headerr', 'headerf',
    'footerl', 'footerr', 'footerf', 'footnote', 'fldinst',
    'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'xmlopen',
  ]);
  const stack = [];
  let skipDepth = 0;
  let output = '';
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') {
      stack.push(skipDepth);
      if (src[i + 1] === '\\' && src[i + 2] === '*') {
        skipDepth += 1;
      }
      i += 1;
      continue;
    }
    if (ch === '}') {
      const prevSkip = stack.pop();
      skipDepth = prevSkip ?? 0;
      i += 1;
      continue;
    }
    if (ch === '\\') {
      const next = src[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        if (skipDepth === 0) output += next;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = src.slice(i + 2, i + 4);
        const code = parseInt(hex, 16);
        if (skipDepth === 0 && Number.isFinite(code)) {
          output += String.fromCharCode(code);
        }
        i += 4;
        continue;
      }
      if (next === '~') {
        if (skipDepth === 0) output += ' ';
        i += 2;
        continue;
      }
      if (next === '\r' || next === '\n') {
        if (skipDepth === 0) output += '\n';
        i += 2;
        continue;
      }
      const match = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i));
      if (match) {
        const word = match[1];
        const param = match[2];
        if (skipDestinations.has(word)) {
          skipDepth += 1;
        } else if (skipDepth === 0) {
          if (word === 'par' || word === 'line') output += '\n';
          else if (word === 'tab') output += '\t';
          else if (word === 'u' && param !== undefined) {
            const code = Number(param);
            output += String.fromCodePoint(code < 0 ? code + 65536 : code);
          }
        }
        i += match[0].length;
        continue;
      }
      i += 2;
      continue;
    }
    if (skipDepth === 0 && ch !== '\r' && ch !== '\n') {
      output += ch;
    }
    i += 1;
  }

  return output;
};

const extractDocxXmlFallback = async (buffer) => {
  const zip = await JSZip.loadAsync(buffer);
  const xmlFile = zip.file('word/document.xml');
  if (!xmlFile) return '';
  const xml = await xmlFile.async('string');
  return xml
    .replace(/<w:p\b[^>]*>/gi, '\n')
    .replace(/<w:br\b[^>]*>/gi, '\n')
    .replace(/<w:tab\b[^>]*>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
};

const extractWordText = async (buffer, kind) => {
  try {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    const parts = [doc.getHeaders?.(), doc.getBody?.(), doc.getFooters?.()]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const joined = parts.join('\n\n').trim();
    if (joined) return joined;
  } catch (err) {
    if (kind === 'doc') {
      throw new AppError('Uploaded .doc file is corrupted or unreadable', 400, 'CORRUPT_FILE');
    }
  }

  if (kind === 'docx') {
    const fallback = await extractDocxXmlFallback(buffer);
    if (fallback.trim()) return fallback;
  }

  throw new AppError('No readable text found in document; please upload a PDF or image', 400, 'EMPTY_FILE');
};

const convertUploadedDocumentToPdf = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new AppError('Document file is required', 400, 'FILE_REQUIRED');
  }

  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const kind = await detectValidatedKind(file.buffer, ext);
  const baseTitle = normalizeSafeBaseName(file.originalname, 'Document');

  let pdfBuffer;
  if (kind === 'pdf') {
    pdfBuffer = await validateCleanPdfBuffer(file.buffer);
  } else if (kind === 'image') {
    pdfBuffer = await convertImageToPdfBuffer(file.buffer);
  } else if (kind === 'txt') {
    pdfBuffer = await renderTextToPdfBuffer(file.buffer.toString('utf8'), baseTitle);
  } else if (kind === 'rtf') {
    pdfBuffer = await renderTextToPdfBuffer(extractRtfText(file.buffer), baseTitle);
  } else if (kind === 'docx' || kind === 'doc') {
    const text = await extractWordText(file.buffer, kind);
    pdfBuffer = await renderTextToPdfBuffer(text, baseTitle);
  } else {
    throw new AppError('Unsupported document format', 400, 'INVALID_FILE_TYPE');
  }

  const convertedName = normalizePdfFilename(file.originalname, 'document');
  return {
    ...file,
    originalname: convertedName,
    mimetype: 'application/pdf',
    buffer: pdfBuffer,
    size: pdfBuffer.length,
    originalFormat: kind,
  };
};

module.exports = {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_TEXT_DOC_EXTENSIONS,
  ALLOWED_PDF_EXTENSIONS,
  ALLOWED_DOCUMENT_EXTENSIONS,
  DOCUMENT_ACCEPT_STRING: '.pdf,.doc,.docx,.txt,.rtf,.png,.jpg,.jpeg,.webp,.gif,.tif,.tiff,.avif,.heic',
  isAllowedDocumentFile,
  normalizePdfFilename,
  sanitizeImageBuffer,
  convertUploadedDocumentToPdf,
};
