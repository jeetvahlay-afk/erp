const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const JSZip = require('jszip');
const { PDFDocument, PDFName } = require('pdf-lib');

const {
  isAllowedDocumentFile,
  convertUploadedDocumentToPdf,
} = require('../src/utils/documentSanitizer');

const createRasterBuffer = (format, width = 120, height = 80) =>
  sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 37, g: 99, b: 235, alpha: 1 },
    },
  })
    [format]()
    .toBuffer();

test('isAllowedDocumentFile accepts PDF, docs, and raster images while blocking SVG/HTML/JS/XLSX', () => {
  assert.equal(isAllowedDocumentFile({ originalname: 'cv.pdf', mimetype: 'application/pdf' }), true);
  assert.equal(isAllowedDocumentFile({ originalname: 'resume.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), true);
  assert.equal(isAllowedDocumentFile({ originalname: 'scan.png', mimetype: 'image/png' }), true);
  assert.equal(isAllowedDocumentFile({ originalname: 'photo.jpg', mimetype: 'image/jpeg' }), true);

  assert.equal(isAllowedDocumentFile({ originalname: 'xss.svg', mimetype: 'image/svg+xml' }), false);
  assert.equal(isAllowedDocumentFile({ originalname: 'page.html', mimetype: 'text/html' }), false);
  assert.equal(isAllowedDocumentFile({ originalname: 'payload.js', mimetype: 'application/javascript' }), false);
  assert.equal(isAllowedDocumentFile({ originalname: 'sheet.xlsx', mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), false);
});

test('converts PNG, JPEG, and WebP images to valid non-corrupt PDFs while stripping EXIF metadata', async () => {
  for (const [ext, format, mime] of [
    ['.png', 'png', 'image/png'],
    ['.jpg', 'jpeg', 'image/jpeg'],
    ['.webp', 'webp', 'image/webp'],
  ]) {
    const rawImg = await createRasterBuffer(format, 240, 120);
    const withExif = await sharp(rawImg)
      .withMetadata({ exif: { IFD0: { ImageDescription: '<script>alert(1)</script>' } } })
      [format]()
      .toBuffer();

    const converted = await convertUploadedDocumentToPdf({
      originalname: `aadhaar-front${ext}`,
      mimetype: mime,
      buffer: withExif,
      size: withExif.length,
    });

    assert.equal(converted.originalname, 'aadhaar-front.pdf');
    assert.equal(converted.mimetype, 'application/pdf');
    assert.equal(converted.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.equal(converted.buffer.includes('<script>alert(1)</script>'), false);

    const loaded = await PDFDocument.load(converted.buffer);
    assert.equal(loaded.getPageCount(), 1);
    const { width, height } = loaded.getPage(0).getSize();
    assert.ok(Math.abs(width / height - 2) < 0.05);
  }
});

test('converts TXT, RTF, and DOCX documents into valid readable PDFs without script execution', async () => {
  const txtBuf = Buffer.from('Candidate Resume\nSalary Expectation: ₹50,000 — Negotiable\n<script>alert(1)</script>', 'utf8');
  const txtPdf = await convertUploadedDocumentToPdf({
    originalname: 'resume.txt',
    mimetype: 'text/plain',
    buffer: txtBuf,
    size: txtBuf.length,
  });
  assert.equal(txtPdf.originalname, 'resume.pdf');
  assert.equal(txtPdf.mimetype, 'application/pdf');
  assert.equal((await PDFDocument.load(txtPdf.buffer)).getPageCount() >= 1, true);

  const rtfBuf = Buffer.from('{\\rtf1\\ansi{\\fonttbl\\f0 Helvetica;}Hello \\b World\\b0\\par Second line}', 'latin1');
  const rtfPdf = await convertUploadedDocumentToPdf({
    originalname: 'notes.rtf',
    mimetype: 'application/rtf',
    buffer: rtfBuf,
    size: rtfBuf.length,
  });
  assert.equal(rtfPdf.originalname, 'notes.pdf');
  assert.equal((await PDFDocument.load(rtfPdf.buffer)).getPageCount() >= 1, true);

  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Offer Acceptance Letter</w:t></w:r></w:p></w:body></w:document>');
  const docxBuf = await zip.generateAsync({ type: 'nodebuffer' });

  const docxPdf = await convertUploadedDocumentToPdf({
    originalname: 'offer.docx',
    mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docxBuf,
    size: docxBuf.length,
  });
  assert.equal(docxPdf.originalname, 'offer.pdf');
  assert.equal((await PDFDocument.load(docxPdf.buffer)).getPageCount() >= 1, true);
});

test('rejects spoofed extensions, SVG/HTML payloads, macro-enabled DOCX, corrupted files, and scripted PDFs', async () => {
  const htmlDisguisedAsPng = Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf8');
  await assert.rejects(
    convertUploadedDocumentToPdf({ originalname: 'fake.png', mimetype: 'image/png', buffer: htmlDisguisedAsPng }),
    { code: 'UNSAFE_FILE_CONTENT' }
  );

  const svgDisguisedAsPdf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
  await assert.rejects(
    convertUploadedDocumentToPdf({ originalname: 'fake.pdf', mimetype: 'application/pdf', buffer: svgDisguisedAsPdf }),
    { code: 'UNSAFE_FILE_CONTENT' }
  );

  const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  await assert.rejects(
    convertUploadedDocumentToPdf({ originalname: 'broken.png', mimetype: 'image/png', buffer: corruptPng }),
    { code: 'CORRUPT_FILE' }
  );

  const macroZip = new JSZip();
  macroZip.file('[Content_Types].xml', '<Types/>');
  macroZip.file('word/document.xml', '<w:document/>');
  macroZip.file('word/vbaProject.bin', Buffer.from('macro-bytes'));
  const macroDocx = await macroZip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(
    convertUploadedDocumentToPdf({ originalname: 'macro.docx', mimetype: 'application/octet-stream', buffer: macroDocx }),
    { code: 'UNSAFE_FILE_CONTENT' }
  );

  const scriptedPdfDoc = await PDFDocument.create();
  scriptedPdfDoc.addPage();
  const actionDict = scriptedPdfDoc.context.obj({
    S: PDFName.of('JavaScript'),
    JS: 'app.alert("xss")',
  });
  scriptedPdfDoc.catalog.set(PDFName.of('OpenAction'), actionDict);
  const scriptedPdfBytes = Buffer.from(await scriptedPdfDoc.save());

  await assert.rejects(
    convertUploadedDocumentToPdf({ originalname: 'evil.pdf', mimetype: 'application/pdf', buffer: scriptedPdfBytes }),
    { code: 'UNSAFE_FILE_CONTENT' }
  );
});
