import {
  summarizeMovements,
  type FinancialMovement,
} from '../../src/core/money/financial-movements';
import {
  resolveFinancialCycle,
  createInitialCycleRules,
} from '../../src/features/financial-cycles/domain/financial-cycle';
import { salaryForecast } from '../../src/features/financial-summary/domain/financial-summary';

const row = (kind: FinancialMovement['kind'], amountCents: number): FinancialMovement => ({
  day: '2027-02-01',
  kind,
  amountCents,
});

describe('Motor financeiro', () => {
  it('separa a realização em caixa de compra, aporte, quitação e resgate', () => {
    expect(
      summarizeMovements([
        row('salary', 300000),
        row('otherIncome', 20000),
        row('cashConsumption', 30000),
        row('cashContribution', 100000),
        row('creditConsumption', 20000),
        row('creditContribution', 50000),
        row('invoicePayment', 10000),
        row('redemption', 25000),
      ]),
    ).toEqual({
      salaryCents: 300000,
      otherIncomeCents: 20000,
      incomeCents: 320000,
      cashConsumptionCents: 30000,
      creditConsumptionCents: 20000,
      consumptionCents: 50000,
      cashContributionCents: 100000,
      creditContributionCents: 50000,
      contributionCents: 150000,
      invoicePaymentCents: 10000,
      redemptionCents: 25000,
      outflowsCents: 140000,
      cashChangeCents: 205000,
    });
  });
  it('mantém déficit, sem transformar aporte ou dívida em receita', () => {
    expect(summarizeMovements([row('cashContribution', 100)]).cashChangeCents).toBe(-100);
    expect(summarizeMovements([row('creditContribution', 100)]).cashChangeCents).toBe(0);
  });
  it('rejeita valores monetários inválidos e overflow', () => {
    expect(() => summarizeMovements([row('salary', 0)])).toThrow();
    expect(() => summarizeMovements([row('salary', 0.5)])).toThrow();
    expect(() =>
      summarizeMovements([row('salary', Number.MAX_SAFE_INTEGER), row('otherIncome', 1)]),
    ).toThrow();
  });
  it('prevê salário manual independentemente de automação e considera competência ocupada', () => {
    const cycle = resolveFinancialCycle('2027-02-05', createInitialCycleRules());
    const rules = [
      { amountCents: 300000, receiptDay: 10, autoGenerate: false, effectiveFrom: '2027-01-01' },
    ];
    expect(salaryForecast(cycle, [], []).plannedCents).toBeNull();
    expect(salaryForecast(cycle, rules, [])).toEqual({
      plannedCents: 300000,
      pendingCents: 300000,
      schedule: [{ month: '2027-02', date: '2027-02-10', amountCents: 300000, occupied: false }],
    });
    expect(salaryForecast(cycle, rules, ['2027-02']).pendingCents).toBe(0);
  });
  it('usa vigência e limite civil do ciclo sem incluir o dia do ciclo seguinte', () => {
    const cycle = resolveFinancialCycle('2027-02-25', createInitialCycleRules(20));
    const rules = [
      { amountCents: 100, receiptDay: 31, autoGenerate: true, effectiveFrom: '2027-01-01' },
      { amountCents: 200, receiptDay: 20, autoGenerate: true, effectiveFrom: '2027-03-01' },
    ];
    expect(salaryForecast(cycle, rules, []).schedule).toEqual([
      { month: '2027-02', date: '2027-02-28', amountCents: 100, occupied: false },
    ]);
  });
});
