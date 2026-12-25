import { calculateCycleCarryover } from '../../src/core/money/cycle-carryover';
import {
  summarizeMovements,
  type FinancialMovement,
} from '../../src/core/money/financial-movements';
import { addDays } from '../../src/core/dates/dates';
import {
  createInitialCycleRules,
  scheduleCycleRuleChange,
} from '../../src/features/financial-cycles/domain/financial-cycle';
import {
  MAX_REPORT_BUCKETS,
  reportBuckets,
  reportPeriod,
  summarizeReport,
} from '../../src/features/reports/domain/financial-report';

describe('Períodos de relatórios — C33', () => {
  it('valida datas civis, intervalo invertido e período inteiramente futuro', () => {
    expect(() => reportPeriod('2027-02-29', '2027-03-01', '2027-03-01')).toThrow();
    expect(() => reportPeriod('2027-02-10', '2027-02-09', '2027-02-20')).toThrow(/inicial/);
    expect(() => reportPeriod('2027-02-11', '2027-02-12', '2027-02-10')).toThrow(/futuro/);
  });

  it('recorta o fim futuro e não fabrica pontos em dias ainda não realizados', () => {
    const period = reportPeriod('2027-02-08', '2027-02-14', '2027-02-10');
    expect(period).toMatchObject({
      from: '2027-02-08',
      through: '2027-02-10',
      requestedThrough: '2027-02-14',
      truncated: true,
    });
    expect(reportBuckets(period, 'day', []).map(({ from, through }) => [from, through])).toEqual([
      ['2027-02-08', '2027-02-08'],
      ['2027-02-09', '2027-02-09'],
      ['2027-02-10', '2027-02-10'],
    ]);
  });

  it('agrupa mês civil com limites parciais e fevereiro bissexto, sem lacunas', () => {
    const period = reportPeriod('2028-01-27', '2028-03-02', '2028-03-10');
    expect(reportBuckets(period, 'month', []).map(({ from, through }) => [from, through])).toEqual([
      ['2028-01-27', '2028-01-31'],
      ['2028-02-01', '2028-02-29'],
      ['2028-03-01', '2028-03-02'],
    ]);
  });

  it('mantém ciclo real de transição e identifica recortes por suas datas reais', () => {
    const rules = scheduleCycleRuleChange(createInitialCycleRules(20), 25, '2027-02-10');
    const period = reportPeriod('2027-02-19', '2027-03-03', '2027-03-03');
    expect(
      reportBuckets(period, 'cycle', rules).map(({ from, through, cycle }) => [
        from,
        through,
        cycle?.start,
      ]),
    ).toEqual([
      ['2027-02-19', '2027-02-19', '2027-01-20'],
      ['2027-02-20', '2027-02-24', '2027-02-20'],
      ['2027-02-25', '2027-03-03', '2027-02-25'],
    ]);
  });

  it('respeita início dia 31 em meses curtos sem perder a regra', () => {
    const period = reportPeriod('2028-02-27', '2028-04-01', '2028-04-01');
    expect(
      reportBuckets(period, 'cycle', createInitialCycleRules(31)).map(
        ({ from, through, cycle }) => [from, through, cycle?.start],
      ),
    ).toEqual([
      ['2028-02-27', '2028-02-28', '2028-01-31'],
      ['2028-02-29', '2028-03-30', '2028-02-29'],
      ['2028-03-31', '2028-04-01', '2028-03-31'],
    ]);
  });

  it('limita pontos antes da consulta e exige configuração só para agrupamento por ciclos', () => {
    const start = '2027-01-01';
    const last = addDays(start, MAX_REPORT_BUCKETS - 1);
    expect(reportBuckets(reportPeriod(start, last, last), 'day', [])).toHaveLength(
      MAX_REPORT_BUCKETS,
    );
    const tooFar = addDays(last, 1);
    expect(() => reportBuckets(reportPeriod(start, tooFar, tooFar), 'day', [])).toThrow(
      /muitos pontos/,
    );
    expect(() => reportBuckets(reportPeriod(start, last, last), 'cycle', [])).toThrow(/Configure/);
    expect(reportBuckets(reportPeriod(start, tooFar, tooFar), 'month', []).length).toBeLessThan(
      MAX_REPORT_BUCKETS,
    );
  });
});

describe('Composição de séries — C33', () => {
  it('mantém atividade bruta antes da abertura e transporta somente caixa conhecido', () => {
    const period = reportPeriod('2027-02-01', '2027-02-04', '2027-02-04');
    const movements: FinancialMovement[] = [
      { day: '2027-02-04', kind: 'redemption', amountCents: 2500 },
      { day: '2027-02-01', kind: 'cashConsumption', amountCents: 15000 },
      { day: '2027-02-03', kind: 'cashContribution', amountCents: 20000 },
      { day: '2027-02-03', kind: 'creditConsumption', amountCents: 4000 },
    ];
    const carryover = calculateCycleCarryover({ kind: 'opening', amountCents: 10000 }, 2500, 20000);
    const flows = summarizeMovements(movements);
    const result = summarizeReport(period, reportBuckets(period, 'day', []), {
      movements,
      cash: {
        opening: { startDate: '2027-02-02', amountCents: 10000 },
        cashCents: -7500,
        carryover,
        outflowsCents: 20000,
        cycleFlows: flows,
      },
    });
    expect(result.cash).toEqual({
      openingCents: null,
      closingCents: -7500,
      trackedFrom: '2027-02-02',
      trackedOpeningCents: 10000,
      trackedInflowsCents: 2500,
      trackedOutflowsCents: 20000,
      trackedChangeCents: -17500,
    });
    expect(result.flows.consumptionCents).toBe(19000);
    expect(result.flows.cashChangeCents).toBe(-32500);
    expect(result.series.map((row) => row.cash.closingCents)).toEqual([null, 10000, -10000, -7500]);
    expect(result.series[2]?.flows.creditConsumptionCents).toBe(4000);
    expect(result.series[3]?.cash.openingCents).toBe(-10000);
    expect(result.series[3]?.flows.incomeCents).toBe(0);
  });

  it('não transforma ausência de saldo inicial em zero mesmo com receitas recebidas', () => {
    const period = reportPeriod('2027-02-01', '2027-02-02', '2027-02-02');
    const movements: FinancialMovement[] = [
      { day: '2027-02-02', kind: 'salary', amountCents: 5000 },
    ];
    const result = summarizeReport(period, reportBuckets(period, 'day', []), {
      movements,
      cash: {
        opening: null,
        cashCents: null,
        carryover: calculateCycleCarryover({ kind: 'unknown' }, 5000, 0),
        outflowsCents: 0,
        cycleFlows: summarizeMovements(movements),
      },
    });
    expect(result.flows.salaryCents).toBe(5000);
    expect(result.cash).toEqual({
      openingCents: null,
      closingCents: null,
      trackedFrom: null,
      trackedOpeningCents: null,
      trackedInflowsCents: null,
      trackedOutflowsCents: null,
      trackedChangeCents: null,
    });
    expect(result.series[1]?.cash.closingCents).toBeNull();
  });
});
