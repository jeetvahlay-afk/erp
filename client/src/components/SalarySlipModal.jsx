import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  CreditCard,
  Download,
  FileText,
  Layers,
  Mail,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import api, { getApiError } from '../lib/api';
import { downloadCsv } from '../lib/export';
import { feedback } from '../lib/feedback';
import { Modal, ToolbarButton, formatCurrency } from './ui/EnterpriseUI';
import {
  DEFAULT_LETTERHEAD,
  MAJOR_BANKS,
  MONTH_NAMES,
  getChequeWords,
  getTodayChequeDate,
  numberToWordsIndian,
  parseCsvChequeRows,
  round2,
} from '../utils/payrollUtils';

export default function SalarySlipModal({
  open,
  onClose,
  employee,
  structure = {},
  employees = [],
  initialTab = 'slip',
  readOnly = false,
  onSaved,
}) {
  const now = new Date();
  const parsedPeriod = useMemo(() => {
    const mStr = structure?.month || employee?.month;
    if (mStr && typeof mStr === 'string' && mStr.includes('-')) {
      const [yStr, mPart] = mStr.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mPart, 10) - 1;
      if (!Number.isNaN(y) && !Number.isNaN(m) && m >= 0 && m <= 11) {
        return { month: m, year: y };
      }
    }
    return null;
  }, [structure?.month, employee?.month]);

  const [activeTab, setActiveTab] = useState(initialTab);
  const [letterhead, setLetterhead] = useState(DEFAULT_LETTERHEAD);
  const month = parsedPeriod ? parsedPeriod.month : now.getMonth();
  const year = parsedPeriod ? parsedPeriod.year : now.getFullYear();

  const empName = structure?.empNameOverride || employee?.name || '';
  const empDesignation = structure?.empDesignationOverride || employee?.designation || 'Staff';
  const empPan = structure?.empPan || employee?.pan || '';
  const salaryDays = structure?.attendance?.salaryDays ?? 30;
  const presentDays = structure?.attendance?.presentDays ?? 30;
  const leavesTaken = structure?.attendance?.leavesTaken ?? 0;
  const allowedLeaves = structure?.attendance?.allowedLeaves ?? 0;
  const lopDays = structure?.attendance?.lopDays ?? 0;
  const advance = structure?.advance ?? 0;

  // Save & email state
  const [savedRecordId, setSavedRecordId] = useState(structure?.payrollId || null);
  const [saving, setSaving] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Responsive preview scaling
  const slipRef = useRef(null);
  const slipWrapperRef = useRef(null);
  const [slipFitMobile, setSlipFitMobile] = useState(true);
  const [slipContainerWidth, setSlipContainerWidth] = useState(820);

  // Cheque writer state
  const [chequePayeeName, setChequePayeeName] = useState(employee?.name || '');
  const [chequeAmount, setChequeAmount] = useState('');
  const [chequeDate, setChequeDate] = useState(getTodayChequeDate());
  const [chequeNoDate, setChequeNoDate] = useState(false);
  const [chequeNoDecimals, setChequeNoDecimals] = useState(false);
  const [chequeAddSlash, setChequeAddSlash] = useState(true);
  const [chequeCrossing, setChequeCrossing] = useState('A/C PAYEE ONLY');
  const [chequeWordsSystem, setChequeWordsSystem] = useState('indian');
  const [chequeFont, setChequeFont] = useState('Arial, sans-serif');
  const [chequeGlobalZoom, setChequeGlobalZoom] = useState(100);
  const [chequeBold, setChequeBold] = useState(true);
  const [chequeUnderline, setChequeUnderline] = useState(false);
  const [chequeCancelledWatermark, setChequeCancelledWatermark] = useState(false);
  const [chequePrintMode, setChequePrintMode] = useState('text_only');
  const [chequeAlignTarget, setChequeAlignTarget] = useState('all');
  const [chequeOffsets, setChequeOffsets] = useState({
    allX: 0, allY: 0, payeeX: 0, payeeY: 0, dateX: 0, dateY: 0,
    words1X: 0, words1Y: 0, words2X: 0, words2Y: 0, amountX: 0, amountY: 0,
    crossingX: 0, crossingY: 0,
  });
  const [chequeTextZoom, setChequeTextZoom] = useState(100);
  const [chequeDateGap, setChequeDateGap] = useState(2.5);
  const [chequePresetCode, setChequePresetCode] = useState('');
  const [selectedBankId, setSelectedBankId] = useState('sbi');
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [bankSearchQuery, setBankSearchQuery] = useState('');
  const [chequeBatchList, setChequeBatchList] = useState([]);
  const [chequeBatchIndex, setChequeBatchIndex] = useState(0);
  const [chequeMobileFit, setChequeMobileFit] = useState(false);

  // Sync props when modal opens or employee changes
  useEffect(() => {
    if (!open) return;
    setActiveTab(readOnly ? 'slip' : initialTab);
    setSavedRecordId(structure?.payrollId || null);
  }, [open, employee?._id, initialTab, readOnly, structure?.payrollId]);

  // Load company letterhead configuration from backend
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    api
      .get('/api/payroll/letterhead')
      .then(({ data }) => {
        if (mounted && data) {
          setLetterhead({ ...DEFAULT_LETTERHEAD, ...data });
        }
      })
      .catch(() => {
        // fallback to defaults cleanly
      });
    return () => {
      mounted = false;
    };
  }, [open]);

  // Measure payslip wrapper width for narrow-screen auto-scale
  useEffect(() => {
    if (!open || activeTab !== 'slip') return undefined;
    const measure = () => {
      if (slipWrapperRef.current) {
        setSlipContainerWidth(slipWrapperRef.current.clientWidth);
      }
    };
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined' && slipWrapperRef.current) {
      ro = new ResizeObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.contentRect.width > 0) setSlipContainerWidth(entry.contentRect.width);
        });
      });
      ro.observe(slipWrapperRef.current);
    }
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      if (ro) ro.disconnect();
    };
  }, [open, activeTab]);

  const daysInSelectedMonth = useMemo(() => new Date(year, month + 1, 0).getDate(), [year, month]);

  const calculations = useMemo(() => {
    const sDays = Math.max(0, Number(salaryDays) || 0);
    const lop = Math.max(0, Number(lopDays) || 0);
    const paidDays = Math.max(0, sDays - lop);
    const factor = lop > 0 && daysInSelectedMonth > 0 ? paidDays / daysInSelectedMonth : 1;
    const enabledList = Array.isArray(structure.enabledFields) ? structure.enabledFields : null;
    const isEnabled = (key) => !enabledList || enabledList.includes(key);

    const basic = isEnabled('baseSalary') ? round2(Number(structure.baseSalary || 0) * factor) : 0;
    const da = isEnabled('da') ? round2(Number(structure.da || 0) * factor) : 0;
    const hra = isEnabled('hra') ? round2(Number(structure.hra || 0) * factor) : 0;
    const conveyance = (isEnabled('conveyance') || isEnabled('transportAllowance'))
      ? round2(
          (
            (isEnabled('conveyance') ? Number(structure.conveyance || 0) : 0)
            + (isEnabled('transportAllowance') ? Number(structure.transportAllowance || 0) : 0)
          ) * factor
        )
      : 0;
    const medical = isEnabled('medical') ? round2(Number(structure.medical || 0) * factor) : 0;
    const security = isEnabled('securityAllowance') ? round2(Number(structure.securityAllowance || 0) * factor) : 0;
    const special = (isEnabled('special') || isEnabled('otherAllowances'))
      ? round2(
          (
            (isEnabled('special') ? Number(structure.special || 0) : 0)
            + (isEnabled('otherAllowances') ? Number(structure.otherAllowances || 0) : 0)
          ) * factor
        )
      : 0;
    const bonus = round2(Number(structure.bonus || 0) * factor);

    const customEarnings = (Array.isArray(structure.customFields) ? structure.customFields : [])
      .filter((f) => f.category === 'earning' && f.enabled !== false)
      .map((f) => ({ key: f.key, label: f.label, amount: round2(Number(f.amount || 0) * factor) }));

    const earningRows = [
      ...(isEnabled('baseSalary') ? [['Basic Payment', basic]] : []),
      ...(isEnabled('da') ? [['Dearness Allowance (DA)', da]] : []),
      ...(isEnabled('hra') ? [['House Rent Allowance (HRA)', hra]] : []),
      ...((isEnabled('conveyance') || isEnabled('transportAllowance')) ? [['Conveyance / Transport', conveyance]] : []),
      ...(isEnabled('medical') ? [['Medical Allowance', medical]] : []),
      ...(isEnabled('securityAllowance') ? [['Security Allowance', security]] : []),
      ...((isEnabled('special') || isEnabled('otherAllowances')) ? [['Night / Special Allowance', special]] : []),
      ...(bonus > 0 ? [['Bonus / Encashment', bonus]] : []),
      ...customEarnings.map((f) => [f.label, f.amount]),
    ];

    const customEarnTotal = customEarnings.reduce((s, f) => s + f.amount, 0);
    const gross = round2(basic + da + hra + conveyance + medical + security + special + bonus + customEarnTotal);

    const pf = isEnabled('pfDeduction') ? round2(structure.pfDeduction || 0) : 0;
    const pt = isEnabled('ptDeduction') ? round2(structure.ptDeduction || 0) : 0;
    const tax = isEnabled('taxDeduction') ? round2(structure.taxDeduction || 0) : 0;
    const secDeposit = isEnabled('securityDeposit') ? round2(structure.securityDeposit || 0) : 0;
    const unpaidLeave = round2(structure.unpaidLeave || 0);
    const otherDeductions = isEnabled('otherDeductions') ? round2(structure.otherDeductions || 0) : 0;
    const adv = round2(advance || 0);

    const customDeductions = (Array.isArray(structure.customFields) ? structure.customFields : [])
      .filter((f) => f.category === 'deduction' && f.enabled !== false)
      .map((f) => ({ key: f.key, label: f.label, amount: round2(Number(f.amount || 0)) }));

    const deductionRows = [
      ...(isEnabled('pfDeduction') ? [['Contribution to PF', pf]] : []),
      ...(isEnabled('ptDeduction') ? [['Profession Tax (PT)', pt]] : []),
      ...(isEnabled('taxDeduction') ? [['TDS / Income Tax', tax]] : []),
      ...(isEnabled('securityDeposit') ? [['Security Deposit', secDeposit]] : []),
      ...(adv > 0 || !enabledList ? [['Salary Advance Adjusted', adv]] : []),
      ...((isEnabled('otherDeductions') || unpaidLeave > 0) ? [['Other Deductions', otherDeductions + unpaidLeave]] : []),
      ...customDeductions.map((f) => [f.label, f.amount]),
    ];

    const customDedTotal = customDeductions.reduce((s, f) => s + f.amount, 0);
    const totalDedWithoutAdvance = round2(pf + pt + tax + secDeposit + unpaidLeave + otherDeductions + customDedTotal);
    const totalDeductions = round2(totalDedWithoutAdvance + adv);
    const salaryAfterDed = round2(gross - totalDedWithoutAdvance);
    const netPay = Math.max(0, round2(salaryAfterDed - adv));
    const netWords = `${numberToWordsIndian(netPay)} Only`;

    return {
      basic,
      da,
      hra,
      conveyance,
      medical,
      security,
      special,
      bonus,
      gross,
      pf,
      pt,
      tax,
      secDeposit,
      unpaidLeave,
      otherDeductions,
      adv,
      earningRows,
      deductionRows,
      totalDedWithoutAdvance,
      totalDeductions,
      salaryAfterDed,
      netPay,
      netWords,
      paidDays,
    };
  }, [structure, salaryDays, lopDays, advance, daysInSelectedMonth]);

  // Seed default cheque payee/amount when switching to cheque tab if blank
  useEffect(() => {
    if (activeTab === 'cheque') {
      if (!chequePayeeName) setChequePayeeName(empName || employee?.name || '');
      if (!chequeAmount && calculations.netPay > 0) setChequeAmount(String(calculations.netPay));
    }
  }, [activeTab]);

  const monthIso = `${year}-${String(month + 1).padStart(2, '0')}`;

  const handleSaveSlip = async ({ silent = false } = {}) => {
    if (!employee?._id) {
      feedback.error('Select an employee before saving a salary slip.');
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        userId: employee._id,
        month: monthIso,
        baseSalary: calculations.basic,
        allowances: {
          bonus: calculations.bonus,
          da: calculations.da,
          housing: calculations.hra,
          conveyance: calculations.conveyance,
          transport: calculations.conveyance,
          medical: calculations.medical,
          security: calculations.security,
          special: calculations.special,
          other: calculations.special,
        },
        deductions: {
          tax: calculations.tax,
          pt: calculations.pt,
          pf: calculations.pf,
          securityDeposit: calculations.secDeposit,
          unpaidLeave: calculations.unpaidLeave,
          advance: calculations.adv,
          other: calculations.otherDeductions,
        },
        attendance: {
          salaryDays: Number(salaryDays) || 30,
          presentDays: Number(presentDays) || 0,
          leavesTaken: Number(leavesTaken) || 0,
          allowedLeaves: Number(allowedLeaves) || 0,
          lopDays: Number(lopDays) || 0,
        },
        empPan: empPan.trim().toUpperCase(),
        empNameOverride: empName.trim(),
        empDesignationOverride: empDesignation.trim(),
        netPayInWords: calculations.netWords,
        netSalary: calculations.netPay,
      };
      const { data } = await api.post('/api/payroll/slip', payload);
      setSavedRecordId(data._id);
      if (!silent) feedback.success(`Salary slip saved for ${MONTH_NAMES[month]} ${year}`);
      onSaved?.(data);
      return data;
    } catch (err) {
      if (!silent) feedback.error(getApiError(err, 'Unable to save salary slip'));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleEmailSlip = async () => {
    setSendingEmail(true);
    try {
      let idToEmail = savedRecordId;
      if (!idToEmail) {
        const saved = await handleSaveSlip({ silent: true });
        idToEmail = saved?._id;
      }
      if (!idToEmail) {
        feedback.error('Unable to save slip before emailing candidate.');
        return;
      }
      const { data } = await api.post(`/api/payroll/${idToEmail}/email`);
      feedback.success(`Salary slip emailed to ${data?.user?.email || employee?.email || 'employee'}`);
      onSaved?.(data);
    } catch (err) {
      feedback.error(getApiError(err, 'Unable to send salary slip email'));
    } finally {
      setSendingEmail(false);
    }
  };

  const handlePrintSlip = () => {
    if (!slipRef.current) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const styles = Array.from(document.querySelectorAll("link[rel='stylesheet'], style"))
      .map((tag) => tag.outerHTML)
      .join('\n');

    iframe.contentDocument.open();
    iframe.contentDocument.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Salary-Slip-${(empName || employee?.name || 'Employee').replace(/\s+/g, '-')}-${MONTH_NAMES[month]}-${year}</title>
          ${styles}
          <style>
            @page { size: A4 portrait; margin: 0; }
            *, *:before, *:after {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              box-sizing: border-box !important;
            }
            html, body {
              background: #ffffff !important;
              margin: 0 !important;
              padding: 0 !important;
              width: 210mm !important;
              height: 297mm !important;
              overflow: hidden !important;
            }
            #printable-payslip {
              width: 210mm !important;
              height: 297mm !important;
              box-shadow: none !important;
              border-radius: 0 !important;
              border: none !important;
            }
          </style>
        </head>
        <body>${slipRef.current.outerHTML}</body>
      </html>
    `);
    iframe.contentDocument.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1500);
    }, 350);
  };

  // Cheque Helpers
  const handleNudge = (dx, dy) => {
    setChequeOffsets((prev) => {
      if (chequeAlignTarget === 'all') {
        return {
          ...prev,
          allX: Number((prev.allX + dx).toFixed(1)),
          allY: Number((prev.allY + dy).toFixed(1)),
        };
      }
      const xKey = `${chequeAlignTarget}X`;
      const yKey = `${chequeAlignTarget}Y`;
      return {
        ...prev,
        [xKey]: Number(((prev[xKey] || 0) + dx).toFixed(1)),
        [yKey]: Number(((prev[yKey] || 0) + dy).toFixed(1)),
      };
    });
  };

  const handleResetAlignment = () => {
    setChequeOffsets({
      allX: 0, allY: 0, payeeX: 0, payeeY: 0, dateX: 0, dateY: 0,
      words1X: 0, words1Y: 0, words2X: 0, words2Y: 0, amountX: 0, amountY: 0,
      crossingX: 0, crossingY: 0,
    });
    setChequeTextZoom(100);
    setChequeDateGap(2.5);
    setChequeGlobalZoom(100);
    feedback.info('Cheque alignment reset to default');
  };

  const handleSelectBankPreset = (bank) => {
    setSelectedBankId(bank.id);
    setChequeOffsets((prev) => ({ ...prev, ...bank.offsets, allX: 0, allY: 0 }));
    if (bank.offsets.dateGap) setChequeDateGap(bank.offsets.dateGap);
    setIsBankModalOpen(false);
    feedback.success(`Loaded ${bank.name} layout. Test on plain paper before live print.`);
  };

  const buildPresetPayload = () => ({
    bankId: selectedBankId,
    crossing: chequeCrossing,
    wordsSys: chequeWordsSystem,
    font: chequeFont,
    zoom: chequeGlobalZoom,
    bold: chequeBold,
    underline: chequeUnderline,
    offsets: chequeOffsets,
    dateGap: chequeDateGap,
    addSlash: chequeAddSlash,
    noDecimals: chequeNoDecimals,
    noDate: chequeNoDate,
    cancelled: chequeCancelledWatermark,
  });

  const handleCreatePresetCode = () => {
    const code = btoa(JSON.stringify(buildPresetPayload()));
    setChequePresetCode(code);
    feedback.success('Preset code generated');
  };

  const handleCopyPresetCode = () => {
    const code = chequePresetCode || btoa(JSON.stringify(buildPresetPayload()));
    setChequePresetCode(code);
    navigator.clipboard?.writeText(code);
    feedback.success('Preset code copied');
  };

  const handleLoadPresetCode = () => {
    if (!chequePresetCode.trim()) {
      feedback.error('Paste a preset code first');
      return;
    }
    try {
      const decoded = JSON.parse(atob(chequePresetCode.trim()));
      if (decoded.bankId) setSelectedBankId(decoded.bankId);
      if (decoded.crossing) setChequeCrossing(decoded.crossing);
      if (decoded.wordsSys) setChequeWordsSystem(decoded.wordsSys);
      if (decoded.font) setChequeFont(decoded.font);
      if (decoded.zoom !== undefined) setChequeGlobalZoom(decoded.zoom);
      if (decoded.bold !== undefined) setChequeBold(decoded.bold);
      if (decoded.underline !== undefined) setChequeUnderline(decoded.underline);
      if (decoded.offsets) setChequeOffsets(decoded.offsets);
      if (decoded.dateGap !== undefined) setChequeDateGap(decoded.dateGap);
      if (decoded.addSlash !== undefined) setChequeAddSlash(decoded.addSlash);
      if (decoded.noDecimals !== undefined) setChequeNoDecimals(decoded.noDecimals);
      if (decoded.noDate !== undefined) setChequeNoDate(decoded.noDate);
      if (decoded.cancelled !== undefined) setChequeCancelledWatermark(decoded.cancelled);
      feedback.success('Bank preset loaded');
    } catch {
      feedback.error('Invalid preset code');
    }
  };

  const handleClearCheque = () => {
    setChequePayeeName('');
    setChequeAmount('');
    setChequeDate(getTodayChequeDate());
  };

  const handleQueueActiveEmployees = () => {
    if (!employees.length) {
      feedback.warning('No active employees available to queue');
      return;
    }
    const list = employees.map((emp) => ({
      payeeName: emp.name,
      amount: Number(emp.baseSalary || 0),
      date: chequeDate || getTodayChequeDate(),
      crossing: chequeCrossing,
    }));
    setChequeBatchList(list);
    setChequeBatchIndex(0);
    setChequePayeeName(list[0].payeeName);
    setChequeAmount(String(list[0].amount));
    feedback.success(`Queued ${list.length} active employee cheques`);
  };

  const handleChequeCsvImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const parsed = parseCsvChequeRows(evt.target?.result, chequeCrossing);
      if (!parsed.length) {
        feedback.error('No valid payee rows found. Expected CSV headers: Payee Name, Amount, Date (DDMMYYYY), Crossing');
        return;
      }
      setChequeBatchList(parsed);
      setChequeBatchIndex(0);
      setChequePayeeName(parsed[0].payeeName);
      setChequeAmount(String(parsed[0].amount));
      setChequeDate(parsed[0].date);
      feedback.success(`Imported ${parsed.length} cheques`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const stepQueue = (delta) => {
    if (!chequeBatchList.length) return;
    const nextIdx = (chequeBatchIndex + delta + chequeBatchList.length) % chequeBatchList.length;
    setChequeBatchIndex(nextIdx);
    const item = chequeBatchList[nextIdx];
    setChequePayeeName(item.payeeName || '');
    setChequeAmount(String(item.amount || ''));
    if (item.date) setChequeDate(item.date);
    if (item.crossing) setChequeCrossing(item.crossing);
  };

  const renderChequePrintHtml = (item, idx, textOnly) => {
    const rawAmt = Number(item.amount) || 0;
    const formattedAmt = chequeNoDecimals
      ? Math.round(rawAmt).toLocaleString('en-IN')
      : rawAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const wordsObj = getChequeWords(rawAmt, chequeWordsSystem, chequeNoDecimals);
    const dateDigits = (chequeNoDate ? '' : item.date || chequeDate || '').padEnd(8, ' ').split('');
    const totalAllX = chequeOffsets.allX || 0;
    const totalAllY = chequeOffsets.allY || 0;
    const selectedBankName = MAJOR_BANKS.find((b) => b.id === selectedBankId)?.name || 'CTS-2010 DEMO BANK';

    return `
      <div class="cheque-print-page" style="width:202mm;height:92mm;position:relative;overflow:hidden;font-family:${chequeFont};">
        ${!textOnly ? `
          <div style="position:absolute;inset:0;border:1px solid #94a3b8;background:#ffffff;box-sizing:border-box;">
            <div style="position:absolute;top:6mm;left:10mm;font-size:8pt;font-weight:bold;color:#334155;">${selectedBankName.toUpperCase()} (DEMO TEST)</div>
            <div style="position:absolute;top:10mm;left:10mm;font-size:6.5pt;color:#64748b;">DEMO BRANCH &bull; SAMPLE IFSC: TEST0001008</div>
            <div style="position:absolute;top:10mm;right:12mm;display:flex;align-items:center;gap:2mm;">
              <span style="font-size:6.5pt;font-weight:bold;color:#475569;">DATE</span>
              <div style="display:flex;gap:1mm;">
                ${[0, 1, 2, 3, 4, 5, 6, 7].map(() => '<div style="width:4.8mm;height:5.6mm;border:1px solid #94a3b8;"></div>').join('')}
              </div>
            </div>
            <div style="position:absolute;top:24mm;left:10mm;font-size:8pt;font-weight:bold;color:#1e293b;">PAY</div>
            <div style="position:absolute;top:35mm;left:10mm;font-size:8pt;font-weight:bold;color:#1e293b;">RUPEES</div>
            <div style="position:absolute;top:41mm;right:12mm;width:44mm;height:9mm;border:1.5px solid #1e293b;background:#f8fafc;display:flex;align-items:center;padding-left:2mm;">
              <span style="font-size:11pt;font-weight:bold;color:#1e293b;">₹</span>
            </div>
            <div style="position:absolute;bottom:8mm;right:12mm;text-align:right;">
              <div style="font-size:7.5pt;font-weight:bold;color:#1e293b;">For ${letterhead.companyName}</div>
              <div style="height:12mm;"></div>
              <div style="font-size:7pt;color:#64748b;">Authorised Signatory</div>
            </div>
            <div style="position:absolute;bottom:2mm;left:0;right:0;text-align:center;font-family:monospace;font-size:8pt;color:#64748b;letter-spacing:3px;">
              TEST MICR ${String(idx + 100021).padStart(6, '0')} 000000000 000000 10
            </div>
          </div>
        ` : ''}
        ${item.crossing && item.crossing !== 'NONE / BEARER' ? `
          <div style="position:absolute;top:${6 + totalAllY + (chequeOffsets.crossingY || 0)}mm;left:${10 + totalAllX + (chequeOffsets.crossingX || 0)}mm;transform:rotate(-35deg);border-top:1.5px solid #000;border-bottom:1.5px solid #000;padding:2px 8px;font-size:8pt;font-weight:bold;color:#000;white-space:nowrap;">${item.crossing}</div>
        ` : ''}
        ${!chequeNoDate ? `
          <div style="position:absolute;top:${10.5 + totalAllY + (chequeOffsets.dateY || 0)}mm;right:${12 - (chequeOffsets.dateX || 0) - totalAllX}mm;display:flex;gap:${chequeDateGap}mm;font-size:11pt;font-weight:${chequeBold ? 'bold' : 'normal'};font-family:'Courier New',monospace;color:#000;">
            ${dateDigits.map((d) => `<div style="width:4.8mm;height:5.6mm;display:flex;align-items:center;justify-content:center;">${d}</div>`).join('')}
          </div>
        ` : ''}
        <div style="position:absolute;top:${23 + totalAllY + (chequeOffsets.payeeY || 0)}mm;left:${28 + totalAllX + (chequeOffsets.payeeX || 0)}mm;font-size:${12 * (chequeTextZoom / 100)}pt;font-weight:${chequeBold ? 'bold' : 'normal'};text-decoration:${chequeUnderline ? 'underline' : 'none'};color:#000;white-space:nowrap;">
          *** ${String(item.payeeName || '').toUpperCase()} ***
        </div>
        ${item.crossing && item.crossing !== 'NONE / BEARER' ? `
          <div style="position:absolute;top:${25 + totalAllY}mm;right:${12 - totalAllX}mm;font-size:8pt;font-weight:bold;color:#000;text-decoration:line-through;">OR BEARER</div>
        ` : ''}
        <div style="position:absolute;top:${34 + totalAllY + (chequeOffsets.words1Y || 0)}mm;left:${30 + totalAllX + (chequeOffsets.words1X || 0)}mm;font-size:${10.5 * (chequeTextZoom / 100)}pt;font-weight:${chequeBold ? 'bold' : 'normal'};text-decoration:${chequeUnderline ? 'underline' : 'none'};color:#000;white-space:nowrap;">
          *** ${wordsObj.line1}
        </div>
        ${wordsObj.line2 ? `
          <div style="position:absolute;top:${43 + totalAllY + (chequeOffsets.words2Y || 0)}mm;left:${12 + totalAllX + (chequeOffsets.words2X || 0)}mm;font-size:${10.5 * (chequeTextZoom / 100)}pt;font-weight:${chequeBold ? 'bold' : 'normal'};text-decoration:${chequeUnderline ? 'underline' : 'none'};color:#000;white-space:nowrap;">
            ${wordsObj.line2} ***
          </div>
        ` : ''}
        <div style="position:absolute;top:${42.5 + totalAllY + (chequeOffsets.amountY || 0)}mm;right:${14 - (chequeOffsets.amountX || 0) - totalAllX}mm;font-size:${13 * (chequeTextZoom / 100)}pt;font-weight:${chequeBold ? 'bold' : 'normal'};text-decoration:${chequeUnderline ? 'underline' : 'none'};font-family:'Courier New',monospace;color:#000;white-space:nowrap;">
          *** ${formattedAmt}${chequeAddSlash ? '/-' : ''} ***
        </div>
        ${chequeCancelledWatermark ? `
          <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-25deg);border:5px solid rgba(220,38,38,0.5);color:rgba(220,38,38,0.45);font-size:42pt;font-weight:900;letter-spacing:12px;padding:10px 40px;pointer-events:none;">CANCELLED</div>
        ` : ''}
      </div>
    `;
  };

  const handlePrintCheques = (items) => {
    if (!items.length || !items[0]?.payeeName) {
      feedback.error('Enter a payee name before printing a cheque');
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const html = items.map((item, i) => renderChequePrintHtml(item, i, chequePrintMode === 'text_only')).join('\n');
    iframe.contentDocument.open();
    iframe.contentDocument.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cheque Print</title>
          <style>
            @page { size: 202mm 92mm; margin: 0; }
            html, body { margin: 0; padding: 0; background: #fff; width: 202mm; }
            .cheque-print-page { page-break-after: always; break-after: page; }
            .cheque-print-page:last-child { page-break-after: avoid; break-after: avoid; }
          </style>
        </head>
        <body>${html}</body>
      </html>
    `);
    iframe.contentDocument.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1500);
    }, 350);
  };

  if (!employee) return null;

  const isMobileSlipScreen = slipContainerWidth < 800;
  const availableSlipWidth = Math.max(260, slipContainerWidth - 24);
  const slipScaleFactor = isMobileSlipScreen && slipFitMobile ? Math.min(1, Math.max(0.28, availableSlipWidth / 794)) : 1;
  const slipScaledWidth = Math.round(794 * slipScaleFactor);
  const slipScaledHeight = Math.round(1123 * slipScaleFactor);

  const chequeWords = getChequeWords(chequeAmount || 0, chequeWordsSystem, chequeNoDecimals);
  const chequeDateDigits = (chequeNoDate ? '' : chequeDate).padEnd(8, ' ').split('');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Payroll Document Studio"
      subtitle={`${empName || employee.name} · ${MONTH_NAMES[month]} ${year}`}
      size="full"
      footer={
        <div className="flex items-center justify-between w-full gap-3 flex-wrap">
          <div className="text-xs text-slate-500">
            Net Payable: <span className="font-bold text-emerald-600">{formatCurrency(calculations.netPay)}</span>
          </div>
          {activeTab === 'slip' ? (
            <div className="flex items-center gap-2">
              {!readOnly ? (
                <>
                  <ToolbarButton icon={Save} disabled={saving} onClick={() => handleSaveSlip()}>
                    {saving ? 'Saving…' : 'Save Slip'}
                  </ToolbarButton>
                  <ToolbarButton icon={Mail} disabled={sendingEmail} onClick={handleEmailSlip}>
                    {sendingEmail ? 'Sending…' : 'Email Candidate'}
                  </ToolbarButton>
                  <ToolbarButton primary icon={Printer} onClick={handlePrintSlip}>
                    Print / PDF
                  </ToolbarButton>
                </>
              ) : (
                <>
                  <ToolbarButton onClick={onClose}>Close</ToolbarButton>
                  <ToolbarButton primary icon={Printer} onClick={handlePrintSlip}>
                    Print / PDF
                  </ToolbarButton>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <ToolbarButton icon={RotateCcw} onClick={handleClearCheque}>
                Clear Form
              </ToolbarButton>
              <ToolbarButton
                icon={Layers}
                disabled={!chequeBatchList.length}
                onClick={() => handlePrintCheques(chequeBatchList)}
              >
                Bulk Print ({chequeBatchList.length || 0})
              </ToolbarButton>
              <ToolbarButton
                primary
                icon={Printer}
                onClick={() =>
                  handlePrintCheques([
                    {
                      payeeName: chequePayeeName.trim(),
                      amount: chequeAmount || 0,
                      date: chequeDate,
                      crossing: chequeCrossing,
                    },
                  ])
                }
              >
                Print Cheque
              </ToolbarButton>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Top Switcher & Parameters Toolbar */}
        <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {!readOnly ? (
            <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('slip')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'slip'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <FileText size={13} /> Salary Slip
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cheque')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'cheque'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <CreditCard size={13} /> Cheque Writer
              </button>
            </div>
          ) : (
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Official Monthly Salary Statement
            </div>
          )}

          {activeTab === 'slip' && (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                {MONTH_NAMES[month]} {year}
              </span>
              {isMobileSlipScreen && (
                <button
                  type="button"
                  onClick={() => setSlipFitMobile((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {slipFitMobile ? `View 100%` : `Fit (${Math.round(slipScaleFactor * 100)}%)`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* TAB 1: SALARY SLIP DOCUMENT PREVIEW (ERP THEME) */}
        {activeTab === 'slip' && (
          <div
            ref={slipWrapperRef}
            className="overflow-x-auto p-3 sm:p-5 bg-slate-100 dark:bg-slate-950/70 rounded-xl border border-slate-200 dark:border-slate-800 flex justify-center"
          >
            <div
              style={{
                width: slipScaleFactor < 1 ? `${slipScaledWidth}px` : '794px',
                height: slipScaleFactor < 1 ? `${slipScaledHeight}px` : '1123px',
                maxWidth: '100%',
              }}
              className="mx-auto overflow-hidden relative"
            >
              <div
                style={{
                  width: '794px',
                  height: '1123px',
                  transform: slipScaleFactor < 1 ? `scale(${slipScaleFactor})` : 'none',
                  transformOrigin: 'top left',
                }}
              >
                <div
                  ref={slipRef}
                  id="printable-payslip"
                  className="w-[794px] h-[1123px] bg-white text-[#1b2a44] font-sans text-xs shadow-md rounded-xl overflow-hidden border border-[#e1d9c4] box-border flex flex-col justify-between select-text"
                >
                  <div>
                    {/* Header Band */}
                    <div className="bg-[#1a2d42] text-white px-8 py-5 flex items-center justify-between border-b-2 border-[#c59a58]">
                      <div className="flex items-center gap-4">
                        <div className="w-24 h-24 min-w-[96px] min-h-[96px] rounded-full bg-white border-2 border-[#c59a58] flex items-center justify-center overflow-hidden shrink-0 shadow-md">
                          <img
                            src={letterhead.logoData || '/vahlay-logo.jpg'}
                            alt={letterhead.companyName}
                            className="w-full h-full object-contain p-0.5 rounded-full"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = '/auth-logo.png';
                            }}
                          />
                        </div>
                        <div className="flex flex-col justify-center">
                          <h1
                            className="text-xl sm:text-2xl font-bold tracking-wider text-white m-0 leading-tight"
                            style={{ fontFamily: "'Batangas', serif" }}
                          >
                            {letterhead.companyName}
                          </h1>
                          <p className="text-[11px] text-[#c7d0de] mt-1 mb-1 leading-normal font-normal">
                            {letterhead.address} &bull; {letterhead.email}
                          </p>
                          <div className="text-[10px] font-bold text-[#dfbe8a] tracking-[0.14em] uppercase mt-0.5">
                            {letterhead.regions}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end justify-center">
                        <div className="text-[11px] font-bold text-[#dfbe8a] tracking-[0.12em] uppercase">
                          CONFIDENTIAL PAYSLIP
                        </div>
                        <div className="text-2xl font-bold text-white tracking-tight font-sans leading-tight mt-1">
                          {MONTH_NAMES[month]} {year}
                        </div>
                        <div className="text-[10px] text-[#93a7c1] font-medium tracking-wide mt-1 leading-tight">
                          System Generated &bull; Verified Record
                        </div>
                      </div>
                    </div>

                    {/* Meta Details Table */}
                    <table className="w-full border-collapse border-b border-[#e1d9c4] text-xs">
                      <tbody>
                        <tr className="border-b border-[#e8dfcf]">
                          <td className="w-[18%] bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                            EMPLOYEE NAME
                          </td>
                          <td className="w-[32%] px-4 py-2.5 font-bold text-[#1a2d42] text-[12.5px] border-r border-[#e8dfcf]">
                            {empName || employee.name}
                          </td>
                          <td className="w-[18%] bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                            EMPLOYEE PAN
                          </td>
                          <td className="w-[32%] px-4 py-2.5 font-mono font-bold text-[#1a2d42] text-[12.5px]">
                            {empPan || '—'}
                          </td>
                        </tr>
                        <tr>
                          <td className="bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                            DESIGNATION
                          </td>
                          <td className="px-4 py-2.5 font-bold text-[#1a2d42] text-[12.5px] border-r border-[#e8dfcf]">
                            {empDesignation || employee.designation || 'Staff'}
                            {employee.department ? ` · ${employee.department}` : ''}
                          </td>
                          <td className="bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                            EMPLOYER PAN
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-[#1a2d42] text-[12.5px]">
                            {letterhead.employerPan}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Body */}
                  <div className="flex-1 flex flex-col justify-between p-6 bg-white">
                    <div className="grid grid-cols-2 gap-7">
                      {/* Earnings */}
                      <div className="flex flex-col justify-between">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[#9c6928] pb-1.5 border-b-2 border-[#a9772e] mb-3">
                            EARNINGS &amp; ALLOWANCES
                          </h3>
                          <div className="space-y-2">
                            {calculations.earningRows.map(([label, amount]) => (
                              <div key={label} className="flex items-baseline justify-between py-0.5 text-xs">
                                <span className="text-[#1a2d42] font-medium shrink-0">{label}</span>
                                <span className="flex-1 mx-2 border-b border-dotted border-[#c8bfae] relative -top-0.5" />
                                <span className="font-mono font-semibold text-[#1a2d42] shrink-0">
                                  {formatCurrency(amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="pt-2.5 border-t-2 border-[#1a2d42] flex items-center justify-between font-bold mt-4">
                          <span className="text-[#1a2d42] text-[13px]">Total Gross Salary</span>
                          <span className="font-mono text-[#2d7a4f] text-sm">{formatCurrency(calculations.gross)}</span>
                        </div>
                      </div>

                      {/* Deductions */}
                      <div className="flex flex-col justify-between">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[#9c6928] pb-1.5 border-b-2 border-[#a9772e] mb-3">
                            DEDUCTIONS &amp; ADVANCES
                          </h3>
                          <div className="space-y-2">
                            {calculations.deductionRows.map(([label, amount]) => (
                              <div key={label} className="flex items-baseline justify-between py-0.5 text-xs">
                                <span className="text-[#1a2d42] font-medium shrink-0">{label}</span>
                                <span className="flex-1 mx-2 border-b border-dotted border-[#c8bfae] relative -top-0.5" />
                                <span className="font-mono font-semibold text-[#1a2d42] shrink-0">
                                  {formatCurrency(amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="pt-2.5 border-t-2 border-[#1a2d42] flex items-center justify-between font-bold mt-4">
                          <span className="text-[#1a2d42] text-[13px]">Total Deductions</span>
                          <span className="font-mono text-[#a83232] text-sm">
                            {formatCurrency(calculations.totalDeductions)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Attendance Summary */}
                    <div className="overflow-hidden rounded-lg border border-[#e1d9c4]">
                      <table className="w-full border-collapse text-xs">
                        <tbody>
                          <tr className="border-b border-[#e8dfcf]">
                            <td className="w-[22%] bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                              TOTAL SALARY DAYS
                            </td>
                            <td className="w-[28%] px-4 py-2.5 font-mono font-bold text-[#1a2d42] text-[13px] border-r border-[#e8dfcf]">
                              {salaryDays}
                            </td>
                            <td className="w-[22%] bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                              DAYS PRESENT
                            </td>
                            <td className="w-[28%] px-4 py-2.5 font-mono font-bold text-[#226746] text-[13px]">
                              {presentDays}
                            </td>
                          </tr>
                          <tr>
                            <td className="bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                              LEAVES TAKEN
                            </td>
                            <td className="px-4 py-2.5 font-mono font-bold text-[#8c2d2d] text-[13px] border-r border-[#e8dfcf]">
                              {leavesTaken}{' '}
                              <span className="text-[11px] font-normal text-gray-500 font-sans">
                                (Allowed: {allowedLeaves})
                              </span>
                            </td>
                            <td className="bg-[#f8f5ee] px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6b7280]">
                              LOSS OF PAY (LOP)
                            </td>
                            <td className="px-4 py-2.5 font-mono font-bold text-[#8c2d2d] text-[13px]">
                              {lopDays} Days
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Net Pay Banner */}
                    <div className="relative overflow-hidden rounded-xl border border-[#c4ded0] bg-[#eef7f0] px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="absolute left-0 top-0 bottom-0 w-2 bg-[#226746]" />
                      <div className="pl-2">
                        <strong className="block text-sm sm:text-base font-bold text-[#1a2d42] leading-snug">
                          {calculations.netWords}
                        </strong>
                        <span className="text-[11px] text-[#4d5c6f] mt-1 block leading-tight font-medium">
                          Salary after deductions: {formatCurrency(calculations.salaryAfterDed)} &bull; Advance:{' '}
                          {formatCurrency(calculations.adv)}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="block text-[10px] uppercase tracking-wider text-[#226746] font-bold leading-tight">
                          NET SALARY PAYABLE
                        </span>
                        <span className="block text-2xl font-black font-mono text-[#226746] leading-none mt-1">
                          {formatCurrency(calculations.netPay)}
                        </span>
                      </div>
                    </div>

                    {/* Disbursement & Compliance Notes */}
                    <div className="p-4 rounded-xl bg-[#faf8f5] border border-[#e8dfcf] text-[10.5px] text-[#556275]">
                      <div className="flex items-center justify-between border-b border-[#e8dfcf] pb-2 mb-2">
                        <span className="font-bold text-[#8a5f22] uppercase tracking-wider text-[10px]">
                          Disbursement &amp; Statutory Compliance Details
                        </span>
                        <span className="text-[10px] font-semibold text-[#226746]">
                          Mode: Electronic Bank Transfer (NEFT/RTGS)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
                        <div>
                          <span className="text-gray-500">Processing Status:</span>{' '}
                          <strong className="text-emerald-700">Verified &amp; Paid</strong>
                        </div>
                        <div>
                          <span className="text-gray-500">Tax Regime:</span>{' '}
                          <strong className="text-gray-800">Standard TDS Withholding</strong>
                        </div>
                        <div>
                          <span className="text-gray-500">Document Validity:</span>{' '}
                          <strong className="text-gray-800">Official Electronic Record</strong>
                        </div>
                      </div>
                    </div>

                    {/* Signature & Authorisation Block */}
                    <div className="pt-4 border-t border-[#e1d9c4] flex items-end justify-between gap-6 text-xs">
                      <div className="text-[#4b5a72] max-w-sm text-xs">
                        <p className="text-[10px] text-[#6b7280] mb-2 leading-relaxed">
                          This is an official system-generated pay slip and does not require a physical stamp.
                        </p>
                        <div className="font-bold text-[#1a2d42] text-[13px]">
                          Authorised by {letterhead.managerName}
                        </div>
                        <div className="text-[11.5px] font-semibold text-[#8a5f22]">
                          {letterhead.managerTitle} &bull; {letterhead.companyName}
                        </div>
                      </div>

                      <div className="text-center shrink-0">
                        <div className="text-[10px] font-bold text-[#1a2d42] mb-1 uppercase tracking-widest font-sans flex items-center justify-center gap-1">
                          <UserCheck size={13} className="text-[#226746]" /> AUTHORISED SIGNATORY
                        </div>
                        {(letterhead.signatureData || letterhead.stampData) && (
                          <div className="relative w-48 h-20 mx-auto flex items-center justify-center select-none my-1">
                            {letterhead.signatureData && (
                              <img
                                src={letterhead.signatureData}
                                alt={`${letterhead.managerName} Signature`}
                                className="relative z-10 max-h-16 max-w-[165px] object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            )}
                            {letterhead.stampData && (
                              <img
                                src={letterhead.stampData}
                                alt="Official Company Stamp"
                                className="absolute left-1/2 top-1/3 -translate-x-1/3 -translate-y-1/2 w-20 h-20 object-contain z-20 pointer-events-none opacity-90"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            )}
                          </div>
                        )}
                        <div className="w-48 border-t-2 border-[#1a2d42] mx-auto pt-1 text-center">
                          <span className="block font-bold text-[#1a2d42] text-[11.5px] leading-tight">
                            {letterhead.managerName}
                          </span>
                          <span className="block text-[10px] text-[#8a5f22] font-semibold leading-tight mt-0.5">
                            {letterhead.managerTitle}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="bg-[#1a2d42] text-[#93a7c1] py-2.5 px-8 flex items-center justify-between text-[9.5px] border-t-2 border-[#c59a58]">
                    <div>
                      {letterhead.companyName} &bull; {letterhead.address} &bull; {letterhead.email}
                    </div>
                    <div className="font-semibold text-[#dfbe8a] tracking-wider uppercase">
                      Confidential &bull; System Generated Record &bull; Page 1 of 1
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: FULL CHEQUE WRITER & BANK CALIBRATION */}
        {activeTab === 'cheque' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Payee Details */}
              <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                    Payee Details
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsBankModalOpen(true)}
                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Building2 size={12} /> Bank Layout (35)
                  </button>
                </div>

                {employees.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Quick Fill Employee
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        const emp = employees.find((x) => x._id === e.target.value);
                        if (emp) {
                          setChequePayeeName(emp.name || '');
                          setChequeAmount(String(emp.baseSalary || 0));
                          setChequeDate(getTodayChequeDate());
                        }
                      }}
                      className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    >
                      <option value="">Select active employee…</option>
                      {employees.map((emp) => (
                        <option key={emp._id} value={emp._id}>
                          {emp.name} — {formatCurrency(emp.baseSalary || 0)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Payee Name
                  </label>
                  <input
                    type="text"
                    value={chequePayeeName}
                    onChange={(e) => setChequePayeeName(e.target.value)}
                    placeholder="Payee Name"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Amount (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={chequeAmount}
                      onChange={(e) => setChequeAmount(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Date (DDMMYYYY)
                    </label>
                    <input
                      type="text"
                      maxLength={8}
                      value={chequeDate}
                      onChange={(e) => setChequeDate(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold tracking-widest"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300 pt-1">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={chequeNoDate} onChange={(e) => setChequeNoDate(e.target.checked)} />
                    <span>No Date</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={chequeNoDecimals} onChange={(e) => setChequeNoDecimals(e.target.checked)} />
                    <span>No Decimals</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={chequeAddSlash} onChange={(e) => setChequeAddSlash(e.target.checked)} />
                    <span>Add /-</span>
                  </label>
                </div>

                {/* Preset Code System */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Bank Preset Code
                  </span>
                  <div className="grid grid-cols-4 gap-1.5 text-[11px] font-semibold">
                    <button type="button" onClick={handleCreatePresetCode} className="py-1.5 rounded bg-slate-800 text-white cursor-pointer">
                      Create
                    </button>
                    <button type="button" onClick={handleCopyPresetCode} className="py-1.5 rounded bg-emerald-600 text-white cursor-pointer">
                      Copy
                    </button>
                    <button type="button" onClick={handleLoadPresetCode} className="py-1.5 rounded bg-blue-600 text-white cursor-pointer">
                      Load
                    </button>
                    <button type="button" onClick={() => setChequePresetCode('')} className="py-1.5 rounded bg-slate-200 text-slate-700 cursor-pointer">
                      Clear
                    </button>
                  </div>
                  <input
                    type="text"
                    value={chequePresetCode}
                    onChange={(e) => setChequePresetCode(e.target.value)}
                    placeholder="Paste preset code here…"
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-mono"
                  />
                </div>
              </div>

              {/* Print Settings & Micro-Alignment */}
              <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                    Print &amp; Calibration Settings
                  </h3>
                  <button
                    type="button"
                    onClick={handleResetAlignment}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Reset Alignment
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Crossing</label>
                    <select
                      value={chequeCrossing}
                      onChange={(e) => setChequeCrossing(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold"
                    >
                      <option value="A/C PAYEE ONLY">A/C PAYEE ONLY</option>
                      <option value="A/C PAYEE">A/C PAYEE</option>
                      <option value="NOT NEGOTIABLE">NOT NEGOTIABLE</option>
                      <option value="NONE / BEARER">NONE / BEARER</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Words System</label>
                    <select
                      value={chequeWordsSystem}
                      onChange={(e) => setChequeWordsSystem(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold"
                    >
                      <option value="indian">Indian (Lakh / Crore)</option>
                      <option value="international">International (Million / Billion)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Font</label>
                    <select
                      value={chequeFont}
                      onChange={(e) => setChequeFont(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <option value="Arial, sans-serif">Arial</option>
                      <option value="'Times New Roman', serif">Times New Roman</option>
                      <option value="'Courier New', monospace">Courier New</option>
                      <option value="'Segoe UI', sans-serif">Segoe UI</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Output Mode</label>
                    <select
                      value={chequePrintMode}
                      onChange={(e) => setChequePrintMode(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold"
                    >
                      <option value="text_only">Pre-Printed Leaf (Text Only)</option>
                      <option value="test_paper">Complete Test Leaf (Plain Paper)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 items-center text-xs">
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-500 mb-1">
                      <span>Preview Zoom</span>
                      <span className="font-mono">{chequeGlobalZoom}%</span>
                    </div>
                    <input
                      type="range"
                      min="80"
                      max="130"
                      value={chequeGlobalZoom}
                      onChange={(e) => setChequeGlobalZoom(Number(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-3 pt-2">
                    <label className="flex items-center gap-1 cursor-pointer font-semibold">
                      <input type="checkbox" checked={chequeBold} onChange={(e) => setChequeBold(e.target.checked)} />
                      <span>Bold</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer font-semibold">
                      <input type="checkbox" checked={chequeUnderline} onChange={(e) => setChequeUnderline(e.target.checked)} />
                      <span>Underline</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer font-semibold text-rose-600">
                      <input
                        type="checkbox"
                        checked={chequeCancelledWatermark}
                        onChange={(e) => setChequeCancelledWatermark(e.target.checked)}
                      />
                      <span>Cancelled</span>
                    </label>
                  </div>
                </div>

                {/* Micro-Align */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <select
                    value={chequeAlignTarget}
                    onChange={(e) => setChequeAlignTarget(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  >
                    <option value="all">Target: Entire Cheque</option>
                    <option value="payee">Payee Name</option>
                    <option value="date">Date Digits</option>
                    <option value="amount">Amount Figures</option>
                    <option value="words1">Amount Words Line 1</option>
                    <option value="words2">Amount Words Line 2</option>
                    <option value="crossing">Crossing Label</option>
                  </select>

                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="bg-slate-50 dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col items-center gap-1">
                      <span className="font-semibold text-slate-500">Nudge (1mm)</span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => handleNudge(-1, 0)} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><ArrowLeft size={12} /></button>
                        <button type="button" onClick={() => handleNudge(0, -1)} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><ArrowUp size={12} /></button>
                        <button type="button" onClick={() => handleNudge(0, 1)} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><ArrowDown size={12} /></button>
                        <button type="button" onClick={() => handleNudge(1, 0)} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><ArrowRight size={12} /></button>
                      </div>
                      <span className="font-mono text-[10px]">
                        X:{chequeOffsets.allX + (chequeAlignTarget !== 'all' ? (chequeOffsets[`${chequeAlignTarget}X`] || 0) : 0)} Y:{chequeOffsets.allY + (chequeAlignTarget !== 'all' ? (chequeOffsets[`${chequeAlignTarget}Y`] || 0) : 0)}
                      </span>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col items-center gap-1">
                      <span className="font-semibold text-slate-500">Text Zoom</span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => setChequeTextZoom((z) => Math.max(70, z - 2))} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><Minus size={12} /></button>
                        <button type="button" onClick={() => setChequeTextZoom((z) => Math.min(150, z + 2))} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><Plus size={12} /></button>
                      </div>
                      <span className="font-mono text-[10px]">{chequeTextZoom}%</span>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col items-center gap-1">
                      <span className="font-semibold text-slate-500">Date Gap</span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => setChequeDateGap((g) => Number(Math.max(0.5, g - 0.2).toFixed(1)))} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><Minus size={12} /></button>
                        <button type="button" onClick={() => setChequeDateGap((g) => Number((g + 0.2).toFixed(1)))} className="p-1 rounded hover:bg-slate-200 cursor-pointer"><Plus size={12} /></button>
                      </div>
                      <span className="font-mono text-[10px]">{chequeDateGap}mm</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Queue & Import Controls Bar */}
            <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv('cheque-template.csv', [
                      { 'Payee Name': 'Sample Employee', Amount: 35000, 'Date (DDMMYYYY)': getTodayChequeDate(), Crossing: 'A/C PAYEE ONLY' },
                    ])
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={12} /> CSV Template
                </button>
                <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload size={12} /> Import CSV
                  <input type="file" accept=".csv,.txt" onChange={handleChequeCsvImport} className="hidden" />
                </label>
                {employees.length > 0 && (
                  <button
                    type="button"
                    onClick={handleQueueActiveEmployees}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users size={12} /> Queue Active ({employees.length})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500">
                  {chequeBatchList.length ? `${chequeBatchIndex + 1} / ${chequeBatchList.length}` : '1 / 1'}
                </span>
                <button
                  type="button"
                  disabled={!chequeBatchList.length}
                  onClick={() => stepQueue(-1)}
                  className="px-2 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!chequeBatchList.length}
                  onClick={() => stepQueue(1)}
                  className="px-2 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => setChequeMobileFit((prev) => !prev)}
                  className="lg:hidden px-2.5 py-1 rounded bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {chequeMobileFit ? '1:1 Scale' : 'Fit Screen'}
                </button>
              </div>
            </div>

            {/* Visual Cheque Canvas */}
            <div className="overflow-x-auto p-4 bg-slate-100 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col items-center gap-2">
              <div className="w-full flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  CTS-2010 Layout ({MAJOR_BANKS.find((b) => b.id === selectedBankId)?.name}) — Simulated Test Artwork (Not a Live Bank Instrument)
                </span>
                <span>{chequePrintMode === 'text_only' ? 'Mode: Text Only' : 'Mode: Complete Test Leaf'}</span>
              </div>
              <div
                style={{
                  width: '764px',
                  height: '348px',
                  minWidth: chequeMobileFit ? '0px' : '764px',
                  transform: chequeMobileFit ? 'scale(0.44)' : `scale(${chequeGlobalZoom / 100})`,
                  transformOrigin: chequeMobileFit ? 'top center' : 'top left',
                  fontFamily: chequeFont,
                }}
                className="bg-white border-2 border-slate-300 rounded-lg relative shadow-md overflow-hidden text-slate-900 select-none shrink-0"
              >
                <div className="absolute top-3 left-6">
                  <div className="text-[11px] font-bold text-slate-600 uppercase">
                    {MAJOR_BANKS.find((b) => b.id === selectedBankId)?.name} (DEMO)
                  </div>
                  <div className="text-[9px] text-slate-400">SAMPLE IFSC: TEST0001008</div>
                </div>

                {chequeCrossing !== 'NONE / BEARER' && (
                  <div
                    style={{
                      transform: `translate(${chequeOffsets.allX + (chequeOffsets.crossingX || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.crossingY || 0)}mm) rotate(-35deg)`,
                    }}
                    className="absolute top-4 left-4 border-t-2 border-b-2 border-slate-900 px-3 py-0.5 text-[10px] font-bold tracking-wider"
                  >
                    {chequeCrossing}
                  </div>
                )}

                <div
                  style={{
                    transform: `translate(${chequeOffsets.allX + (chequeOffsets.dateX || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.dateY || 0)}mm)`,
                  }}
                  className="absolute top-4 right-6 flex items-center gap-1.5"
                >
                  <span className="text-[10px] font-bold text-slate-500">DATE</span>
                  <div className="flex" style={{ gap: `${chequeDateGap}mm` }}>
                    {chequeDateDigits.map((digit, i) => (
                      <div key={i} className="w-5 h-6 border border-slate-400 bg-white flex items-center justify-center font-mono font-bold text-xs">
                        {digit.trim()}
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    transform: `translate(${chequeOffsets.allX + (chequeOffsets.payeeX || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.payeeY || 0)}mm)`,
                  }}
                  className="absolute top-20 left-6 right-16 flex items-baseline gap-2"
                >
                  <span className="text-[11px] font-bold text-slate-600 shrink-0">PAY</span>
                  <div className="flex-1 border-b border-slate-300 pb-0.5 truncate">
                    <span
                      className={`${chequeBold ? 'font-bold' : 'font-normal'} ${chequeUnderline ? 'underline' : ''}`}
                      style={{ fontSize: `${14 * (chequeTextZoom / 100)}px` }}
                    >
                      {chequePayeeName ? `*** ${chequePayeeName.toUpperCase()} ***` : 'Payee Name'}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    transform: `translate(${chequeOffsets.allX + (chequeOffsets.words1X || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.words1Y || 0)}mm)`,
                  }}
                  className="absolute top-30 left-6 right-56 flex items-baseline gap-2"
                >
                  <span className="text-[11px] font-bold text-slate-600 shrink-0">RUPEES</span>
                  <div className="flex-1 border-b border-slate-300 pb-0.5 truncate">
                    <span
                      className={`${chequeBold ? 'font-bold' : 'font-normal'} ${chequeUnderline ? 'underline' : ''}`}
                      style={{ fontSize: `${12.5 * (chequeTextZoom / 100)}px` }}
                    >
                      *** {chequeWords.line1}
                    </span>
                  </div>
                </div>

                {chequeWords.line2 && (
                  <div
                    style={{
                      transform: `translate(${chequeOffsets.allX + (chequeOffsets.words2X || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.words2Y || 0)}mm)`,
                    }}
                    className="absolute top-38 left-6 right-56 border-b border-slate-300 pb-0.5 truncate"
                  >
                    <span
                      className={`${chequeBold ? 'font-bold' : 'font-normal'} ${chequeUnderline ? 'underline' : ''}`}
                      style={{ fontSize: `${12.5 * (chequeTextZoom / 100)}px` }}
                    >
                      {chequeWords.line2} ***
                    </span>
                  </div>
                )}

                <div
                  style={{
                    transform: `translate(${chequeOffsets.allX + (chequeOffsets.amountX || 0)}mm, ${chequeOffsets.allY + (chequeOffsets.amountY || 0)}mm)`,
                  }}
                  className="absolute top-30 right-6 w-48 h-11 border-2 border-slate-800 bg-slate-50 rounded flex items-center justify-between px-2.5"
                >
                  <span className="font-bold">₹</span>
                  <span
                    className={`font-mono ${chequeBold ? 'font-bold' : 'font-normal'} ${chequeUnderline ? 'underline' : ''}`}
                    style={{ fontSize: `${15 * (chequeTextZoom / 100)}px` }}
                  >
                    ***{' '}
                    {chequeNoDecimals
                      ? Math.round(Number(chequeAmount) || 0).toLocaleString('en-IN')
                      : (Number(chequeAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    {chequeAddSlash ? '/-' : ''} ***
                  </span>
                </div>

                <div className="absolute bottom-6 right-6 text-right">
                  <div className="text-[10px] font-bold">For {letterhead.companyName}</div>
                  {letterhead.signatureData && (
                    <img src={letterhead.signatureData} alt="Sign" className="max-h-7 ml-auto my-0.5 object-contain" />
                  )}
                  <div className="text-[9px] text-slate-500 border-t border-slate-400 pt-0.5">Authorised Signatory</div>
                </div>

                <div className="absolute bottom-1.5 left-0 right-0 text-center font-mono text-[10px] text-slate-400 tracking-[3px]">
                  TEST MICR 000124 000000000 000000 10
                </div>

                {chequeCancelledWatermark && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    <div className="-rotate-25 border-4 border-rose-500/40 text-rose-500/40 text-4xl font-black uppercase tracking-[10px] px-6 py-2 rounded-lg">
                      CANCELLED
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 35 Bank Templates Modal */}
            {isBankModalOpen && (
              <div className="fixed inset-0 z-[100] bg-slate-950/60 flex items-center justify-center p-4">
                <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        Select CTS-2010 Bank Layout (35 Banks)
                      </h4>
                      <p className="text-xs text-slate-500">Test print on plain paper before printing a live leaf.</p>
                    </div>
                    <button type="button" onClick={() => setIsBankModalOpen(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer">
                      Close
                    </button>
                  </div>
                  <div className="p-3 border-b border-slate-100 dark:border-slate-800 relative">
                    <Search size={14} className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={bankSearchQuery}
                      onChange={(e) => setBankSearchQuery(e.target.value)}
                      placeholder="Search bank name…"
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>
                  <div className="p-3 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {MAJOR_BANKS.filter((b) => b.name.toLowerCase().includes(bankSearchQuery.toLowerCase())).map((bank) => (
                      <button
                        key={bank.id}
                        type="button"
                        onClick={() => handleSelectBankPreset(bank)}
                        className={`p-3 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                          selectedBankId === bank.id
                            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{bank.name}</span>
                        <span className="text-[10px] font-semibold text-blue-600">Apply</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
