import {
  draftFromFixed,
  inputFromFixedDraft,
  newFixedDraft,
  summarizeRecurring,
} from '../../src/features/fixed-expenses/domain/fixed-expense-form';
import type { FixedExpenseRevision } from '../../src/features/fixed-expenses/domain/fixed-expense';

const id = '00000000-0000-4000-8000-000000000001';
const example: FixedExpenseRevision = {
  id,
  revisionId: 1,
  effectiveFrom: '2027-01-01',
  createdAt: '',
  recordedAt: '',
  state: 'active',
  name: 'Internet',
  amountCents: 12050,
  categoryId: id,
  accountId: null,
  cardId: null,
  paymentMethod: 'cash',
  billingDay: 31,
  startDate: '2027-01-01',
  endDate: null,
  notes: '',
  autoPay: false,
};
test('C24 formulário inicia sem forma de pagamento e sem registro automático', () => {
  const draft = newFixedDraft('2027-01-01');
  expect(draft.paymentMethod).toBeNull();
  expect(draft.autoPay).toBe(false);
  expect(draft.startDate).toBe('01/01/2027');
  expect(() => inputFromFixedDraft({ ...draft, categoryId: id })).toThrow('forma de pagamento');
});
test('C24 preserva centavos, dia 31 e referências em edição', () => {
  const draft = draftFromFixed(example);
  expect(inputFromFixedDraft(draft)).toMatchObject({
    amountCents: 12050,
    billingDay: 31,
    categoryId: id,
  });
  expect(() => inputFromFixedDraft({ ...draft, billingDay: '32' })).toThrow();
  expect(() => inputFromFixedDraft({ ...draft, endDate: '31/12/2026' })).toThrow();
});
test('C24 total mensal vigente exclui pausadas, arquivadas, futuras e encerradas', () => {
  const items: FixedExpenseRevision[] = [
    example,
    { ...example, state: 'inactive' },
    { ...example, state: 'archived' },
    { ...example, startDate: '2027-02-01' },
    { ...example, endDate: '2027-01-01' },
  ];
  expect(summarizeRecurring(items, '2027-01-10', 24100)).toEqual({
    count: 1,
    monthlyCents: 12050,
    salaryPercent: 50,
  });
  expect(summarizeRecurring(items, '2027-01-10', null).salaryPercent).toBeNull();
  expect(summarizeRecurring(items, '2027-01-10', 0).salaryPercent).toBeNull();
});
