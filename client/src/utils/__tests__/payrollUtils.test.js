import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MONTHLY_CTC,
  calcFromCtc,
  calculateSalarySlip,
  numberToWordsIndian,
  resolveEmployeeCtc,
} from '../payrollUtils';

describe('payrollUtils salary structure', () => {
  it('resolves CTC precedence, slip adoption, zero override, and 25000 default fallback', () => {
    expect(resolveEmployeeCtc({ employee: { joiningSalary: 42000, salary: 35000 } }).ctc).toBe(42000);
    expect(resolveEmployeeCtc({ employee: {}, latestSlip: { grossSalary: 28000 } })).toMatchObject({
      ctc: 28000,
      ctcSource: 'slip',
      hasExplicitSalary: false,
    });
    expect(resolveEmployeeCtc({ employee: {} })).toMatchObject({
      ctc: DEFAULT_MONTHLY_CTC,
      ctcSource: 'default_25000',
      hasExplicitSalary: false,
    });
    expect(resolveEmployeeCtc({ employee: { baseSalary: 30000 }, customCtc: 0 }).ctc).toBe(0);
  });

  it('computes 6 components (50/10/20/10/5/5) for monthly and annual CTC', () => {
    expect(calcFromCtc(30000, 'monthly')).toMatchObject({
      basic: 15000,
      da: 3000,
      hra: 6000,
      conveyance: 3000,
      medical: 1500,
      special: 1500,
      gross: 30000,
    });
    expect(calcFromCtc(360000, 'annual').gross).toBe(30000);
  });

  it('prorates LOP without exceeding 100% and avoids double-proration on saved slips', () => {
    const aprilLop = calculateSalarySlip({
      ctc: 30000,
      year: 2026,
      monthIndex: 3,
      salaryDays: 30,
      lopDays: 3,
      pf: 1800,
      pt: 200,
      tds: 0,
      advance: 0,
    });
    expect(aprilLop.totalGross).toBe(27000);
    expect(aprilLop.netPay).toBe(25000);

    const febLop = calculateSalarySlip({
      ctc: 30000,
      year: 2026,
      monthIndex: 1,
      salaryDays: 30,
      lopDays: 1,
    });
    expect(febLop.prorateFactor).toBeLessThan(1);
    expect(febLop.totalGross).toBeLessThan(30000);

    // Already prorated saved slip must NOT multiply by prorateFactor again
    const reopenedSaved = calculateSalarySlip({
      baseComponents: aprilLop.payable,
      year: 2026,
      monthIndex: 3,
      salaryDays: 30,
      lopDays: 3,
      pf: 1800,
      pt: 200,
      isAlreadyProrated: true,
    });
    expect(reopenedSaved.totalGross).toBe(27000);
    expect(reopenedSaved.netPay).toBe(25000);
    expect(numberToWordsIndian(25000)).toBe('Twenty Five Thousand');
  });

  it('matches Section 3 verification checklist: 30k split, 27/30 LOP, advance deduction, zero clamp, explicit 0 CTC', () => {
    const baseZero = calculateSalarySlip({
      ctc: 30000,
      salaryDays: 30,
      lopDays: 0,
    });
    expect(baseZero.baseline).toMatchObject({
      basic: 15000,
      da: 3000,
      hra: 6000,
      conveyance: 3000,
      medical: 1500,
      special: 1500,
      gross: 30000,
    });
    expect(baseZero.netPay).toBe(30000);

    const lopWithAdv = calculateSalarySlip({
      ctc: 30000,
      salaryDays: 30,
      lopDays: 3,
      pf: 1800,
      pt: 200,
      tds: 0,
      advance: 2000,
    });
    expect(lopWithAdv.paidDays).toBe(27);
    expect(lopWithAdv.prorateFactor).toBeCloseTo(0.9, 6);
    expect(lopWithAdv.baseline.gross).toBe(30000);
    expect(lopWithAdv.totalGross).toBe(27000);
    expect(lopWithAdv.totalDed).toBe(2000);
    expect(lopWithAdv.salaryAfterDed).toBe(25000);
    expect(lopWithAdv.netPay).toBe(23000);
    expect(lopWithAdv.netWords).toBe('Twenty Three Thousand Only');

    const clamped = calculateSalarySlip({
      ctc: 10000,
      salaryDays: 30,
      lopDays: 0,
      pf: 5000,
      pt: 2000,
      tds: 2000,
      advance: 5000,
    });
    expect(clamped.netPay).toBe(0);
    expect(clamped.netWords).toBe('Zero Only');

    const zeroCtcSlip = calculateSalarySlip({ ctc: 0 });
    expect(zeroCtcSlip.baseline.gross).toBe(0);
    expect(zeroCtcSlip.netPay).toBe(0);
    expect(zeroCtcSlip.netWords).toBe('Zero Only');
  });
});
