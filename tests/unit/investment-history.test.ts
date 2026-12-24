import { resolveFinancialCycle } from '../../src/features/financial-cycles/domain/financial-cycle';
import type { Expense } from '../../src/features/expenses/domain/expense';
import {
  summarizeInvestments,
  type Redemption,
} from '../../src/features/investments/domain/investment';
import {
  filterPortfolio,
  investmentMovements,
  summarizeInvestmentPeriod,
} from '../../src/features/investments/domain/investment-history';

const rules = [
  { startDay: 20, effectiveFrom: null },
  { startDay: 10, effectiveFrom: '2027-02-20' },
];
const base: Expense = {
  id: 'a',
  name: 'Aporte anterior',
  amountCents: 10000,
  date: '2027-02-19',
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
const next: Expense = {
  ...base,
  id: 'b',
  name: 'Aporte novo',
  date: '2027-02-20',
  amountCents: 5000,
};
const redemption: Redemption = {
  id: 'r',
  contributionId: base.id,
  date: '2027-02-20',
  amountCents: 10000,
  accountId: null,
  notes: '',
  cancelled: false,
  version: 1,
  createdAt: '',
  updatedAt: '',
};

test('C26 histórico usa fronteira exclusiva e mudança de vigência sem alterar capital atual', () => {
  const summary = summarizeInvestments([base, next], [redemption]);
  const movements = investmentMovements(summary.contributions, [redemption]);
  const old = summarizeInvestmentPeriod(movements, resolveFinancialCycle('2027-02-19', rules));
  const current = summarizeInvestmentPeriod(movements, resolveFinancialCycle('2027-02-20', rules));
  expect(old).toMatchObject({ contributedCents: 10000, redeemedCents: 0, netMovementCents: 10000 });
  expect(old.items.map((item) => item.id)).toEqual(['a']);
  expect(current).toMatchObject({
    contributedCents: 5000,
    redeemedCents: 10000,
    netMovementCents: -5000,
  });
  expect(current.items.map((item) => item.id)).toEqual(['b', 'r']);
  expect(current.items[1]).toMatchObject({ name: base.name, kind: 'redemption' });
  expect(summary.netCapitalCents).toBe(5000);
  expect(summarizeInvestmentPeriod(movements, null).netMovementCents).toBe(5000);
  expect(
    summarizeInvestmentPeriod(movements, resolveFinancialCycle('2027-04-01', rules)),
  ).toMatchObject({
    items: [],
    contributedCents: 0,
    redeemedCents: 0,
    netMovementCents: 0,
  });
});

test('C26 carteira separa aportes com saldo e integralmente resgatados sem perder histórico', () => {
  const { contributions } = summarizeInvestments([base, next], [redemption]);
  expect(filterPortfolio(contributions, 'active').map((item) => item.expense.id)).toEqual(['b']);
  expect(filterPortfolio(contributions, 'redeemed').map((item) => item.expense.id)).toEqual(['a']);
  expect(filterPortfolio(contributions, 'all').map((item) => item.expense.id)).toEqual(['b', 'a']);
  expect(contributions.map((item) => item.expense.id)).toEqual(['a', 'b']);
});
