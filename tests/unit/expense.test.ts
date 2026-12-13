import {
  assertManualExpense,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  validateExpense,
  type ExpenseInput,
} from '../../src/features/expenses/domain/expense';
const valid: ExpenseInput = {
  date: '2027-02-19',
  name: 'Mercado',
  categoryId: '00000000-0000-4000-8000-000000000001',
  paymentMethod: 'cash',
  amountCents: 12345,
  accountId: null,
  description: '',
  kind: 'expense',
};
const today = '2027-02-20';
describe('Domínio de gastos', () => {
  it('mantém as cinco formas de pagamento e os nomes em português', () => {
    expect(PAYMENT_METHODS.map((method) => PAYMENT_LABELS[method])).toEqual([
      'Débito',
      'Crédito',
      'Pix',
      'Dinheiro',
      'Boleto',
    ]);
  });
  it('normaliza nome e descrição sem modificar centavos', () => {
    expect(validateExpense({ ...valid, name: ' Mercado ', description: ' teste ' }, today)).toEqual(
      { ...valid, description: 'teste' },
    );
  });
  it('rejeita datas inválidas ou futuras', () => {
    for (const date of ['2027-02-30', '2027-02-21'])
      expect(() => validateExpense({ ...valid, date }, today)).toThrow();
  });
  it('exige valor positivo em centavos seguros', () => {
    for (const amountCents of [0, -1, 1.2, NaN, Number.MAX_SAFE_INTEGER + 1])
      expect(() => validateExpense({ ...valid, amountCents }, today)).toThrow();
  });
  it('exige nome e categoria válidos', () => {
    expect(() => validateExpense({ ...valid, name: ' ' }, today)).toThrow();
    expect(() => validateExpense({ ...valid, categoryId: 'invalid' }, today)).toThrow();
  });
  it('dinheiro dispensa conta; débito, Pix e boleto exigem conta', () => {
    expect(validateExpense(valid, today).accountId).toBeNull();
    for (const paymentMethod of ['debit', 'pix', 'boleto'] as const)
      expect(() => validateExpense({ ...valid, paymentMethod }, today)).toThrow();
  });
  it('não permite persistência independente de crédito e investimento', () => {
    expect(() => assertManualExpense(valid)).not.toThrow();
    expect(() => assertManualExpense({ ...valid, paymentMethod: 'credit' })).toThrow();
    expect(() => assertManualExpense({ ...valid, kind: 'investment' })).toThrow();
  });
});
