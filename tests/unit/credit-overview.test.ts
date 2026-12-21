import { parseFinancialDate } from '../../src/core/dates/dates';
import type { CreditCard } from '../../src/features/credit-cards/domain/credit-card';
import { creditLimit } from '../../src/features/credit-cards/domain/credit-limit';
import {
  creditOverview,
  summarizeLimits,
} from '../../src/features/credit-cards/domain/credit-overview';
import {
  resolveCreditCycle,
  type InvoiceLine,
} from '../../src/features/credit-invoices/domain/credit-cycle';
import { createInitialCycleRules } from '../../src/features/financial-cycles/domain/financial-cycle';

const card: CreditCard = {
  id: 'a',
  name: 'Banco A',
  limitCents: 100000,
  archived: false,
  accountId: 'a1',
  paymentAccountId: 'a1',
  closingDay: 20,
  dueDay: 25,
  closingInclusive: true,
  autoPay: false,
  color: null,
  createdAt: '',
  updatedAt: '',
};
const second = { ...card, id: 'b', name: 'Banco B', limitCents: 300000 };
const old = { ...card, id: 'c', name: 'Banco C', archived: true };
const rules = createInitialCycleRules(20);
const limits = [
  creditLimit('a', 100000, 20000),
  creditLimit('b', 300000, 180000),
  creditLimit('c', 100000, 2000),
];
function invoice(
  id: string,
  cardId: string,
  date: string,
  totalCents: number,
  paidOn: string | null = null,
): InvoiceLine {
  return {
    id,
    cardId,
    ...resolveCreditCycle(date, card),
    totalCents,
    paidOn: paidOn ? parseFinancialDate(paidOn) : null,
  };
}
describe('Visão de crédito', () => {
  it('pondera o percentual pelos limites ativos e separa dívidas arquivadas', () => {
    const result = creditOverview(
      [card, second, old],
      limits,
      [invoice('old', 'c', '2027-01-02', 2000)],
      rules,
      '2027-02-01',
      null,
    );
    expect(result.limits).toEqual({
      limitCents: 400000,
      usedCents: 200000,
      availableCents: 200000,
      percent: 50,
      excessCents: 0,
    });
    expect(result.archivedCents).toBe(2000);
    expect(result.overdueCents).toBe(2000);
    expect(result.pending[0]?.card.id).toBe('c');
  });
  it('não desconta o excesso de um cartão do disponível de outro', () => {
    expect(
      summarizeLimits([card, second], [creditLimit('a', 100000, 110000), limits[1]!]),
    ).toMatchObject({ availableCents: 120000, excessCents: 10000 });
  });
  it('não cria dados na primeira abertura e evita divisão por zero', () => {
    expect(creditOverview([], [], [], [], '2027-02-01', null)).toMatchObject({
      limits: null,
      forecast: null,
      pending: [],
      paid: [],
    });
    expect(
      summarizeLimits([{ ...card, limitCents: 0 }], [creditLimit('a', 0, 0)]).percent,
    ).toBeNull();
    expect(() => summarizeLimits([card], [])).toThrow(/indisponível/);
  });
  it('separa faturas por cartão e ordena pendentes por vencimento e pagas por quitação', () => {
    const data = [
      invoice('next', 'a', '2027-02-08', 100),
      invoice('paid', 'a', '2026-11-05', 200, '2026-11-25'),
      invoice('other', 'b', '2026-10-01', 500),
      invoice('late', 'a', '2026-12-01', 110),
      invoice('recent', 'a', '2027-01-05', 900, '2027-01-18'),
    ];
    const r = creditOverview([card, second], limits, data, rules, '2027-01-24', 'a');
    expect(r.pending.map((item) => item.id)).toEqual(['late', 'next']);
    expect(r.paid.map((item) => item.id)).toEqual(['recent', 'paid']);
    expect(r.overdueCents).toBe(110);
    expect(r.limits?.availableCents).toBe(80000);
    expect(r.forecast?.nextCents).toBe(100);
    expect(r.paid[0]?.period).toBe('previous');
  });
  it('distingue o dia do vencimento, a competência seguinte e o total futuro', () => {
    const data = [
      invoice('one', 'a', '2027-01-10', 900),
      invoice('two', 'a', '2027-02-10', 500),
      invoice('three', 'a', '2027-03-10', 700),
    ];
    const result = creditOverview([card], limits, data, rules, '2027-01-25', null);
    expect(result.forecast).toMatchObject({ currentCents: 900, nextCents: 500, futureCents: 1200 });
    expect(result.pending[0]?.status).toBe('closed');
    expect(result.overdueCents).toBe(0);
    expect(creditOverview([card], limits, data, rules, '2027-01-26', null).overdueCents).toBe(900);
  });
  it('respeita mudança programada de ciclo e a fronteira exclusiva', () => {
    const changing = [...rules, { startDay: 5, effectiveFrom: '2027-02-20' }];
    const base = invoice('one', 'a', '2027-01-21', 2500);
    const data = [
      { ...base, dueDate: parseFinancialDate('2027-02-20') },
      { ...base, id: 'two', dueDate: parseFinancialDate('2027-03-05') },
    ];
    const r = creditOverview([card], limits, data, changing, '2027-02-19', null);
    expect(r.forecast).toMatchObject({ currentCents: 0, nextCents: 2500, futureCents: 5000 });
    expect(r.forecast?.next.endExclusive).toBe('2027-03-05');
  });
});
