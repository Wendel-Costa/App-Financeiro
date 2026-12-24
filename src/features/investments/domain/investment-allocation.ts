import { parseFinancialDate } from '../../../core/dates/dates';
import {
  requireNonNegativeCents,
  requirePositiveCents,
  subtractCents,
  sumCents,
} from '../../../core/money/money';
import type { InvestmentGoal } from './investment-goal';
import type { Contribution } from './investment';

export type AllocationInput = Readonly<{ goalId: string; amountCents: number }>;
export type InvestmentAllocation = AllocationInput &
  Readonly<{
    id: number;
    contributionId: string;
    version: number;
  }>;
export type AllocationEditorData = Readonly<{
  contributionId: string;
  name: string;
  date: string;
  capacityCents: number;
  goals: readonly Pick<InvestmentGoal, 'id' | 'name' | 'targetCents' | 'version'>[];
  allocations: readonly InvestmentAllocation[];
  token: string;
}>;

/** The input replaces the entire allocation set of one contribution, atomically. */
export function validateAllocationSet(
  entries: readonly AllocationInput[],
  capacityCents: number,
  activeGoalIds: readonly string[],
) {
  requireNonNegativeCents(capacityCents);
  const ids = new Set<string>();
  const active = new Set(activeGoalIds);
  for (const entry of entries) {
    requireNonNegativeCents(entry.amountCents);
    if (!active.has(entry.goalId)) throw new Error('Selecione apenas metas ativas.');
    if (ids.has(entry.goalId)) throw new Error('Meta repetida na alocação.');
    ids.add(entry.goalId);
  }
  const total = sumCents(entries.map((item) => item.amountCents));
  if (total > capacityCents) throw new Error('Alocação excede o capital disponível.');
  return { totalCents: total, unallocatedCents: subtractCents(capacityCents, total) };
}

export function allocationTotals(
  contributions: readonly Contribution[],
  allocations: readonly InvestmentAllocation[],
) {
  const byContribution = new Map<string, number>();
  const byGoal = new Map<string, number>();
  for (const item of allocations) {
    requireNonNegativeCents(item.amountCents);
    if (!item.amountCents) continue;
    byContribution.set(
      item.contributionId,
      sumCents([byContribution.get(item.contributionId) ?? 0, item.amountCents]),
    );
    byGoal.set(item.goalId, sumCents([byGoal.get(item.goalId) ?? 0, item.amountCents]));
  }
  const totalCapital = sumCents(contributions.map((item) => item.remainingCents));
  const allocatedCents = sumCents([...byContribution.values()]);
  const capitalById = new Map(contributions.map((item) => [item.expense.id, item.remainingCents]));
  for (const [id, amount] of byContribution) {
    const remaining = capitalById.get(id);
    if (remaining === undefined || amount > remaining)
      throw new Error('Alocações incompatíveis com o capital registrado.');
  }
  return {
    byContribution,
    byGoal,
    allocatedCents,
    unallocatedCents: subtractCents(totalCapital, allocatedCents),
  };
}

export function goalProgress(goal: InvestmentGoal, allocatedCents: number, today: string) {
  requireNonNegativeCents(allocatedCents);
  requirePositiveCents(goal.targetCents);
  const remainingCents = Math.max(0, subtractCents(goal.targetCents, allocatedCents));
  const achieved = remainingCents === 0;
  const percent = achieved
    ? 100
    : Math.min(99, Math.floor((allocatedCents / goal.targetCents) * 100));
  const status =
    goal.state === 'archived'
      ? 'Arquivada'
      : goal.state === 'deleted'
        ? 'Excluída'
        : achieved
          ? 'Concluída'
          : goal.dueDate && goal.dueDate < parseFinancialDate(today)
            ? 'Prazo passado'
            : 'Em andamento';
  return { allocatedCents, remainingCents, percent, status };
}
