import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  mapCandidateImportRows,
  parseCsvText,
  parseSpreadsheetXml,
  parseXlsxBuffer,
} from '../spreadsheetImport';

describe('spreadsheetImport', () => {
  it('parses CSV with BOM, quoted commas, and maps candidate columns', () => {
    const csv = '\uFEFF"Candidate Name","Phone Number","Email","Applied Position","Branch"\n'
      + '"Aarav, Patel","+91 9876543210","aarav@example.com","Software Trainee","Vadodara"\n'
      + '"Bad","","bad-email","",""';

    const parsed = parseCsvText(csv);
    expect(parsed.rows).toHaveLength(2);

    const mapped = mapCandidateImportRows(parsed.rows, { defaultStatus: 'Pending' });
    expect(mapped[0]._valid).toBe(true);
    expect(mapped[0].candidateName).toBe('Aarav, Patel');
    expect(mapped[0].branch).toBe('Vadodara');
    expect(mapped[0].status).toBe('Pending');

    expect(mapped[1]._valid).toBe(false);
    expect(mapped[1]._errors.length).toBeGreaterThanOrEqual(2);
  });

  it('parses SpreadsheetML XML (.xls export format)', () => {
    const xml = `<?xml version="1.0"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
        <Worksheet ss:Name="Candidates"><Table>
          <Row><Cell><Data ss:Type="String">Candidate Name</Data></Cell><Cell><Data ss:Type="String">Phone</Data></Cell></Row>
          <Row><Cell><Data ss:Type="String">Priya Nair</Data></Cell><Cell><Data ss:Type="String">9876501234</Data></Cell></Row>
        </Table></Worksheet>
      </Workbook>`;

    const parsed = parseSpreadsheetXml(xml);
    expect(parsed.rows).toEqual([{ 'Candidate Name': 'Priya Nair', Phone: '9876501234' }]);
  });

  it('parses zipped .xlsx workbooks via JSZip', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/sharedStrings.xml',
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Candidate Name</t></si><si><t>Phone Number</t></si><si><t>Neha Shah</t></si></sst>'
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>9898989898</v></c></row></sheetData></worksheet>'
    );

    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const parsed = await parseXlsxBuffer(buf);
    expect(parsed.rows).toEqual([{ 'Candidate Name': 'Neha Shah', 'Phone Number': '9898989898' }]);
  });
});
