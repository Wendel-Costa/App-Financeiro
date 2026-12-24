import {
  contributionBalance,
  summarizeInvestments,
  trackedNetWorth,
  validateRedemption,
  type Redemption,
} from '../../src/features/investments/domain/investment';
import { expenseFromDraft, newExpenseDraft } from '../../src/features/expenses/domain/expense-form';
import type { Expense } from '../../src/features/expenses/domain/expense';
const id = '00000000-0000-4000-8000-000000000001';
const aporte: Expense = {
  id,
  date: '2027-02-01',
  name: 'Aporte',
  amountCents: 10000,
  categoryId: id,
  paymentMethod: 'cash',
  accountId: null,
  description: '',
  kind: 'investment',
  origin: 'manual',
  cancelled: false,
  createdAt: '',
  updatedAt: '',
};
const redemption: Redemption = {
  id: 'r',
  contributionId: id,
  amountCents: 2550,
  date: '2027-02-05',
  accountId: null,
  notes: '',
  version: 1,
  cancelled: false,
  createdAt: '',
  updatedAt: '',
};

test('C25 centavos, capital líquido e patrimônio sem duplicar devolução de aporte', () => {
  const result = summarizeInvestments([aporte], [redemption]);
  expect(result).toMatchObject({
    contributedCents: 10000,
    redeemedCents: 2550,
    netCapitalCents: 7450,
  });
  expect(result.contributions[0]?.remainingCents).toBe(7450);
  expect(trackedNetWorth(2550, 7450, 1000)).toBe(9000);
  expect(trackedNetWorth(null, 7450, 0)).toBeNull();
});
test('C25 rejeita principal negativo, centavos fracionários e resgate sem aporte', () => {
  expect(() => contributionBalance(10000, 10001)).toThrow('excede');
  expect(() => contributionBalance(10000, 1.5)).toThrow();
  expect(() => summarizeInvestments([], [redemption])).toThrow('sem aporte');
  expect(summarizeInvestments([aporte], [{ ...redemption, cancelled: true }]).netCapitalCents).toBe(
    10000,
  );
});
test('C25 valida data civil, valores positivos e referências de resgate', () => {
  expect(validateRedemption(redemption, '2027-02-05')).toMatchObject({
    amountCents: 2550,
    date: '2027-02-05',
  });
  expect(() => validateRedemption({ ...redemption, amountCents: 0 }, '2027-02-05')).toThrow();
  expect(() => validateRedemption({ ...redemption, date: '2027-02-06' }, '2027-02-05')).toThrow(
    'futura',
  );
  expect(() => validateRedemption({ ...redemption, accountId: 'invalid' }, '2027-02-05')).toThrow(
    'conta',
  );
});
test('C25 formulário de aporte usa mesma conversão monetária e não pré-seleciona pagamento', () => {
  const draft = newExpenseDraft('2027-02-01');
  expect(draft.paymentMethod).toBeNull();
  expect(
    expenseFromDraft(
      { ...draft, name: 'Aporte', amount: '123,45', categoryId: id, paymentMethod: 'cash' },
      '2027-02-01',
      'investment',
    ),
  ).toMatchObject({ kind: 'investment', amountCents: 12345 });
});
