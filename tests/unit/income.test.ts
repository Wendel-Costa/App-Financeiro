import {
  dueSalaries,
  validateIncome,
  validateOpening,
  type IncomeInput,
} from '../../src/features/income/domain/income';
const rule = {
  amountCents: 300000,
  receiptDay: 20,
  autoGenerate: true,
  effectiveFrom: '2027-01-01',
};
const input: IncomeInput = {
  date: '2027-01-20',
  kind: 'extra',
  description: '',
  amountCents: 100,
  accountId: null,
};

describe('Entradas e salário', () => {
  it('valida saldo inicial assinado sem aceitar data futura', () => {
    expect(() =>
      validateOpening({ startDate: '2027-01-01', amountCents: -100 }, '2027-01-20'),
    ).not.toThrow();
    expect(() =>
      validateOpening({ startDate: '2027-01-21', amountCents: 0 }, '2027-01-20'),
    ).toThrow();
    expect(() =>
      validateOpening({ startDate: '2027-01-01', amountCents: 0.1 }, '2027-01-20'),
    ).toThrow();
  });
  it('valida entrada positiva e efetivamente recebida', () => {
    expect(validateIncome(input, '2027-01-20').description).toBe('Renda extra');
    expect(() => validateIncome({ ...input, amountCents: 0 }, '2027-01-20')).toThrow();
    expect(() => validateIncome(input, '2027-01-19')).toThrow();
    expect(() => validateIncome({ ...input, date: '2027-02-30' }, '2027-03-01')).toThrow();
  });
  it('não gera salários anteriores ao controle ou à primeira regra', () => {
    expect(dueSalaries([rule], '2027-01-21', '2027-02-19')).toEqual([]);
    expect(
      dueSalaries([{ ...rule, effectiveFrom: '2027-01-21' }], '2027-01-01', '2027-01-31'),
    ).toEqual([]);
  });
  it('respeita a regra histórica e o dia original 31', () => {
    expect(
      dueSalaries(
        [
          { ...rule, receiptDay: 31 },
          { ...rule, receiptDay: 31, amountCents: 400000, effectiveFrom: '2027-02-01' },
        ],
        '2027-01-01',
        '2027-03-31',
      ).map((s) => [s.date, s.rule.amountCents]),
    ).toEqual([
      ['2027-01-31', 300000],
      ['2027-02-28', 400000],
      ['2027-03-31', 400000],
    ]);
  });
  it('não duplica competência quando o dia de recebimento muda', () => {
    expect(
      dueSalaries(
        [rule, { ...rule, receiptDay: 25, effectiveFrom: '2027-01-21' }],
        '2027-01-01',
        '2027-02-25',
      ).map((s) => s.date),
    ).toEqual(['2027-01-20', '2027-02-25']);
  });
  it('ignora meses desativados e retoma apenas em datas elegíveis', () => {
    expect(
      dueSalaries(
        [
          { ...rule, autoGenerate: false },
          { ...rule, effectiveFrom: '2027-02-21' },
        ],
        '2027-01-01',
        '2027-03-20',
      ).map((s) => s.date),
    ).toEqual(['2027-03-20']);
  });
});
