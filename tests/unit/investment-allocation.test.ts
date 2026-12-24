import {
  allocationTotals,
  goalProgress,
  validateAllocationSet,
  type InvestmentAllocation,
} from '../../src/features/investments/domain/investment-allocation';
import type { Contribution } from '../../src/features/investments/domain/investment';
import type { InvestmentGoal } from '../../src/features/investments/domain/investment-goal';
import type { Expense } from '../../src/features/expenses/domain/expense';

const expense: Expense = {
  id: 'a',
  name: 'A',
  date: '2027-02-01',
  amountCents: 10000,
  categoryId: 'cat',
  paymentMethod: 'cash',
  accountId: null,
  description: '',
  kind: 'investment',
  origin: 'manual',
  cancelled: false,
  createdAt: '',
  updatedAt: '',
};
const contributions: Contribution[] = [
  { expense, remainingCents: 8000, redeemedCents: 2000 },
  { expense: { ...expense, id: 'b' }, remainingCents: 10000, redeemedCents: 0 },
];
const allocations: InvestmentAllocation[] = [
  { id: 1, contributionId: 'a', goalId: 'g1', amountCents: 5000, version: 1 },
  { id: 2, contributionId: 'a', goalId: 'g2', amountCents: 1000, version: 1 },
  { id: 3, contributionId: 'b', goalId: 'g1', amountCents: 5000, version: 1 },
];
const goal: InvestmentGoal = {
  id: 'g1',
  name: 'Meta',
  targetCents: 10000,
  dueDate: '2027-02-15',
  notes: '',
  state: 'active',
  version: 1,
  createdAt: '',
  updatedAt: '',
};
test('C28 soma múltiplos vínculos e calcula capital livre sem duplicação', () => {
  const result = allocationTotals(contributions, allocations);
  expect(result.allocatedCents).toBe(11000);
  expect(result.unallocatedCents).toBe(7000);
  expect(result.byGoal.get('g1')).toBe(10000);
  expect(result.byContribution.get('a')).toBe(6000);
  expect(() =>
    allocationTotals(contributions, [{ ...allocations[0]!, amountCents: 8001 }]),
  ).toThrow('incompatíveis');
});
test('C28 valida distribuição parcial/exata e liberação', () => {
  expect(
    validateAllocationSet(
      [
        { goalId: 'g1', amountCents: 3000 },
        { goalId: 'g2', amountCents: 5000 },
      ],
      8000,
      ['g1', 'g2'],
    ),
  ).toEqual({ totalCents: 8000, unallocatedCents: 0 });
  expect(validateAllocationSet([], 8000, [])).toEqual({ totalCents: 0, unallocatedCents: 8000 });
});
test('C28 bloqueia duplicidade, meta inativa, excesso e centavos inválidos', () => {
  expect(() =>
    validateAllocationSet(
      [
        { goalId: 'g1', amountCents: 1 },
        { goalId: 'g1', amountCents: 1 },
      ],
      8000,
      ['g1'],
    ),
  ).toThrow('repetida');
  expect(() => validateAllocationSet([{ goalId: 'g2', amountCents: 1 }], 8000, ['g1'])).toThrow(
    'ativas',
  );
  for (const amountCents of [-1, 1.5, 8001, Number.MAX_SAFE_INTEGER + 1])
    expect(() => validateAllocationSet([{ goalId: 'g1', amountCents }], 8000, ['g1'])).toThrow();
});
test('C28 progresso recalcula conclusão, excedente, prazo e regressão após resgate', () => {
  expect(goalProgress(goal, 10000, '2027-02-16')).toMatchObject({
    percent: 100,
    remainingCents: 0,
    status: 'Concluída',
  });
  expect(goalProgress(goal, 12000, '2027-02-16')).toMatchObject({
    percent: 100,
    allocatedCents: 12000,
    remainingCents: 0,
    status: 'Concluída',
  });
  expect(goalProgress(goal, 9999, '2027-02-16')).toMatchObject({
    percent: 99,
    remainingCents: 1,
    status: 'Prazo passado',
  });
  expect(goalProgress(goal, 5000, '2027-02-15')).toMatchObject({
    percent: 50,
    remainingCents: 5000,
    status: 'Em andamento',
  });
  expect(goalProgress({ ...goal, state: 'archived' }, 0, '2027-02-16').status).toBe('Arquivada');
});
