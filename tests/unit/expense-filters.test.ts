import type { Expense } from '../../src/features/expenses/domain/expense';
import {
  DEFAULT_EXPENSE_FILTERS,
  filterExpenses,
  hasExpenseFilters,
  NO_ACCOUNT,
} from '../../src/features/expenses/domain/expense-filters';

const categories = [
  { id: 'food', name: 'Alimentação' },
  { id: 'transit', name: 'Transporte' },
];
const accounts = [{ id: 'bank', name: 'Banco União' }];
const base: Expense = {
  id: '1',
  date: '2027-02-19',
  name: 'Mercado',
  categoryId: 'food',
  paymentMethod: 'pix',
  amountCents: 1200,
  accountId: 'bank',
  description: 'Compras da semana',
  kind: 'expense',
  origin: 'manual',
  cancelled: false,
  createdAt: '2027-02-19T00:00:00Z',
  updatedAt: '2027-02-19T00:00:00Z',
};
const items = [
  base,
  {
    ...base,
    id: '2',
    date: '2027-02-18',
    name: 'Ônibus',
    categoryId: 'transit',
    paymentMethod: 'cash' as const,
    accountId: null,
    amountCents: 500,
    description: '',
  },
  { ...base, id: '3', name: 'Cancelado', cancelled: true },
  { ...base, id: '4', name: 'Padaria', amountCents: 300 },
];
const ids = (patch: Partial<typeof DEFAULT_EXPENSE_FILTERS>) =>
  filterExpenses(items, { ...DEFAULT_EXPENSE_FILTERS, ...patch }, categories, accounts).map(
    (item) => item.id,
  );
describe('Pesquisa e filtros de gastos', () => {
  it('busca por nome, descrição, categoria, conta e pagamento sem acentos ou caixa', () => {
    expect(ids({ query: 'ONIBUS' })).toEqual(['2']);
    expect(ids({ query: 'compras uniao' })).toEqual(['1', '4']);
    expect(ids({ query: 'alimentacao pix' })).toEqual(['1', '4']);
    expect(ids({ query: 'sem conta' })).toEqual(['2']);
  });
  it('combina os filtros e exclui cancelados', () => {
    expect(ids({ categoryId: 'food', paymentMethod: 'pix', accountId: 'bank' })).toEqual([
      '1',
      '4',
    ]);
    expect(ids({ categoryId: 'food', accountId: NO_ACCOUNT })).toEqual([]);
    expect(ids({ accountId: NO_ACCOUNT })).toEqual(['2']);
    expect(ids({ query: 'Cancelado' })).toEqual([]);
  });
  it('ordena por data e valor sem modificar a lista', () => {
    expect(ids({ sort: 'oldest' })).toEqual(['2', '1', '4']);
    expect(ids({ sort: 'highest' })).toEqual(['1', '2', '4']);
    expect(ids({ sort: 'lowest' })).toEqual(['4', '2', '1']);
    expect(ids({ sort: 'recent' })).toEqual(['1', '4', '2']);
    expect(items.map((item) => item.id)).toEqual(['1', '2', '3', '4']);
  });
  it('identifica filtros ativos e ignora busca composta apenas por espaços', () => {
    expect(hasExpenseFilters(DEFAULT_EXPENSE_FILTERS)).toBe(false);
    expect(hasExpenseFilters({ ...DEFAULT_EXPENSE_FILTERS, query: '   ' })).toBe(false);
    expect(hasExpenseFilters({ ...DEFAULT_EXPENSE_FILTERS, sort: 'highest' })).toBe(true);
    expect(hasExpenseFilters({ ...DEFAULT_EXPENSE_FILTERS, accountId: NO_ACCOUNT })).toBe(true);
  });
});
