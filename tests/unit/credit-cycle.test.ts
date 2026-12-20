import { addDays } from '../../src/core/dates/dates';
import {
  assertAvailableCredit,
  invoiceStatus,
  resolveCreditCycle,
} from '../../src/features/credit-invoices/domain/credit-cycle';
const calendar = { closingDay: 20, dueDay: 25, closingInclusive: true };
describe('Ciclos de crédito', () => {
  it('inclui o dia de fechamento por padrão e atribui a compra seguinte à próxima fatura', () => {
    expect(resolveCreditCycle('2027-01-10', calendar)).toEqual({
      start: '2026-12-21',
      endExclusive: '2027-01-21',
      closingDate: '2027-01-20',
      dueDate: '2027-01-25',
    });
    expect(resolveCreditCycle('2027-01-20', calendar).closingDate).toBe('2027-01-20');
    expect(resolveCreditCycle('2027-01-21', calendar).closingDate).toBe('2027-02-20');
  });
  it('quando exclusivo, a compra do próprio fechamento entra na fatura seguinte', () => {
    const rule = { ...calendar, closingInclusive: false };
    expect(resolveCreditCycle('2027-01-19', rule).endExclusive).toBe('2027-01-20');
    expect(resolveCreditCycle('2027-01-20', rule)).toEqual({
      start: '2027-01-20',
      endExclusive: '2027-02-20',
      closingDate: '2027-02-20',
      dueDate: '2027-02-25',
    });
  });
  it('muda o vencimento para o mês seguinte quando configurado antes ou no mesmo dia do fechamento', () => {
    expect(resolveCreditCycle('2026-12-20', { ...calendar, dueDay: 5 }).dueDate).toBe('2027-01-05');
    expect(resolveCreditCycle('2026-12-20', { ...calendar, dueDay: 20 }).dueDate).toBe(
      '2027-01-20',
    );
  });
  it('preserva o dia original 31 e ajusta fevereiro, inclusive bissexto', () => {
    const rule = { closingDay: 31, dueDay: 5, closingInclusive: true };
    expect(resolveCreditCycle('2027-02-28', rule).closingDate).toBe('2027-02-28');
    expect(resolveCreditCycle('2027-03-01', rule).closingDate).toBe('2027-03-31');
    expect(resolveCreditCycle('2028-02-29', rule).closingDate).toBe('2028-02-29');
    expect(
      resolveCreditCycle('2027-02-10', { ...calendar, closingDay: 30, dueDay: 31 }).dueDate,
    ).toBe('2027-02-28');
  });
  it('não deixa lacunas ou sobreposições entre os ciclos ao percorrer um ano bissexto', () => {
    for (const closingInclusive of [true, false]) {
      const rule = { closingDay: 31, dueDay: 10, closingInclusive };
      let day = '2028-01-01';
      let previous = resolveCreditCycle(day, rule);
      for (let i = 0; i < 366; i++) {
        const current = resolveCreditCycle(day, rule);
        expect(day >= current.start && day < current.endExclusive).toBe(true);
        if (current.closingDate !== previous.closingDate)
          expect(current.start).toBe(previous.endExclusive);
        previous = current;
        day = addDays(day, 1);
      }
    }
  });
  it('diferencia abertura, espera e atraso sem inferir pagamento por data', () => {
    const invoice = { ...resolveCreditCycle('2027-01-10', calendar), paidOn: null };
    expect(invoiceStatus(invoice, '2027-01-20')).toBe('open');
    expect(invoiceStatus(invoice, '2027-01-21')).toBe('closed');
    expect(invoiceStatus(invoice, '2027-01-25')).toBe('closed');
    expect(invoiceStatus(invoice, '2027-01-26')).toBe('overdue');
    expect(invoiceStatus({ ...invoice, paidOn: addDays('2027-01-24', 0) }, '2027-01-26')).toBe(
      'paid',
    );
  });
  it('rejeita datas e calendários inválidos e aceita igualdade exata do limite', () => {
    expect(() => resolveCreditCycle('2027-02-29', calendar)).toThrow();
    expect(() => resolveCreditCycle('2027-01-01', { ...calendar, closingDay: 0 })).toThrow();
    expect(() => assertAvailableCredit(100000, 85000, 15000)).not.toThrow();
    expect(() => assertAvailableCredit(100000, 85000, 20000)).toThrow(/R\$ 50,00/);
  });
});
