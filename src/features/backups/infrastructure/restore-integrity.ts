import type { DatabaseReader } from '../../../core/database/database';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  readAutomations,
  readFixedAutoFrom,
  readSalaryRules,
} from '../../settings/infrastructure/financial-settings-repository';
import { readFixedExpenseHistories } from '../../fixed-expenses/infrastructure/fixed-expense-repository';
import { normalizeCategoryName } from '../../categories/domain/category';
import { normalizeAccountName } from '../../accounts/domain/account';
import { cardNameKey } from '../../credit-cards/domain/credit-card';
import { BackupValidationError } from '../domain/restore';

async function assertNoRows(db: DatabaseReader, sql: string, message: string) {
  if (await db.getFirstAsync(sql)) throw new BackupValidationError(message);
}

async function validatePaymentHistory(db: DatabaseReader) {
  const rows = await db.getAllAsync<{
    invoice_id: string;
    action: string;
    amount_cents: number;
    account_id: string;
    effective_on: string;
    cycle_start: string;
  }>(
    'SELECT invoice_id,action,amount_cents,account_id,effective_on,cycle_start FROM invoice_payments ORDER BY invoice_id,id',
  );
  let previous: (typeof rows)[number] | undefined;
  for (const row of rows) {
    if (previous?.invoice_id !== row.invoice_id) previous = undefined;
    const active = previous !== undefined && previous.action !== 'undo';
    if (
      (row.action === 'automatic' && previous !== undefined) ||
      (row.action === 'correction' || row.action === 'undo') !== active ||
      (active && previous && row.amount_cents !== previous.amount_cents) ||
      (row.action === 'undo' &&
        previous &&
        (row.account_id !== previous.account_id ||
          row.effective_on !== previous.effective_on ||
          row.cycle_start !== previous.cycle_start))
    )
      throw new BackupValidationError('O histórico de quitação de faturas é inconsistente.');
    previous = row;
  }
}

export async function validateRestoredIntegrity(db: DatabaseReader) {
  const foreignKeys = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (foreignKeys?.foreign_keys !== 1) throw new Error('Integridade referencial indisponível.');
  await assertNoRows(
    db,
    'PRAGMA foreign_key_check',
    'O backup contém referências a registros inexistentes.',
  );
  const integrity = await db.getAllAsync<{ quick_check: string }>('PRAGMA quick_check');
  if (integrity.length !== 1 || integrity[0]?.quick_check !== 'ok')
    throw new BackupValidationError(
      'O banco reconstruído não passou na verificação de integridade.',
    );

  try {
    await readRules(db);
    await readSalaryRules(db);
    await readAutomations(db);
    await readFixedAutoFrom(db);
    const histories = await readFixedExpenseHistories(db);
    for (const history of histories) {
      for (let index = 1; index < history.length; index++) {
        const previous = history[index - 1]!;
        const current = history[index]!;
        if (previous.state === 'deleted' || previous.effectiveFrom > current.effectiveFrom)
          throw new Error('Histórico de recorrência inválido.');
      }
    }
    for (const [table, normalize] of [
      ['categories', normalizeCategoryName],
      ['accounts', normalizeAccountName],
    ] as const) {
      const rows = await db.getAllAsync<{ name: string; name_key: string }>(
        `SELECT name,name_key FROM ${table}`,
      );
      for (const row of rows) {
        const normalized = normalize(row.name);
        if (normalized.name !== row.name || normalized.key !== row.name_key)
          throw new Error('Nome inconsistente.');
      }
    }
    for (const row of await db.getAllAsync<{ name: string; name_key: string }>(
      'SELECT name,name_key FROM credit_cards',
    )) {
      if (!row.name.trim() || cardNameKey(row.name) !== row.name_key)
        throw new Error('Cartão inconsistente.');
    }
  } catch {
    throw new BackupValidationError('Configurações, nomes ou histórico de recorrências inválidos.');
  }

  await validatePaymentHistory(db);
  await assertNoRows(
    db,
    `SELECT 1 FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
    WHERE e.date<i.start_date OR e.date>=i.end_exclusive LIMIT 1`,
    'Compra fora do período de sua fatura.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM credit_invoices i
    LEFT JOIN active_invoice_payments p ON p.invoice_id=i.id
    WHERE i.paid_on IS NOT p.effective_on OR (p.id IS NOT NULL AND (
      p.amount_cents<>(SELECT COALESCE(SUM(e.amount_cents),0) FROM expenses e WHERE e.invoice_id=i.id AND e.cancelled=0)
      OR p.effective_on<(SELECT MAX(e.date) FROM expenses e WHERE e.invoice_id=i.id AND e.cancelled=0)
    )) LIMIT 1`,
    'Fatura e pagamento ativo não conferem.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM credit_cards c WHERE c.limit_cents<COALESCE((
    SELECT SUM(e.amount_cents) FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
    WHERE i.card_id=c.id AND i.paid_on IS NULL AND e.cancelled=0
    ),0) LIMIT 1`,
    'O backup ultrapassa o limite de um cartão.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM fixed_expenses f WHERE NOT EXISTS(
    SELECT 1 FROM fixed_expense_revisions r WHERE r.fixed_expense_id=f.id) LIMIT 1`,
    'Recorrência sem histórico.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM fixed_expense_occurrences o WHERE (o.state='paid')<>
    EXISTS(SELECT 1 FROM expenses e WHERE e.fixed_occurrence_id=o.id AND e.cancelled=0) LIMIT 1`,
    'Estado de cobrança fixa não corresponde aos pagamentos.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM expenses e JOIN fixed_expense_occurrences o ON o.id=e.fixed_occurrence_id
    JOIN fixed_expense_revisions r ON r.id=o.revision_id
    LEFT JOIN credit_invoices i ON i.id=e.invoice_id
    WHERE e.kind<>'expense' OR (e.cancelled=0 AND (
      e.amount_cents<>o.amount_cents OR e.payment_method<>r.payment_method OR e.category_id<>r.category_id
      OR (r.card_id IS NULL AND e.account_id IS NOT r.account_id)
      OR (r.card_id IS NOT NULL AND i.card_id IS NOT r.card_id)
      OR (e.fixed_action='automatic' AND (r.auto_pay<>1 OR o.manual_only<>0 OR e.date<>o.due_date))
    )) LIMIT 1`,
    'Pagamento de gasto fixo incompatível com a cobrança.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM investment_redemptions r JOIN expenses e ON e.id=r.contribution_id
    WHERE e.kind<>'investment' OR (r.cancelled=0 AND (e.cancelled=1 OR r.date<e.date)) LIMIT 1`,
    'Resgate incompatível com o aporte vinculado.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM expenses e WHERE e.kind='investment' AND
    e.amount_cents<(SELECT COALESCE(SUM(r.amount_cents),0) FROM investment_redemptions r
    WHERE r.contribution_id=e.id AND r.cancelled=0) LIMIT 1`,
    'Resgates excedem o aporte.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM investment_allocations a JOIN expenses e ON e.id=a.contribution_id
    JOIN investment_goals g ON g.id=a.goal_id WHERE e.kind<>'investment' OR
    (a.amount_cents>0 AND (e.cancelled=1 OR g.state<>'active')) LIMIT 1`,
    'Alocação de meta incompatível.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM investment_allocation_capacity c WHERE c.remaining_cents<COALESCE((
    SELECT SUM(a.amount_cents) FROM investment_allocations a WHERE a.contribution_id=c.contribution_id
    ),0) LIMIT 1`,
    'Alocações excedem o capital disponível.',
  );
  await assertNoRows(
    db,
    `SELECT 1 FROM investment_allocations GROUP BY goal_id HAVING SUM(amount_cents)>9007199254740991 LIMIT 1`,
    'O progresso de uma meta excede os centavos seguros.',
  );
}
