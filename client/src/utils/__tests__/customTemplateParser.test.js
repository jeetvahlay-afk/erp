import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { parseCsvTextToRows, parseCustomTemplateFile } from '../customTemplateParser';

const makeMockFile = (name, data) => ({
  name,
  async arrayBuffer() {
    if (data instanceof ArrayBuffer) return data;
    if (ArrayBuffer.isView(data)) {
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    }
    return new TextEncoder().encode(String(data)).buffer;
  },
  async text() {
    if (typeof data === 'string') return data;
    return new TextDecoder().decode(data);
  },
});

describe('customTemplateParser', () => {
  it('parses .docx preserving headings, bold formatting, tables, breaks, and placeholders', async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
            <w:r><w:t>OFFER LETTER</w:t></w:r>
          </w:p>
          <w:p>
            <w:r><w:t xml:space="preserve">Dear </w:t></w:r>
            <w:r><w:rPr><w:b/></w:rPr><w:t>{{candidateName}}</w:t></w:r>
            <w:r><w:br/><w:t>Position: &lt;Job Title&gt;</w:t></w:r>
          </w:p>
          <w:tbl>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Component</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>Amount</w:t></w:r></w:p></w:tc>
            </w:tr>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Basic</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>15000</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
        </w:body>
      </w:document>`;

    const zip = new JSZip();
    zip.file('word/document.xml', docXml);
    const buffer = await zip.generateAsync({ type: 'uint8array' });

    const result = await parseCustomTemplateFile(makeMockFile('offer-letter.docx', buffer));
    expect(result.formatLabel).toBe('Word (.docx)');
    expect(result.htmlContent).toContain('<h1>OFFER LETTER</h1>');
    expect(result.htmlContent).toContain('<strong>{{candidateName}}</strong>');
    expect(result.htmlContent).toContain('<br>Position: &lt;Job Title&gt;');
    expect(result.htmlContent).toContain('<table');
    expect(result.htmlContent).toContain('<th');
    expect(result.htmlContent).toContain('15000');
  });

  it('parses .xlsx workbook sheets including sharedStrings and sparse cell columns', async () => {
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">
        <si><t>Component</t></si>
        <si><t>Monthly CTC</t></si>
        <si><t>Basic (50%)</t></si>
      </sst>`;

    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1">
            <c r="A1" t="s"><v>0</v></c>
            <c r="B1" t="s"><v>1</v></c>
          </row>
          <row r="2">
            <c r="A2" t="s"><v>2</v></c>
            <c r="B2"><v>15000</v></c>
          </row>
        </sheetData>
      </worksheet>`;

    const zip = new JSZip();
    zip.file('xl/sharedStrings.xml', sharedStringsXml);
    zip.file('xl/worksheets/sheet1.xml', sheetXml);
    const buffer = await zip.generateAsync({ type: 'uint8array' });

    const result = await parseCustomTemplateFile(makeMockFile('salary-template.xlsx', buffer));
    expect(result.formatLabel).toBe('Excel (.xlsx)');
    expect(result.htmlContent).toContain('<table');
    expect(result.htmlContent).toContain('Component');
    expect(result.htmlContent).toContain('Basic (50%)');
    expect(result.htmlContent).toContain('15000');
  });

  it('parses .csv with quoted commas and SpreadsheetML .xls XML files', async () => {
    const csv = 'Field,Value\n"Candidate Name","{{candidateName}}"\n"Location, Office","Ahmedabad"';
    expect(parseCsvTextToRows(csv)).toEqual([
      ['Field', 'Value'],
      ['Candidate Name', '{{candidateName}}'],
      ['Location, Office', 'Ahmedabad'],
    ]);

    const csvResult = await parseCustomTemplateFile(makeMockFile('offer.csv', csv));
    expect(csvResult.formatLabel).toBe('CSV (.csv)');
    expect(csvResult.htmlContent).toContain('{{candidateName}}');
    expect(csvResult.htmlContent).toContain('Location, Office');

    const xlsXml = `<?xml version="1.0"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
        <Worksheet ss:Name="Offer"><Table>
          <Row><Cell><Data ss:Type="String">Clause</Data></Cell><Cell><Data ss:Type="String">Details</Data></Cell></Row>
          <Row><Cell><Data ss:Type="String">Role</Data></Cell><Cell><Data ss:Type="String">{{jobTitle}}</Data></Cell></Row>
        </Table></Worksheet>
      </Workbook>`;
    const xlsResult = await parseCustomTemplateFile(makeMockFile('offer.xls', xlsXml));
    expect(xlsResult.formatLabel).toBe('Excel (.xls)');
    expect(xlsResult.htmlContent).toContain('{{jobTitle}}');
  });

  it('sanitizes full .html docs and preserves <Placeholder> brackets in plain .txt', async () => {
    const fullHtml = '<!DOCTYPE html><html><head><style>body{color:red}</style><script>alert(1)</script></head><body onload="bad()"><p onclick="bad()">Hello {{candidateName}}</p></body></html>';
    const htmlRes = await parseCustomTemplateFile(makeMockFile('agreement.html', fullHtml));
    expect(htmlRes.htmlContent).toBe('<p>Hello {{candidateName}}</p>');

    const txtWithAngles = 'Dear <Candidate Name>,\n\nWelcome to {{companyName}}.';
    const txtRes = await parseCustomTemplateFile(makeMockFile('welcome.txt', txtWithAngles));
    expect(txtRes.htmlContent).toContain('&lt;Candidate Name&gt;');
    expect(txtRes.htmlContent).toContain('{{companyName}}');
  });

  it('rejects unsupported binary .doc, .pdf, and legacy binary OLE2 .xls files cleanly', async () => {
    await expect(parseCustomTemplateFile(makeMockFile('old.doc', 'binary'))).rejects.toThrow(/Unsupported binary format/);
    await expect(parseCustomTemplateFile(makeMockFile('doc.pdf', '%PDF-1.4'))).rejects.toThrow(/Unsupported binary format/);
    const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(parseCustomTemplateFile(makeMockFile('legacy.xls', ole2))).rejects.toThrow(/Legacy binary \.xls/);
  });
});
