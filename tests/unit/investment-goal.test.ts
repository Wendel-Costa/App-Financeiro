import {
  draftFromGoal,
  goalDeadlineLabel,
  goalFromDraft,
  newGoalDraft,
  validateGoal,
  type GoalInput,
  type InvestmentGoal,
} from '../../src/features/investments/domain/investment-goal';

const input: GoalInput = {
  name: 'Meta teste',
  targetCents: 123456,
  dueDate: '2028-02-29',
  notes: 'Observação',
};
test('C27 converte valor em centavos e prazo futuro válido, sem sugerir valor ou data', () => {
  expect(newGoalDraft()).toEqual({ name: '', target: '', dueDate: '', notes: '' });
  expect(goalFromDraft(draftFromGoal(input))).toEqual(input);
  expect(
    goalFromDraft({
      name: '  Meta  teste ',
      target: '1.234,56',
      dueDate: '',
      notes: '  Observação ',
    }),
  ).toEqual({ ...input, dueDate: null });
});
test.each([0, -1, 2.5, Number.MAX_SAFE_INTEGER + 1, Infinity])(
  'C27 rejeita valor-alvo inválido %s',
  (targetCents) => {
    expect(() => validateGoal({ ...input, targetCents })).toThrow();
  },
);
test('C27 rejeita datas inexistentes e textos inválidos', () => {
  expect(() => validateGoal({ ...input, dueDate: '2027-02-29' })).toThrow();
  expect(() => validateGoal({ ...input, dueDate: '0000-01-01' })).toThrow();
  expect(() => validateGoal({ ...input, name: '  ' })).toThrow();
  expect(() => validateGoal({ ...input, name: 'a'.repeat(161) })).toThrow();
  expect(() => validateGoal({ ...input, name: 'a\nb' })).toThrow();
  expect(() => validateGoal({ ...input, notes: 'a'.repeat(501) })).toThrow();
});
test('C27 prazo passado é informativo, não representa conclusão da meta', () => {
  const goal: InvestmentGoal = {
    ...input,
    id: 'a',
    state: 'active',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
  expect(goalDeadlineLabel(goal, '2028-03-01')).toBe('Prazo: 29/02/2028 · prazo passado');
  expect(goalDeadlineLabel(goal, '2028-02-29')).toBe('Prazo: 29/02/2028');
  expect(goalDeadlineLabel({ ...goal, state: 'archived' }, '2028-03-01')).toBe('Prazo: 29/02/2028');
  expect(goalDeadlineLabel({ ...goal, dueDate: null }, '2028-03-01')).toBe('Sem prazo');
});
