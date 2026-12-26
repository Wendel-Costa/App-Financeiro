import { investmentCategory } from '../../categories/infrastructure/category-repository';
import { expenseFromDraft, type ExpenseDraft } from '../../expenses/domain/expense-form';
import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { readCashPosition } from '../../../core/money/cash-position';
import { sumCents } from '../../../core/money/money';
import type { Expense, ExpenseInput } from '../../expenses/domain/expense';
import {
  readExpense,
  insertInvestmentExpense,
  updateInvestmentExpense,
  cancelInvestmentExpense,
  readInvestmentExpenses,
} from '../../expenses/infrastructure/expense-repository';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { readCreditLimits } from '../../credit-cards/infrastructure/credit-limit-repository';
import { readCurrentAllocations } from './allocation-repository';
import { allocationTotals } from '../domain/investment-allocation';
import {
  canEditContribution,
  contributionBalance,
  summarizeInvestments,
  trackedNetWorth,
  validateRedemption,
  type Redemption,
  type RedemptionInput,
} from '../domain/investment';

type Row = {
  id: string;
  contribution_id: string;
  date: string;
  amount_cents: number;
  account_id: string | null;
  notes: string;
  cancelled: number;
  version: number;
  created_at: string;
  updated_at: string;
};
const convert = (row: Row): Redemption => ({
  id: row.id,
  contributionId: row.contribution_id,
  date: row.date,
  amountCents: row.amount_cents,
  accountId: row.account_id,
  notes: row.notes,
  cancelled: row.cancelled === 1,
  version: row.version,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
async function getRedemption(db: DatabaseReader, id: string) {
  const row = await db.getFirstAsync<Row>('SELECT * FROM investment_redemptions WHERE id=?', id);
  if (!row) throw new Error('Resgate não encontrado.');
  return convert(row);
}
async function redemptions(db: DatabaseReader, through: string) {
  return (
    await db.getAllAsync<Row>(
      'SELECT * FROM investment_redemptions WHERE cancelled=0 AND date<=? ORDER BY date DESC,created_at DESC,id',
      through,
    )
  ).map(convert);
}
async function activeRedemptions(db: DatabaseReader, id: string, exceptId: string | null = null) {
  return (
    await db.getAllAsync<Row>(
      'SELECT * FROM investment_redemptions WHERE contribution_id=? AND cancelled=0 AND (? IS NULL OR id<>?)',
      id,
      exceptId,
      exceptId,
    )
  ).map(convert);
}
async function checkContribution(
  db: DatabaseReader,
  id: string,
  expectedUpdatedAt: string,
): Promise<Expense> {
  const old = await readExpense(db, id);
  if (!canEditContribution(old)) throw new Error('Aporte indisponível para edição manual.');
  if (old.updatedAt !== expectedUpdatedAt)
    throw new Error('O aporte foi alterado. Atualize os dados.');
  return old;
}
async function checkRedemption(db: DatabaseReader, id: string, version: number) {
  const old = await getRedemption(db, id);
  if (old.cancelled || old.version !== version)
    throw new Error('O resgate foi alterado. Atualize os dados.');
  return old;
}
async function validateWithdrawal(db: DatabaseReader, input: RedemptionInput, old?: Redemption) {
  const contribution = await readExpense(db, input.contributionId);
  if (contribution.kind !== 'investment' || contribution.cancelled)
    throw new Error('Aporte indisponível.');
  if (input.date < contribution.date)
    throw new Error('A data do resgate não pode ser anterior ao aporte.');
  if (old && old.contributionId !== input.contributionId)
    throw new Error('O aporte de origem não pode ser alterado.');
  const rules = await readRules(db);
  if (!rules.length) throw new Error('Configure o ciclo financeiro antes de registrar resgates.');
  resolveFinancialCycle(input.date, rules);
  if (input.accountId && input.accountId !== old?.accountId) {
    const account = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM accounts WHERE id=?',
      input.accountId,
    );
    if (!account || account.archived) throw new Error('Selecione uma conta ativa.');
  }
  const alreadyRedeemed = sumCents(
    (await activeRedemptions(db, contribution.id, old?.id)).map((r) => r.amountCents),
  );
  const available = contributionBalance(contribution.amountCents, alreadyRedeemed);
  if (input.amountCents > available) throw new Error('Resgate excede o capital disponível.');
}

/** Both screens use this service. Each deposit is a single expense row; each redemption is a principal return. */
export class InvestmentRepository {
  constructor(private readonly session: DatabaseSession) {}
  contributeCash(draft: ExpenseDraft, today: string) {
    return this.session.transaction(async (db) => {
      const category = await investmentCategory(db);
      const input = expenseFromDraft(
        { ...draft, categoryId: category.id, paymentMethod: 'cash' },
        today,
        'investment',
      );
      return insertInvestmentExpense(db, input, today);
    });
  }
  contribute(input: ExpenseInput, today: string) {
    return this.session.transaction((db) => insertInvestmentExpense(db, input, today));
  }
  editContribution(id: string, input: ExpenseInput, today: string, expectedUpdatedAt: string) {
    return this.session.transaction(async (db) => {
      const old = await checkContribution(db, id, expectedUpdatedAt);
      const used = await activeRedemptions(db, id);
      if (used.some((item) => item.date < input.date))
        throw new Error('A data do aporte não pode ser posterior a um resgate.');
      if (sumCents(used.map((item) => item.amountCents)) > input.amountCents)
        throw new Error('O valor do aporte não pode ser inferior ao já resgatado.');
      return updateInvestmentExpense(db, old, input, today);
    });
  }
  cancelContribution(id: string, expectedUpdatedAt: string) {
    return this.session.transaction(async (db) => {
      const old = await checkContribution(db, id, expectedUpdatedAt);
      if ((await activeRedemptions(db, id)).length)
        throw new Error('Este aporte possui resgates ativos. Cancele-os primeiro.');
      await cancelInvestmentExpense(db, old);
    });
  }
  getRedemption(id: string) {
    return this.session.read((db) => getRedemption(db, id));
  }
  redeem(input: RedemptionInput, today: string) {
    return this.session.transaction(async (db) => {
      const value = validateRedemption(input, today);
      await validateWithdrawal(db, value);
      const generated = await db.getFirstAsync<{ id: string }>(
        "SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id",
      );
      if (!generated) throw new Error('Identificador indisponível.');
      const now = new Date().toISOString();
      await db.runAsync(
        'INSERT INTO investment_redemptions (id,contribution_id,date,amount_cents,account_id,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
        generated.id,
        value.contributionId,
        value.date,
        value.amountCents,
        value.accountId,
        value.notes,
        now,
        now,
      );
      return getRedemption(db, generated.id);
    });
  }
  editRedemption(id: string, version: number, input: RedemptionInput, today: string) {
    return this.session.transaction(async (db) => {
      const old = await checkRedemption(db, id, version);
      const value = validateRedemption(input, today);
      await validateWithdrawal(db, value, old);
      await db.runAsync(
        'UPDATE investment_redemptions SET date=?,amount_cents=?,account_id=?,notes=?,updated_at=?,version=version+1 WHERE id=?',
        value.date,
        value.amountCents,
        value.accountId,
        value.notes,
        new Date().toISOString(),
        id,
      );
      return getRedemption(db, id);
    });
  }
  cancelRedemption(id: string, version: number) {
    return this.session.transaction(async (db) => {
      await checkRedemption(db, id, version);
      await db.runAsync(
        'UPDATE investment_redemptions SET cancelled=1,updated_at=?,version=version+1 WHERE id=?',
        new Date().toISOString(),
        id,
      );
    });
  }
  overview(today: string, includeCurrentAllocations = false) {
    return this.session.read(async (db) => {
      const date = parseFinancialDate(today);
      const portfolio = await readPortfolio(db, date, includeCurrentAllocations);
      const cash = await readCashPosition(db, date);
      const debtCents = sumCents(
        (await readCreditLimits(db, null, date)).map((row) => row.usedCents),
      );
      return {
        ...portfolio,
        cashCents: cash.cashCents,
        debtCents,
        netWorthCents: trackedNetWorth(cash.cashCents, portfolio.netCapitalCents, debtCents),
      };
    });
  }
}

export async function readPortfolio(
  db: DatabaseReader,
  today: string,
  includeCurrentAllocations = false,
) {
  const date = parseFinancialDate(today);
  const withdrawals = await redemptions(db, date);
  const summary = summarizeInvestments(await readInvestmentExpenses(db, date), withdrawals);
  const allocations = includeCurrentAllocations ? await readCurrentAllocations(db, date) : [];
  if (includeCurrentAllocations) allocationTotals(summary.contributions, allocations);
  return { ...summary, redemptions: withdrawals, allocations };
}
