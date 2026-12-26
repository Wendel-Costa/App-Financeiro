import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate, todayLocal } from '../../../core/dates/dates';
import {
  type FinancialCycleRule,
  assertCycleStartDay,
} from '../../financial-cycles/domain/financial-cycle';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  DEFAULT_AUTOMATIONS,
  planSalaryChange,
  validateAutomations,
  validateSalaryRules,
  type AutomationPreferences,
  type SalaryPreferences,
  type SalaryRule,
} from '../domain/financial-settings';

const AUTOMATIONS_KEY = 'financial_automations';
const FIXED_AUTO_FROM = 'fixed_expenses_auto_from';

export async function readFixedAutoFrom(db: DatabaseReader) {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key=?',
    FIXED_AUTO_FROM,
  );
  return row ? parseFinancialDate(row.value) : null;
}

type SalaryRow = {
  amount_cents: number;
  receipt_day: number;
  auto_generate: number;
  effective_from: string;
  account_id: string | null;
};

export async function readSalaryRules(db: DatabaseReader): Promise<readonly SalaryRule[]> {
  const rows = await db.getAllAsync<SalaryRow>(
    'SELECT amount_cents, receipt_day, auto_generate, effective_from, account_id FROM salary_settings ORDER BY effective_from',
  );
  const rules = rows.map((row) => {
    if (row.auto_generate !== 0 && row.auto_generate !== 1)
      throw new Error('Automação salarial inválida.');
    return {
      amountCents: row.amount_cents,
      receiptDay: row.receipt_day,
      autoGenerate: row.auto_generate === 1,
      effectiveFrom: row.effective_from,
      ...(row.account_id ? { accountId: row.account_id } : {}),
    };
  });
  validateSalaryRules(rules);
  return rules;
}

export async function readAutomations(db: DatabaseReader): Promise<AutomationPreferences> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    AUTOMATIONS_KEY,
  );
  const value: AutomationPreferences = row ? JSON.parse(row.value) : { ...DEFAULT_AUTOMATIONS };
  validateAutomations(value);
  // A C38 card with an explicit opt-out must not be charged silently on upgrade.
  // A global opt-in normalizes these legacy flags in the same transaction.
  const legacyManual =
    value.autoPayInvoices &&
    (await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM credit_cards WHERE auto_pay=0 LIMIT 1',
    ));
  return {
    autoPayInvoices: value.autoPayInvoices && !legacyManual,
    reserveFixedExpenses: value.reserveFixedExpenses,
    autoPayFixedExpenses: value.autoPayFixedExpenses,
  };
}

export type FinancialSettingsSnapshot = Readonly<{
  cycleRules: readonly FinancialCycleRule[];
  salaryRules: readonly SalaryRule[];
  automations: AutomationPreferences;
}>;

export class FinancialSettingsRepository {
  private readonly cycles: CycleRuleRepository;

  constructor(private readonly session: DatabaseSession) {
    this.cycles = new CycleRuleRepository(session);
  }

  async load(): Promise<FinancialSettingsSnapshot> {
    const cycleRules = await this.cycles.list();
    return this.session.read(async (db) => ({
      cycleRules,
      salaryRules: await readSalaryRules(db),
      automations: await readAutomations(db),
    }));
  }

  async saveCycle(day: number, today: string): Promise<readonly FinancialCycleRule[]> {
    assertCycleStartDay(day);
    parseFinancialDate(today);
    const existing = await this.cycles.list();
    return existing.length === 0
      ? this.cycles.initialize(day)
      : this.cycles.scheduleChange(day, today);
  }

  saveSalary(input: SalaryPreferences, today: string): Promise<readonly SalaryRule[]> {
    return this.session.transaction(async (db) => {
      const rules = await readSalaryRules(db);
      const next = planSalaryChange(rules, input, today);
      if (next) {
        if (next.accountId && next.accountId !== rules[rules.length - 1]?.accountId) {
          const account = await db.getFirstAsync<{ archived: number }>(
            'SELECT archived FROM accounts WHERE id = ?',
            next.accountId,
          );
          if (!account || account.archived) throw new Error('Selecione uma conta ativa.');
        }
        await db.runAsync(
          `INSERT INTO salary_settings (effective_from, amount_cents, receipt_day, auto_generate, account_id) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(effective_from) DO UPDATE SET amount_cents = excluded.amount_cents, receipt_day = excluded.receipt_day, auto_generate = excluded.auto_generate, account_id = excluded.account_id`,
          next.effectiveFrom,
          next.amountCents,
          next.receiptDay,
          Number(next.autoGenerate),
          next.accountId ?? null,
        );
      }
      return readSalaryRules(db);
    });
  }

  saveAutomations(
    input: AutomationPreferences,
    today: string = todayLocal(),
  ): Promise<AutomationPreferences> {
    validateAutomations(input);
    const value = {
      autoPayInvoices: input.autoPayInvoices,
      reserveFixedExpenses: input.reserveFixedExpenses,
      autoPayFixedExpenses: input.autoPayFixedExpenses,
    };
    return this.session.transaction(async (db) => {
      if (value.autoPayInvoices) {
        await db.runAsync('UPDATE credit_cards SET auto_pay=1 WHERE auto_pay=0');
      }
      // Do not interpret existing unpaid bills as paid when automatic recording is enabled.
      if (value.autoPayFixedExpenses && !(await readAutomations(db)).autoPayFixedExpenses) {
        await db.runAsync(
          `INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
          FIXED_AUTO_FROM,
          parseFinancialDate(today),
          new Date().toISOString(),
        );
      }
      await db.runAsync(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        AUTOMATIONS_KEY,
        JSON.stringify(value),
        new Date().toISOString(),
      );
      return value;
    });
  }
}
