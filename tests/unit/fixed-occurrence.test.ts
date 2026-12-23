import {
  occurrenceStatus,
  summarizeOccurrences,
  withFixedReserves,
  type FixedOccurrence,
} from '../../src/features/fixed-expenses/domain/fixed-occurrence';

const item: FixedOccurrence = {
  id: 1,
  version: 1,
  fixedExpenseId: 'academy',
  revisionId: 1,
  month: '2027-02',
  dueDate: '2027-02-05',
  cycleStart: '2027-01-20',
  amountCents: 10000,
  reservedCents: 10000,
  name: 'Academia',
  categoryId: 'health',
  paymentMethod: 'cash',
  accountId: null,
  cardId: null,
  notes: '',
  state: 'pending',
  autoPay: false,
  manualOnly: false,
  adjusted: false,
  reserveEnabled: true,
  expenseId: null,
  invoiceId: null,
  action: null,
  paidOn: null,
  warning: null,
};

describe('orçamento dos gastos fixos', () => {
  it('reserva R$ 100 no ciclo e mantém a disponibilidade ao pagar', () => {
    const before = withFixedReserves(300000, 0, 10000);
    const after = withFixedReserves(290000, 10000, 0);
    expect(before.availableCashCents).toBe(290000);
    expect(before.committedCents).toBe(10000);
    expect(after.availableCashCents).toBe(before.availableCashCents);
    expect(after.committedCents).toBe(before.committedCents);
  });
  it('aplica o caso integrado com saídas, reserva e quitação da fatura', () => {
    const before = withFixedReserves(240000, 130000, 10000);
    const paid = withFixedReserves(230000, 140000, 0);
    const settled = withFixedReserves(210000, 160000, 0);
    expect(before).toMatchObject({ availableCashCents: 230000, committedCents: 140000 });
    expect(paid).toMatchObject({ availableCashCents: 230000, committedCents: 140000 });
    expect(settled).toMatchObject({ availableCashCents: 210000, committedCents: 160000 });
  });
  it('preserva saldo desconhecido e déficit', () => {
    expect(withFixedReserves(null, 0, 10000).availableCashCents).toBeNull();
    expect(withFixedReserves(1000, 0, 10000).availableCashCents).toBe(-9000);
  });
  it('recusa perda de precisão nos totais', () => {
    expect(() => withFixedReserves(1, Number.MAX_SAFE_INTEGER, 1)).toThrow();
    expect(() => withFixedReserves(-Number.MAX_SAFE_INTEGER, 0, 1)).toThrow();
  });
  it('só marca atraso a partir do dia seguinte ao vencimento', () => {
    expect(occurrenceStatus(item, '2027-02-04')).toBe('pending');
    expect(occurrenceStatus(item, '2027-02-05')).toBe('pending');
    expect(occurrenceStatus(item, '2027-02-06')).toBe('overdue');
    expect(occurrenceStatus({ ...item, state: 'paid' }, '2027-02-06')).toBe('paid');
  });
  it('separa crédito, reservas, atrasos e baixas e exclui cobranças canceladas', () => {
    const result = summarizeOccurrences(
      [
        item,
        { ...item, id: 2, state: 'paid', reservedCents: 0, amountCents: 5000 },
        {
          ...item,
          id: 3,
          paymentMethod: 'credit',
          reservedCents: 0,
          amountCents: 2000,
          dueDate: '2027-02-10',
        },
        { ...item, id: 4, state: 'cancelled', reservedCents: 0 },
        { ...item, id: 5, state: 'withdrawn', reservedCents: 0 },
      ],
      '2027-02-06',
    );
    expect(result).toEqual({
      plannedCents: 17000,
      paidCents: 5000,
      pendingCents: 12000,
      reservedCents: 10000,
      overdueCents: 10000,
      pendingCreditCents: 2000,
    });
  });
});
