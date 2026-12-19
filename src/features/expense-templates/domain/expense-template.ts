import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL, parseBRL, requirePositiveCents } from '../../../core/money/money';
import {
  PAYMENT_METHODS,
  type Expense,
  type ExpenseInput,
  type PaymentMethod,
} from '../../expenses/domain/expense';
import { expenseFromDraft, type ExpenseDraft } from '../../expenses/domain/expense-form';

export const FIELD_MODES = ['fixed', 'variable', 'suggested'] as const;
export type FieldMode = (typeof FIELD_MODES)[number];
export type Field<T> = { mode: FieldMode; value: T | null };
export type DateMode = 'today' | 'manual';
export type TemplateInput = {
  title: string;
  name: Field<string>;
  amount: Field<number>;
  category: Field<string>;
  payment: Field<PaymentMethod>;
  account: Field<string>;
  description: Field<string>;
  dateMode: DateMode;
  favorite: boolean;
};
export type ExpenseTemplate = TemplateInput & {
  id: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};
export type TemplateDraft = Omit<TemplateInput, 'amount'> & { amount: Field<string> };
export type QuickDraft = Omit<ExpenseDraft, 'paymentMethod'> & {
  paymentMethod: PaymentMethod | null;
};

export const MANUAL_PAYMENT_METHODS = PAYMENT_METHODS.filter((method) => method !== 'credit');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field<T>(input: Field<T>, validate: (value: T | null) => T | null): Field<T> {
  if (!FIELD_MODES.includes(input.mode)) throw new Error('Modo do campo inválido.');
  return { mode: input.mode, value: input.mode === 'variable' ? null : validate(input.value) };
}
function text(value: string | null, label: string, max: number, required: boolean): string {
  const normalized = (value ?? '').trim();
  if ((required && !normalized) || [...normalized].length > max || /\p{Cc}/u.test(normalized))
    throw new Error(`${label} inválido.`);
  return normalized;
}
function reference(value: string | null, label: string, optional: boolean): string | null {
  if (value === null && optional) return null;
  if (value === null || !UUID.test(value)) throw new Error(`Selecione ${label} válida.`);
  return value;
}
export function validateTemplate(input: TemplateInput): TemplateInput {
  const title = text(input.title, 'Nome do modelo', 80, true);
  const name = field(input.name, (value) => text(value, 'Nome do gasto', 160, true));
  const amount = field(input.amount, (value) => requirePositiveCents(value));
  const category = field(input.category, (value) => reference(value, 'uma categoria', false));
  const payment = field(input.payment, (value) => {
    if (value === null || !MANUAL_PAYMENT_METHODS.some((method) => method === value))
      throw new Error('Selecione uma forma de pagamento disponível.');
    return value;
  });
  const account = field(input.account, (value) => reference(value, 'uma conta', true));
  const description = field(input.description, (value) => text(value, 'Descrição', 500, false));
  if (input.dateMode !== 'today' && input.dateMode !== 'manual')
    throw new Error('Modo da data inválido.');
  if (typeof input.favorite !== 'boolean') throw new Error('Favorito inválido.');
  if (
    account.mode === 'fixed' &&
    account.value === null &&
    !(payment.mode === 'fixed' && payment.value === 'cash')
  ) {
    throw new Error('Selecione uma conta fixa ou deixe a conta variável/sugerida.');
  }
  return {
    title,
    name,
    amount,
    category,
    payment,
    account,
    description,
    dateMode: input.dateMode,
    favorite: input.favorite,
  };
}
export function needsQuickForm(template: TemplateInput): boolean {
  return (
    template.dateMode === 'manual' ||
    [
      template.name,
      template.amount,
      template.category,
      template.payment,
      template.account,
      template.description,
    ].some((item) => item.mode !== 'fixed')
  );
}
function given<T>(field: Field<T>): T | null {
  return field.mode === 'variable' ? null : field.value;
}
export function initialQuickDraft(template: TemplateInput, today: string): QuickDraft {
  const amount = given(template.amount);
  return {
    date: template.dateMode === 'today' ? formatDateBR(today) : '',
    name: given(template.name) ?? '',
    amount: amount === null ? '' : formatBRL(amount).replace('R$ ', ''),
    categoryId: given(template.category),
    paymentMethod: given(template.payment),
    accountId: given(template.account),
    description: given(template.description) ?? '',
  };
}
/** Fixed fields always use the persisted model, never the caller's overrides. */
export function expenseFromTemplate(
  template: TemplateInput,
  overrides: QuickDraft,
  today: string,
): ExpenseInput {
  const fixed = initialQuickDraft(template, today);
  const paymentMethod =
    template.payment.mode === 'fixed' ? fixed.paymentMethod : overrides.paymentMethod;
  if (paymentMethod === null) throw new Error('Selecione uma forma de pagamento.');
  return expenseFromDraft(
    {
      date: template.dateMode === 'today' ? fixed.date : overrides.date,
      name: template.name.mode === 'fixed' ? fixed.name : overrides.name,
      amount: template.amount.mode === 'fixed' ? fixed.amount : overrides.amount,
      categoryId: template.category.mode === 'fixed' ? fixed.categoryId : overrides.categoryId,
      paymentMethod,
      accountId: template.account.mode === 'fixed' ? fixed.accountId : overrides.accountId,
      description:
        template.description.mode === 'fixed' ? fixed.description : overrides.description,
    },
    today,
  );
}
export function newTemplateDraft(): TemplateDraft {
  return {
    title: '',
    name: { mode: 'fixed', value: '' },
    amount: { mode: 'fixed', value: '' },
    category: { mode: 'fixed', value: null },
    payment: { mode: 'fixed', value: 'pix' },
    account: { mode: 'fixed', value: null },
    description: { mode: 'fixed', value: '' },
    dateMode: 'today',
    favorite: true,
  };
}
export function templateDraftFromModel(model: TemplateInput): TemplateDraft {
  // Explicit fields keep database metadata out of the editor.
  return {
    title: model.title,
    name: { ...model.name },
    amount: {
      mode: model.amount.mode,
      value: model.amount.value === null ? null : formatBRL(model.amount.value).replace('R$ ', ''),
    },
    category: { ...model.category },
    payment: { ...model.payment },
    account: { ...model.account },
    description: { ...model.description },
    dateMode: model.dateMode,
    favorite: model.favorite,
  };
}
export function templateDraftFromExpense(expense: Expense): TemplateDraft {
  if (expense.cancelled || expense.kind !== 'expense' || expense.paymentMethod === 'credit')
    throw new Error('Este gasto não pode virar um modelo nesta etapa.');
  return {
    title: [...expense.name].slice(0, 80).join(''),
    name: { mode: 'fixed', value: expense.name },
    amount: { mode: 'fixed', value: formatBRL(expense.amountCents).replace('R$ ', '') },
    category: { mode: 'fixed', value: expense.categoryId },
    payment: { mode: 'fixed', value: expense.paymentMethod },
    account: { mode: 'fixed', value: expense.accountId },
    description: { mode: 'fixed', value: expense.description },
    dateMode: 'today',
    favorite: true,
  };
}
export function templateFromDraft(draft: TemplateDraft): TemplateInput {
  return validateTemplate({
    ...draft,
    amount: {
      mode: draft.amount.mode,
      value: draft.amount.mode === 'variable' ? null : parseBRL(draft.amount.value ?? ''),
    },
  });
}
export function hasTemplateChanges(draft: TemplateDraft, initial: TemplateDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}
