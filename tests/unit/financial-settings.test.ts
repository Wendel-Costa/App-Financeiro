import {
  DEFAULT_AUTOMATIONS,
  parseDayInput,
  parseSalaryInput,
  planSalaryChange,
  salaryRuleOn,
  validateAutomations,
  validateSalaryRules,
} from '../../src/features/settings/domain/financial-settings';

const salary = { amountCents: 300000, receiptDay: 20, autoGenerate: true };
const initial = { ...salary, effectiveFrom: '2027-01-10' };

describe('Configurações financeiras', () => {
  it('valida dias de 1 a 31 sem aceitar decimais ou texto', () => {
    expect(parseDayInput(' 01 ')).toBe(1);
    expect(parseDayInput('31')).toBe(31);
    for (const invalid of ['', '0', '32', '1.5', '1e1', 'abc'])
      expect(() => parseDayInput(invalid)).toThrow();
  });
  it('converte salário para centavos e mantém dia independente', () => {
    expect(parseSalaryInput('3.000,00', '15', false)).toEqual({
      amountCents: 300000,
      receiptDay: 15,
      autoGenerate: false,
    });
    expect(() => parseSalaryInput('0', '20', true)).toThrow();
    expect(() => parseSalaryInput('-1,00', '20', true)).toThrow();
  });
  it('primeira configuração vale a partir de hoje', () => {
    expect(planSalaryChange([], salary, '2027-01-10')).toEqual(initial);
    expect(salaryRuleOn([initial], '2027-01-09')).toBeNull();
  });
  it('alteração posterior tem vigência no dia seguinte', () => {
    const next = planSalaryChange([initial], { ...salary, amountCents: 350000 }, '2027-01-31');
    expect(next?.effectiveFrom).toBe('2027-02-01');
    if (!next) throw new Error('Regra ausente');
    expect(salaryRuleOn([initial, next], '2027-01-31')).toEqual(initial);
    expect(salaryRuleOn([initial, next], '2027-02-01')).toEqual(next);
  });
  it('não cria nova regra quando os dados são iguais', () => {
    expect(planSalaryChange([initial], salary, '2027-02-01')).toBeNull();
  });
  it('permite substituir somente uma mudança ainda não vigente', () => {
    const pending = { ...salary, amountCents: 350000, effectiveFrom: '2027-02-01' };
    expect(
      planSalaryChange([initial, pending], { ...salary, autoGenerate: false }, '2027-01-31')
        ?.effectiveFrom,
    ).toBe('2027-02-01');
    expect(() => planSalaryChange([initial, pending], salary, '2027-01-20')).toThrow();
  });
  it('rejeita regras fora de ordem e datas inválidas', () => {
    expect(() => validateSalaryRules([initial, initial])).toThrow();
    expect(() => validateSalaryRules([{ ...initial, effectiveFrom: '2027-02-30' }])).toThrow();
  });
  it('possui padrões de automação independentes', () => {
    expect(DEFAULT_AUTOMATIONS).toEqual({
      autoPayInvoices: true,
      reserveFixedExpenses: true,
      autoPayFixedExpenses: false,
    });
    expect(() => validateAutomations(DEFAULT_AUTOMATIONS)).not.toThrow();
  });
});
