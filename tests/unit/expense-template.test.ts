import {
  expenseFromTemplate,
  hasTemplateChanges,
  initialQuickDraft,
  needsQuickForm,
  newTemplateDraft,
  templateDraftFromExpense,
  templateDraftFromModel,
  templateFromDraft,
  validateTemplate,
  type TemplateInput,
} from '../../src/features/expense-templates/domain/expense-template';
import { canEditExpense, type Expense } from '../../src/features/expenses/domain/expense';
const today = '2026-12-19';
const categoryId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';
const fixed: TemplateInput = {
  name: 'Almoço',
  amount: { mode: 'fixed', value: 2000 },
  category: { mode: 'fixed', value: categoryId },
  payment: { mode: 'fixed', value: 'pix' },
  account: { mode: 'fixed', value: accountId },
  description: { mode: 'fixed', value: '' },
  dateMode: 'today',
  favorite: true,
  card: { mode: 'variable', value: null },
};
describe('Modelos de gastos rápidos', () => {
  it('executa modelo fixo ignorando alterações em campos fixos', () => {
    expect(needsQuickForm(fixed)).toBe(false);
    const draft = initialQuickDraft(fixed, today);
    expect(
      expenseFromTemplate(
        fixed,
        { ...draft, name: 'Outro', date: '01/01/1999', amount: '0,01', accountId: null },
        today,
      ),
    ).toEqual({
      date: today,
      name: 'Almoço',
      amountCents: 2000,
      categoryId,
      paymentMethod: 'pix',
      accountId,
      description: '',
      kind: 'expense',
    });
  });
  it('preenche sugestões e solicita variáveis e data manual', () => {
    const model: TemplateInput = {
      ...fixed,
      amount: { mode: 'variable', value: 500 },
      description: { mode: 'suggested', value: 'Habitual' },
      dateMode: 'manual',
    };
    const value = validateTemplate(model);
    const draft = initialQuickDraft(value, today);
    expect(value.amount.value).toBeNull();
    expect(needsQuickForm(value)).toBe(true);
    expect(draft.amount).toBe('');
    expect(draft.date).toBe('');
    expect(draft.description).toBe('Habitual');
    expect(
      expenseFromTemplate(
        value,
        { ...draft, amount: '12,34', date: '18/12/2026', description: 'Outro' },
        today,
      ),
    ).toEqual(
      expect.objectContaining({ amountCents: 1234, date: '2026-12-18', description: 'Outro' }),
    );
  });
  it('exige campos variáveis obrigatórios e rejeita crédito sem cartão e datas futuras', () => {
    const model: TemplateInput = {
      ...fixed,
      payment: { mode: 'variable', value: null },
      dateMode: 'manual',
    };
    const draft = initialQuickDraft(model, today);
    expect(() => expenseFromTemplate(model, draft, today)).toThrow(/pagamento/);
    expect(() =>
      expenseFromTemplate(model, { ...draft, paymentMethod: 'credit', date: '19/12/2026' }, today),
    ).toThrow(/crédito/);
    expect(() =>
      expenseFromTemplate(model, { ...draft, paymentMethod: 'pix', date: '20/12/2026' }, today),
    ).toThrow(/futura/);
    expect(() =>
      validateTemplate({
        ...fixed,
        payment: { mode: 'fixed', value: 'credit' },
        card: { mode: 'fixed', value: null },
      }),
    ).toThrow(/cartão/);
  });
  it('permite crédito fixo e exige cartão variável quando necessário', () => {
    const cardId = '00000000-0000-4000-8000-000000000003';
    const model = validateTemplate({
      ...fixed,
      payment: { mode: 'fixed', value: 'credit' },
      card: { mode: 'fixed', value: cardId },
    });
    expect(needsQuickForm(model)).toBe(false);
    const input = expenseFromTemplate(
      model,
      { ...initialQuickDraft(model, today), cardId: 'outro' },
      today,
    );
    expect(input).toMatchObject({ paymentMethod: 'credit', cardId, accountId: null });
    const variable = validateTemplate({ ...model, card: { mode: 'variable', value: null } });
    expect(needsQuickForm(variable)).toBe(true);
    expect(() => expenseFromTemplate(variable, initialQuickDraft(variable, today), today)).toThrow(
      /crédito/,
    );
    expect(newTemplateDraft().payment.value).toBeNull();
  });
  it('valida valor em centavos, categoria e conta, inclusive dinheiro sem conta', () => {
    expect(() => validateTemplate({ ...fixed, amount: { mode: 'fixed', value: 0 } })).toThrow();
    expect(() => validateTemplate({ ...fixed, category: { mode: 'fixed', value: 'x' } })).toThrow();
    expect(() => validateTemplate({ ...fixed, account: { mode: 'fixed', value: null } })).toThrow(
      /conta/,
    );
    const cash: TemplateInput = {
      ...fixed,
      payment: { mode: 'fixed', value: 'cash' },
      account: { mode: 'fixed', value: null },
    };
    expect(
      expenseFromTemplate(validateTemplate(cash), initialQuickDraft(cash, today), today).accountId,
    ).toBeNull();
  });
  it('reconstrói rascunhos sem alterar centavos e permite criar a partir de gasto', () => {
    const draft = templateDraftFromModel(fixed);
    expect(templateFromDraft(draft)).toEqual(fixed);
    expect(hasTemplateChanges(draft, { ...draft })).toBe(false);
    expect(hasTemplateChanges(draft, { ...draft, name: 'Outro' })).toBe(true);
    const expense: Expense = {
      ...expenseFromTemplate(fixed, initialQuickDraft(fixed, today), today),
      id: 'expense',
      origin: 'template',
      cancelled: false,
      createdAt: '',
      updatedAt: '',
    };
    const converted = templateFromDraft(templateDraftFromExpense(expense));
    expect(converted).toEqual({ ...fixed, favorite: false });
    expect(newTemplateDraft().favorite).toBe(false);
    expect(draft.favorite).toBe(true);
    expect(canEditExpense(expense)).toBe(true);
    expect(canEditExpense({ ...expense, origin: 'fixed' })).toBe(false);
    expect(() => templateFromDraft(newTemplateDraft())).toThrow();
  });
});
