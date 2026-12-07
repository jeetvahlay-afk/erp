import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Download,
  Loader2,
  Upload,
} from 'lucide-react';
import api, { getApiError } from '../../lib/api';
import { feedback } from '../../lib/feedback';
import {
  SECTION_DEFAULT_STATUS,
  downloadCandidateImportTemplate,
  mapCandidateImportRows,
  parseSpreadsheetFile,
} from '../../utils/spreadsheetImport';
import { Modal } from '../ui/EnterpriseUI';

const STATUS_OPTIONS_BY_SECTION = {
  daily: ['New candidates info', 'Interview Scheduled', 'Rescheduled', 'No Response'],
  assessment: ['Pending', 'Running', 'Red', 'Yellow', 'Green'],
  interview: ['1st Round', '2nd Round', 'Selected', 'Rejected'],
  agreements: ['Selected'],
};

const CandidateImportModal = ({
  isOpen,
  mode = 'csv',
  sectionKey = 'daily',
  activeTab = '',
  onClose,
  onImported,
}) => {
  const importMode = mode === 'excel' ? 'excel' : 'csv';
  const [defaultStatus, setDefaultStatus] = useState('');
  const [defaultBranch, setDefaultBranch] = useState('Ahmedabad');
  const [fileName, setFileName] = useState('');
  const [rawRows, setRawRows] = useState([]);
  const [parsedRows, setParsedRows] = useState([]);
  const [parseError, setParseError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const options = STATUS_OPTIONS_BY_SECTION[sectionKey] || ['New candidates info'];
    const preferred = options.includes(activeTab)
      ? activeTab
      : SECTION_DEFAULT_STATUS[sectionKey] || options[0];
    setDefaultStatus(preferred);
    setDefaultBranch('Ahmedabad');
    setFileName('');
    setRawRows([]);
    setParsedRows([]);
    setParseError('');
  }, [isOpen, mode, sectionKey, activeTab]);

  useEffect(() => {
    if (!isOpen || rawRows.length === 0) return;
    setParsedRows(mapCandidateImportRows(rawRows, { defaultStatus, defaultBranch }));
  }, [isOpen, rawRows, defaultStatus, defaultBranch]);

  if (!isOpen) return null;

  const validRows = parsedRows.filter((r) => r._valid);
  const invalidRows = parsedRows.filter((r) => !r._valid);
  const statusOptions = STATUS_OPTIONS_BY_SECTION[sectionKey] || ['New candidates info'];

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setParsing(true);
    setParseError('');
    setFileName(file.name);
    try {
      const { rows } = await parseSpreadsheetFile(file, importMode);
      if (!rows.length) {
        setRawRows([]);
        setParsedRows([]);
        setParseError('No candidate rows found in the selected file.');
        return;
      }
      setRawRows(rows);
      setParsedRows(mapCandidateImportRows(rows, { defaultStatus, defaultBranch }));
    } catch (err) {
      setRawRows([]);
      setParsedRows([]);
      setParseError(err?.message || 'Unable to parse spreadsheet file.');
    } finally {
      setParsing(false);
    }
  };

  const handleImportSubmit = async () => {
    if (validRows.length === 0) {
      setParseError('No valid rows ready to import.');
      return;
    }

    setImporting(true);
    setParseError('');
    try {
      const cleanPayload = validRows.map(({ _errors, _valid, ...rest }) => rest);
      const { data } = await api.post('/api/interviews/bulk-import', {
        section: sectionKey,
        defaultStatus,
        rows: cleanPayload,
      });

      const importedCount = Number(data?.importedCount || 0);
      const skippedCount = Number(data?.skippedCount || 0);
      const failedCount = Number(data?.failedCount || 0);

      if (importedCount > 0) {
        const extra = [];
        if (skippedCount > 0) extra.push(`${skippedCount} duplicate skipped`);
        if (failedCount > 0) extra.push(`${failedCount} failed`);
        feedback.success(
          `Imported ${importedCount} candidate${importedCount === 1 ? '' : 's'}${extra.length ? ` (${extra.join(', ')})` : ''}.`
        );
      } else {
        feedback.info(
          skippedCount > 0
            ? `All ${skippedCount} row(s) already exist in the database.`
            : 'No candidates were imported.'
        );
      }

      onImported?.(data);
      onClose?.();
    } catch (err) {
      setParseError(getApiError(err, 'Failed to import candidates'));
    } finally {
      setImporting(false);
    }
  };

  const modal = (
    <Modal
      open={isOpen}
      size="lg"
      title={importMode === 'excel' ? 'Import Excel' : 'Import CSV'}
      onClose={() => !importing && onClose?.()}
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <button
            type="button"
            disabled={importing}
            onClick={() => onClose?.()}
            className="border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 rounded-xl px-4 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || parsing || validRows.length === 0}
            onClick={handleImportSubmit}
            style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl px-5 py-2 text-xs font-semibold shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            {importing ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Importing…</span>
              </>
            ) : (
              <span>
                {validRows.length > 0 ? `Import (${validRows.length})` : 'Import'}
              </span>
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
              Status
            </label>
            <select
              value={defaultStatus}
              onChange={(e) => setDefaultStatus(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition cursor-pointer"
            >
              {statusOptions.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
              Branch
            </label>
            <select
              value={defaultBranch}
              onChange={(e) => setDefaultBranch(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition cursor-pointer"
            >
              <option value="Ahmedabad">Ahmedabad</option>
              <option value="Vadodara">Vadodara</option>
            </select>
          </div>
        </div>

        <div>
          <label className="font-bold text-slate-800 dark:text-slate-200 block mb-1">
            {importMode === 'excel' ? 'Excel File' : 'CSV File'}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <label className="flex-1 flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer transition min-w-0">
              <span className={`truncate ${fileName ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-400'}`}>
                {parsing
                  ? 'Reading file…'
                  : fileName || (importMode === 'excel' ? 'Select .xlsx / .xls file' : 'Select .csv file')}
              </span>
              <Upload size={14} className="text-slate-400 shrink-0" />
              <input
                type="file"
                accept={importMode === 'excel' ? '.xlsx,.xls,.xml' : '.csv,text/csv'}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => downloadCandidateImportTemplate(sectionKey, importMode)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer shrink-0 transition"
            >
              <Download size={13} />
              <span>Sample File</span>
            </button>
          </div>
        </div>

        {parseError && (
          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
            <AlertCircle size={13} className="shrink-0" />
            <span>{parseError}</span>
          </p>
        )}

        {parsedRows.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-4 text-[11px] font-semibold">
              <span className="text-slate-700 dark:text-slate-200">
                Total: {parsedRows.length}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Valid: {validRows.length}
              </span>
              {invalidRows.length > 0 && (
                <span className="text-rose-600 dark:text-rose-400">
                  Invalid: {invalidRows.length}
                </span>
              )}
            </div>

            <div className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 uppercase font-bold sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5">#</th>
                    <th className="py-2 px-2.5">Name</th>
                    <th className="py-2 px-2.5">Phone</th>
                    <th className="py-2 px-2.5">Position</th>
                    <th className="py-2 px-2.5">Status</th>
                    <th className="py-2 px-2.5">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parsedRows.slice(0, 25).map((row) => (
                    <tr key={row.rowNumber} className={row._valid ? '' : 'bg-rose-50/40 dark:bg-rose-950/20'}>
                      <td className="py-1.5 px-2.5 text-slate-400">{row.rowNumber}</td>
                      <td className="py-1.5 px-2.5 font-semibold text-slate-800 dark:text-slate-100">
                        {row.candidateName || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 font-mono text-slate-600 dark:text-slate-300">
                        {row.phoneNumber || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                        {row.candidatePost}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                        {row.status}
                      </td>
                      <td className="py-1.5 px-2.5">
                        {row._valid ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Valid</span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400 font-medium">
                            {row._errors.join(', ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsedRows.length > 25 && (
              <p className="text-[11px] text-slate-400">
                Showing 25 of {parsedRows.length} rows
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

export default CandidateImportModal;
