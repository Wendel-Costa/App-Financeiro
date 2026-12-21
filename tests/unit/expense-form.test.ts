import {
  draftFromExpense,
  hasExpenseDraftChanges,
  expenseFromDraft,
  formatExpenseAmount,
  newExpenseDraft,
  parseExpenseDate,
} from '../../src/features/expenses/domain/expense-form';
const today = '2027-02-19';
const categoryId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';
const draft = {
  ...newExpenseDraft(today),
  name: ' Mercado ',
  amount: '1.234,56',
  categoryId,
  paymentMethod: 'cash' as const,
};
describe('Formulário de gastos', () => {
  it('inicia com data de hoje em português e nenhuma forma de pagamento', () => {
    expect(newExpenseDraft(today)).toEqual({
      date: '19/02/2027',
      name: '',
      amount: '',
      categoryId: null,
      paymentMethod: null,
      accountId: null,
      description: '',
    });
  });
  it('converte data brasileira válida e rejeita dias inexistentes', () => {
    expect(parseExpenseDate('29/02/2028')).toBe('2028-02-29');
    expect(() => parseExpenseDate('29/02/2027')).toThrow();
    expect(() => parseExpenseDate('2027-02-19')).toThrow();
  });
  it('formata reais sem alterar valores inválidos durante a edição', () => {
    expect(formatExpenseAmount('1234,5')).toBe('1.234,50');
    expect(formatExpenseAmount('1,234')).toBe('1,234');
  });
  it('converte o formulário para centavos e permite dinheiro sem conta', () => {
    expect(expenseFromDraft(draft, today)).toEqual({
      date: today,
      name: 'Mercado',
      amountCents: 123456,
      categoryId,
      paymentMethod: 'cash',
      accountId: null,
      description: '',
      kind: 'expense',
    });
  });
  it('exige categoria e conta quando aplicável', () => {
    expect(() => expenseFromDraft({ ...draft, categoryId: null }, today)).toThrow();
    expect(() => expenseFromDraft({ ...draft, paymentMethod: 'pix' }, today)).toThrow();
    expect(expenseFromDraft({ ...draft, paymentMethod: 'pix', accountId }, today).accountId).toBe(
      accountId,
    );
  });
  it('bloqueia data futura e crédito sem cartão', () => {
    expect(() => expenseFromDraft({ ...draft, date: '20/02/2027' }, today)).toThrow();
    expect(() => expenseFromDraft({ ...draft, paymentMethod: 'credit' }, today)).toThrow();
    expect(
      expenseFromDraft({ ...draft, paymentMethod: 'credit', cardId: accountId, accountId }, today),
    ).toEqual(
      expect.objectContaining({ cardId: accountId, accountId: null, paymentMethod: 'credit' }),
    );
  });
});

describe('Rascunho e edição de gastos', () => {
  it('preserva valores exatos e referências históricas na edição', () => {
    const input = expenseFromDraft({ ...draft, paymentMethod: 'pix', accountId }, today);
    const initial = draftFromExpense(input);
    expect(initial.amount).toBe('1.234,56');
    expect(expenseFromDraft(initial, today)).toEqual(input);
    expect(hasExpenseDraftChanges({ ...initial }, initial)).toBe(false);
  });
  it('detecta mudança em cada campo e não considera os padrões como preenchimento', () => {
    const initial = newExpenseDraft(today);
    expect(hasExpenseDraftChanges({ ...initial }, initial)).toBe(false);
    for (const patch of [
      { name: 'Mercado' },
      { amount: '1' },
      { date: '' },
      { categoryId },
      { paymentMethod: 'cash' as const },
      { accountId },
      { description: 'x' },
    ]) {
      expect(hasExpenseDraftChanges({ ...initial, ...patch }, initial)).toBe(true);
    }
  });
});
