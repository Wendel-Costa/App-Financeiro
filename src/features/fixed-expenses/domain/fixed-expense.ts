import {
  dateInMonth,
  getDateParts,
  parseFinancialDate,
  shiftMonth,
  type FinancialDate,
  type YearMonth,
} from '../../../core/dates/dates';
import { requirePositiveCents, type Cents } from '../../../core/money/money';
import { PAYMENT_METHODS, type PaymentMethod } from '../../expenses/domain/expense';

export const FIXED_EXPENSE_STATES = ['active', 'inactive', 'archived', 'deleted'] as const;
export type FixedExpenseState = (typeof FIXED_EXPENSE_STATES)[number];

export type FixedExpenseInput = Readonly<{
  name: string;
  amountCents: Cents;
  categoryId: string;
  paymentMethod: PaymentMethod;
  accountId: string | null;
  cardId: string | null;
  billingDay: number;
  startDate: string;
  endDate: string | null;
  notes: string;
  autoPay: boolean;
}>;

export type FixedExpenseRevision = FixedExpenseInput &
  Readonly<{
    id: string;
    revisionId: number;
    effectiveFrom: string;
    state: FixedExpenseState;
    createdAt: string;
    recordedAt: string;
  }>;

export type FixedExpenseCharge = Readonly<{
  fixedExpenseId: string;
  revisionId: number;
  month: string;
  dueDate: FinancialDate;
  input: FixedExpenseInput;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateFixedExpense(input: FixedExpenseInput): FixedExpenseInput {
  const name = input.name.normalize('NFC').trim();
  const notes = input.notes.trim();
  if (!name || [...name].length > 160 || /\p{Cc}/u.test(name))
    throw new Error('Informe um nome de até 160 caracteres.');
  if ([...notes].length > 500 || /\p{Cc}/u.test(notes)) throw new Error('Observações inválidas.');
  const amountCents = requirePositiveCents(input.amountCents);
  if (!UUID.test(input.categoryId)) throw new Error('Selecione uma categoria válida.');
  if (!PAYMENT_METHODS.includes(input.paymentMethod))
    throw new Error('Forma de pagamento inválida.');
  if (input.accountId !== null && !UUID.test(input.accountId)) throw new Error('Conta inválida.');
  if (input.cardId !== null && !UUID.test(input.cardId)) throw new Error('Cartão inválido.');
  if (input.paymentMethod === 'credit') {
    if (!input.cardId) throw new Error('Selecione um cartão de crédito.');
    if (input.accountId !== null) throw new Error('A conta será definida pelo cartão.');
  } else {
    if (input.cardId !== null)
      throw new Error('Cartão disponível apenas para pagamento no crédito.');
    if (input.paymentMethod !== 'cash' && input.accountId === null)
      throw new Error('Selecione uma conta.');
  }
  if (!Number.isInteger(input.billingDay) || input.billingDay < 1 || input.billingDay > 31)
    throw new RangeError('Informe um dia de cobrança entre 1 e 31.');
  const startDate = parseFinancialDate(input.startDate);
  const endDate = input.endDate === null ? null : parseFinancialDate(input.endDate);
  if (endDate !== null && endDate < startDate)
    throw new Error('A data de término deve ser igual ou posterior à data de início.');
  if (typeof input.autoPay !== 'boolean') throw new Error('Preferência de pagamento inválida.');
  return {
    name,
    amountCents,
    categoryId: input.categoryId,
    paymentMethod: input.paymentMethod,
    accountId: input.accountId,
    cardId: input.cardId,
    billingDay: input.billingDay,
    startDate,
    endDate,
    notes,
    autoPay: input.autoPay,
  };
}

export function validateFixedExpenseState(state: FixedExpenseState): void {
  if (!FIXED_EXPENSE_STATES.includes(state)) throw new Error('Situação do gasto fixo inválida.');
}

export function sameFixedExpense(left: FixedExpenseInput, right: FixedExpenseInput): boolean {
  const a = validateFixedExpense(left);
  const b = validateFixedExpense(right);
  return (Object.keys(a) as (keyof FixedExpenseInput)[]).every((key) => a[key] === b[key]);
}

/** Revisions are ordered by their effective civil date, then their insertion ID. */
function validateHistory(history: readonly FixedExpenseRevision[]): void {
  let previous: FixedExpenseRevision | undefined;
  for (const revision of history) {
    validateFixedExpense(revision);
    validateFixedExpenseState(revision.state);
    parseFinancialDate(revision.effectiveFrom);
    if (
      !UUID.test(revision.id) ||
      !Number.isSafeInteger(revision.revisionId) ||
      revision.revisionId <= 0 ||
      (previous !== undefined &&
        (previous.id !== revision.id ||
          previous.revisionId >= revision.revisionId ||
          previous.effectiveFrom > revision.effectiveFrom ||
          previous.state === 'deleted'))
    )
      throw new Error('Histórico de recorrência inválido.');
    previous = revision;
  }
}

/** At most one charge per civil competence. The first eligible due date wins.
 * A change applies from its effective day, never moves a past charge, and cannot
 * create a second charge in the same competence. Same-day edits use the last revision.
 * Once an occurrence exists its own snapshot is authoritative (C23).
 */
function chargeForMonth(
  history: readonly FixedExpenseRevision[],
  month: YearMonth,
): FixedExpenseCharge | null {
  for (const [index, revision] of history.entries()) {
    if (revision.state !== 'active') continue;
    const dueDate = dateInMonth(month.year, month.month, revision.billingDay);
    const next = history[index + 1];
    if (
      dueDate < revision.effectiveFrom ||
      (next && dueDate >= next.effectiveFrom) ||
      dueDate < revision.startDate ||
      (revision.endDate !== null && dueDate > revision.endDate)
    )
      continue;
    return {
      fixedExpenseId: revision.id,
      revisionId: revision.revisionId,
      month: dueDate.slice(0, 7),
      dueDate,
      input: validateFixedExpense(revision),
    };
  }
  return null;
}

/** Preview charges in a half-open civil interval. No database writes or balance effects. */
export function planFixedExpenseCharges(
  history: readonly FixedExpenseRevision[],
  start: string,
  endExclusive: string,
): FixedExpenseCharge[] {
  const first = parseFinancialDate(start);
  const end = parseFinancialDate(endExclusive);
  if (first >= end) throw new Error('Intervalo de cobranças inválido.');
  validateHistory(history);
  if (!history.length) return [];
  let month: YearMonth = getDateParts(first);
  const last = getDateParts(end);
  const result: FixedExpenseCharge[] = [];
  while (month.year < last.year || (month.year === last.year && month.month <= last.month)) {
    const charge = chargeForMonth(history, month);
    if (charge && charge.dueDate >= first && charge.dueDate < end) result.push(charge);
    if (month.year === last.year && month.month === last.month) break;
    month = shiftMonth(month.year, month.month, 1);
  }
  return result;
}
