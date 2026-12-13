import {
  containsFinancialDate,
  createInitialCycleRules,
  nextFinancialCycle,
  previousFinancialCycle,
  resolveFinancialCycle,
  scheduleCycleRuleChange,
  validateCycleRules,
} from '../../src/features/financial-cycles/domain/financial-cycle';
import { addDays } from '../../src/core/dates/dates';

const rules = createInitialCycleRules(20);

describe('Ciclos financeiros', () => {
  it('classifica o dia anterior ao início do próximo ciclo', () => {
    const cycle = resolveFinancialCycle('2027-02-19', rules);
    expect(cycle.start).toBe('2027-01-20');
    expect(cycle.endInclusive).toBe('2027-02-19');
    expect(cycle.referenceMonth).toEqual({ year: 2027, month: 2 });
  });

  it('classifica a data exatamente na fronteira no novo ciclo', () => {
    const cycle = resolveFinancialCycle('2027-02-20', rules);
    expect(cycle.start).toBe('2027-02-20');
    expect(cycle.endExclusive).toBe('2027-03-20');
    expect(cycle.referenceMonth).toEqual({ year: 2027, month: 3 });
  });

  it('usa início inclusivo e fim exclusivo', () => {
    const cycle = resolveFinancialCycle('2027-02-01', rules);
    expect(containsFinancialDate(cycle, '2027-01-19')).toBe(false);
    expect(containsFinancialDate(cycle, cycle.start)).toBe(true);
    expect(containsFinancialDate(cycle, cycle.endInclusive)).toBe(true);
    expect(containsFinancialDate(cycle, cycle.endExclusive)).toBe(false);
  });

  it('identifica janeiro quando o ciclo começa no ano anterior', () => {
    const cycle = resolveFinancialCycle('2026-12-31', rules);
    expect(cycle.start).toBe('2026-12-20');
    expect(cycle.endInclusive).toBe('2027-01-19');
    expect(cycle.referenceMonth).toEqual({ year: 2027, month: 1 });
  });

  it('dia 1 coincide com o mês civil, inclusive em fevereiro bissexto', () => {
    const cycle = resolveFinancialCycle('2028-02-29', createInitialCycleRules(1));
    expect(cycle.start).toBe('2028-02-01');
    expect(cycle.endInclusive).toBe('2028-02-29');
    expect(cycle.referenceMonth).toEqual({ year: 2028, month: 2 });
  });

  it('dia 31 em abril é ajustado sem perder a configuração original', () => {
    const custom = createInitialCycleRules(31);
    const cycle = resolveFinancialCycle('2027-04-30', custom);
    expect(cycle.start).toBe('2027-04-30');
    expect(cycle.endExclusive).toBe('2027-05-31');
    expect(cycle.configuredStartDay).toBe(31);
    expect(nextFinancialCycle(cycle, custom).start).toBe('2027-05-31');
  });

  it('dias 30 e 31 em fevereiro comum são ajustados para 28', () => {
    for (const day of [30, 31]) {
      const cycle = resolveFinancialCycle('2027-02-28', createInitialCycleRules(day));
      expect(cycle.start).toBe('2027-02-28');
      expect(cycle.endExclusive).toBe(`2027-03-${day}`);
    }
  });

  it('dias 30 e 31 em fevereiro bissexto são ajustados para 29', () => {
    for (const day of [30, 31]) {
      const cycle = resolveFinancialCycle('2028-02-29', createInitialCycleRules(day));
      expect(cycle.start).toBe('2028-02-29');
      expect(cycle.endExclusive).toBe(`2028-03-${day}`);
    }
  });

  it('navega para ciclos anteriores e futuros sem depender de hoje', () => {
    const cycle = resolveFinancialCycle('2027-01-01', rules);
    const previous = previousFinancialCycle(cycle, rules);
    const next = nextFinancialCycle(cycle, rules);
    expect(previous.endExclusive).toBe(cycle.start);
    expect(next.start).toBe(cycle.endExclusive);
    expect(previousFinancialCycle(next, rules)).toEqual(cycle);
  });

  it('mudança para dia 5 preserva o ciclo vigente e cria transição contínua', () => {
    const updated = scheduleCycleRuleChange(rules, 5, '2027-02-10');
    expect(updated).toEqual([...rules, { startDay: 5, effectiveFrom: '2027-02-20' }]);
    expect(resolveFinancialCycle('2027-02-10', updated)).toEqual(
      resolveFinancialCycle('2027-02-10', rules),
    );
    const transition = resolveFinancialCycle('2027-02-20', updated);
    expect(transition.start).toBe('2027-02-20');
    expect(transition.endExclusive).toBe('2027-03-05');
    expect(nextFinancialCycle(transition, updated).start).toBe('2027-03-05');
  });

  it('mudança para dia 25 pode produzir dois ciclos com o mesmo mês e IDs distintos', () => {
    const updated = scheduleCycleRuleChange(rules, 25, '2027-02-10');
    const previous = resolveFinancialCycle('2027-02-19', updated);
    const transition = nextFinancialCycle(previous, updated);
    expect(transition.start).toBe('2027-02-20');
    expect(transition.endInclusive).toBe('2027-02-24');
    expect(transition.referenceMonth).toEqual(previous.referenceMonth);
    expect(transition.id).not.toBe(previous.id);
    expect(nextFinancialCycle(transition, updated).start).toBe('2027-02-25');
  });

  it('classifica lançamentos retroativos pela regra histórica', () => {
    const updated = scheduleCycleRuleChange(rules, 5, '2027-02-10');
    expect(resolveFinancialCycle('2026-11-10', updated)).toEqual(
      resolveFinancialCycle('2026-11-10', rules),
    );
  });

  it('permite nova mudança após a vigência da anterior', () => {
    const updated = scheduleCycleRuleChange(rules, 5, '2027-02-10');
    const later = scheduleCycleRuleChange(updated, 1, '2027-03-10');
    expect(later[2]).toEqual({ startDay: 1, effectiveFrom: '2027-04-05' });
    const transition = resolveFinancialCycle('2027-04-05', later);
    expect(transition.endExclusive).toBe('2027-05-01');
    expect(resolveFinancialCycle('2027-02-20', later)).toEqual(
      resolveFinancialCycle('2027-02-20', updated),
    );
  });

  it('não cria vigência redundante e permite revisar ou cancelar mudança pendente', () => {
    expect(scheduleCycleRuleChange(rules, 20, '2027-02-10')).toEqual(rules);
    const updated = scheduleCycleRuleChange(rules, 5, '2027-02-10');
    const revised = scheduleCycleRuleChange(updated, 10, '2027-02-11');
    expect(revised).toEqual([...rules, { startDay: 10, effectiveFrom: '2027-02-20' }]);
    expect(resolveFinancialCycle('2027-02-19', revised)).toEqual(
      resolveFinancialCycle('2027-02-19', rules),
    );
    expect(scheduleCycleRuleChange(revised, 20, '2027-02-11')).toEqual(rules);
  });

  it('rejeita dias, datas e regras inválidas', () => {
    for (const day of [0, 32, 1.5, NaN]) {
      expect(() => createInitialCycleRules(day)).toThrow(RangeError);
    }
    expect(() => resolveFinancialCycle('2027-02-30', rules)).toThrow(RangeError);
    expect(() => validateCycleRules([])).toThrow();
    expect(() => validateCycleRules([{ startDay: 20, effectiveFrom: '2027-01-20' }])).toThrow();
    expect(() =>
      validateCycleRules([...rules, { startDay: 5, effectiveFrom: '2027-02-19' }]),
    ).toThrow();
    expect(() => validateCycleRules([...rules, { startDay: 5, effectiveFrom: null }])).toThrow();
  });

  it('todos os dias em dois anos pertencem a exatamente um ciclo para cada dia configurável', () => {
    for (let day = 1; day <= 31; day += 1) {
      const custom = createInitialCycleRules(day);
      let date = '2027-01-01';
      let previous = resolveFinancialCycle(date, custom);
      while (date < '2029-01-01') {
        const current = resolveFinancialCycle(date, custom);
        if (!containsFinancialDate(current, date)) throw new Error(`Data sem ciclo: ${date}`);
        if (previous.id !== current.id && previous.endExclusive !== current.start) {
          throw new Error(`Lacuna ou sobreposição: ${date}`);
        }
        previous = current;
        date = addDays(date, 1);
      }
    }
  });

  it('preserva continuidade para todas as combinações de dias na transição de fevereiro', () => {
    for (let oldDay = 1; oldDay <= 31; oldDay += 1) {
      const original = createInitialCycleRules(oldDay);
      const current = resolveFinancialCycle('2028-02-15', original);
      for (let newDay = 1; newDay <= 31; newDay += 1) {
        const updated = scheduleCycleRuleChange(original, newDay, '2028-02-15');
        expect(resolveFinancialCycle('2028-02-15', updated)).toEqual(current);
        const transition = nextFinancialCycle(current, updated);
        expect(transition.start).toBe(current.endExclusive);
        expect(previousFinancialCycle(transition, updated)).toEqual(current);
        expect(nextFinancialCycle(transition, updated).start).toBe(transition.endExclusive);
      }
    }
  });
});
