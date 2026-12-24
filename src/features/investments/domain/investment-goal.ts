import { formatDateBR, parseFinancialDate } from '../../../core/dates/dates';
import { formatBRL, parseBRL, requirePositiveCents } from '../../../core/money/money';
import { parseExpenseDate } from '../../expenses/domain/expense-form';

export type GoalState = 'active' | 'archived' | 'deleted';
export type GoalInput = Readonly<{
  name: string;
  targetCents: number;
  dueDate: string | null;
  notes: string;
}>;
export type InvestmentGoal = GoalInput &
  Readonly<{
    id: string;
    state: GoalState;
    version: number;
    createdAt: string;
    updatedAt: string;
  }>;
export type GoalDraft = {
  name: string;
  target: string;
  dueDate: string;
  notes: string;
};
export type GoalFilter = Exclude<GoalState, 'deleted'>;

export function validateGoal(input: GoalInput): GoalInput {
  if (/\p{Cc}/u.test(input.name)) throw new Error('Nome da meta inválido.');
  const name = input.name.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!name || [...name].length > 160)
    throw new Error('Informe um nome de meta com 1 a 160 caracteres.');
  const notes = input.notes.trim();
  if ([...notes].length > 500 || /\p{Cc}/u.test(notes)) throw new Error('Observações inválidas.');
  requirePositiveCents(input.targetCents);
  const dueDate = input.dueDate === null ? null : parseFinancialDate(input.dueDate);
  return { name, targetCents: input.targetCents, dueDate, notes };
}

export function newGoalDraft(): GoalDraft {
  return { name: '', target: '', dueDate: '', notes: '' };
}

export function draftFromGoal(goal: GoalInput): GoalDraft {
  return {
    name: goal.name,
    target: formatBRL(goal.targetCents).replace('R$ ', ''),
    dueDate: goal.dueDate === null ? '' : formatDateBR(goal.dueDate),
    notes: goal.notes,
  };
}

export function goalFromDraft(draft: GoalDraft): GoalInput {
  return validateGoal({
    name: draft.name,
    targetCents: parseBRL(draft.target),
    dueDate: draft.dueDate.trim() ? parseExpenseDate(draft.dueDate) : null,
    notes: draft.notes,
  });
}

/** Only organizational state, never achieved/completed based on a target or date. */
export function goalDeadlineLabel(goal: InvestmentGoal, today: string) {
  if (!goal.dueDate) return 'Sem prazo';
  const label = 'Prazo: ' + formatDateBR(goal.dueDate);
  return goal.state === 'active' && goal.dueDate < parseFinancialDate(today)
    ? label + ' · prazo passado'
    : label;
}
