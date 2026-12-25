export const DATABASE_NAME = 'financeiro.db';

export type SqlValue = string | number | null;

export interface DatabaseReader {
  getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
}

export interface DatabaseConnection extends DatabaseReader {
  execAsync(sql: string): Promise<void>;
  runAsync(
    sql: string,
    ...params: SqlValue[]
  ): Promise<{ changes: number; lastInsertRowId: number }>;
  closeAsync(): Promise<void>;
}

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

// Keeps the oldest allocation links first. A shrinking capacity only reduces amounts.
function trimInvestmentAllocations(contribution: 'NEW.id' | 'NEW.contribution_id') {
  const allowed = `MAX(0,(SELECT remaining_cents FROM investment_allocation_capacity WHERE contribution_id=${contribution}) -
    (SELECT COALESCE(SUM(a.amount_cents),0) FROM investment_allocations a
      WHERE a.contribution_id=${contribution} AND a.id<investment_allocations.id))`;
  return `UPDATE investment_allocations SET amount_cents=${allowed},version=version+1,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE contribution_id=${contribution} AND amount_cents>${allowed};`;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_settings',
    statements: [
      `CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL CHECK (length(key) > 0),
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    version: 2,
    name: 'financial_cycle_rules',
    statements: [
      `CREATE TABLE financial_cycle_rules (
        id INTEGER PRIMARY KEY,
        start_day INTEGER NOT NULL CHECK (typeof(start_day) = 'integer' AND start_day BETWEEN 1 AND 31),
        effective_from TEXT UNIQUE CHECK (effective_from IS NULL OR
          (length(effective_from) = 10 AND effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))
      )`,
      `CREATE UNIQUE INDEX financial_cycle_rules_single_initial
        ON financial_cycle_rules ((1)) WHERE effective_from IS NULL`,
    ],
  },
  {
    version: 3,
    name: 'salary_settings',
    statements: [
      `CREATE TABLE salary_settings (
        id INTEGER PRIMARY KEY,
        effective_from TEXT NOT NULL UNIQUE CHECK (length(effective_from) = 10 AND effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        receipt_day INTEGER NOT NULL CHECK (typeof(receipt_day) = 'integer' AND receipt_day BETWEEN 1 AND 31),
        auto_generate INTEGER NOT NULL CHECK (auto_generate IN (0, 1))
      )`,
    ],
  },
  {
    version: 4,
    name: 'categories',
    statements: [
      `CREATE TABLE categories (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
        name_key TEXT NOT NULL UNIQUE CHECK (length(name_key) > 0),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
      )`,
      `INSERT INTO categories (id, name, name_key) VALUES
        ('00000000-0000-4000-8000-000000000001', 'Alimentação', 'alimentação'),
        ('00000000-0000-4000-8000-000000000002', 'Transporte', 'transporte'),
        ('00000000-0000-4000-8000-000000000003', 'Saúde', 'saúde'),
        ('00000000-0000-4000-8000-000000000004', 'Lazer', 'lazer'),
        ('00000000-0000-4000-8000-000000000005', 'Compras', 'compras')`,
    ],
  },
  {
    version: 5,
    name: 'accounts',
    statements: [
      `CREATE TABLE accounts (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
        name_key TEXT NOT NULL UNIQUE CHECK (length(name_key) > 0),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
      )`,
    ],
  },
  {
    version: 6,
    name: 'income_and_opening_balance',
    statements: [
      `ALTER TABLE salary_settings ADD COLUMN account_id TEXT REFERENCES accounts(id)`,
      `CREATE TABLE opening_balance (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        start_date TEXT NOT NULL CHECK (length(start_date) = 10),
        amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN -9007199254740991 AND 9007199254740991),
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE income (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        date TEXT NOT NULL CHECK (length(date) = 10),
        kind TEXT NOT NULL CHECK (kind IN ('salary','freelance','extra','reimbursement','bonus','other')),
        description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 160),
        amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        account_id TEXT REFERENCES accounts(id),
        salary_month TEXT UNIQUE CHECK (salary_month IS NULL OR length(salary_month) = 7),
        origin TEXT NOT NULL CHECK (origin IN ('manual','automatic')),
        cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((kind = 'salary' AND salary_month IS NOT NULL) OR (kind <> 'salary' AND salary_month IS NULL)),
        CHECK (origin <> 'automatic' OR kind = 'salary')
      )`,
      `CREATE INDEX income_date ON income(cancelled, date, id)`,
    ],
  },
  {
    version: 7,
    name: 'expenses',
    statements: [
      `CREATE TABLE expenses (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        date TEXT NOT NULL CHECK (length(date) = 10 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
        category_id TEXT NOT NULL REFERENCES categories(id),
        payment_method TEXT NOT NULL CHECK (payment_method IN ('debit','credit','pix','cash','boleto')),
        amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        account_id TEXT REFERENCES accounts(id),
        description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
        kind TEXT NOT NULL CHECK (kind IN ('expense','investment')),
        origin TEXT NOT NULL CHECK (origin IN ('manual','template','fixed','system','import')),
        cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (payment_method IN ('cash','credit') OR account_id IS NOT NULL)
      )`,
      `CREATE INDEX expenses_date ON expenses(cancelled, date DESC, id)`,
      `CREATE INDEX expenses_category ON expenses(category_id, date)`,
      `CREATE INDEX expenses_account ON expenses(account_id, date)`,
    ],
  },
  {
    version: 8,
    name: 'expense_templates',
    statements: [
      `CREATE TABLE expense_templates (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
        name_mode TEXT NOT NULL CHECK (name_mode IN ('fixed','variable','suggested')),
        name_value TEXT CHECK (name_value IS NULL OR length(name_value) BETWEEN 1 AND 160),
        amount_mode TEXT NOT NULL CHECK (amount_mode IN ('fixed','variable','suggested')),
        amount_cents INTEGER CHECK (amount_cents IS NULL OR (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991)),
        category_mode TEXT NOT NULL CHECK (category_mode IN ('fixed','variable','suggested')),
        category_id TEXT REFERENCES categories(id),
        payment_mode TEXT NOT NULL CHECK (payment_mode IN ('fixed','variable','suggested')),
        payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('debit','pix','cash','boleto')),
        account_mode TEXT NOT NULL CHECK (account_mode IN ('fixed','variable','suggested')),
        account_id TEXT REFERENCES accounts(id),
        description_mode TEXT NOT NULL CHECK (description_mode IN ('fixed','variable','suggested')),
        description TEXT CHECK (description IS NULL OR length(description) <= 500),
        date_mode TEXT NOT NULL CHECK (date_mode IN ('today','manual')),
        favorite INTEGER NOT NULL CHECK (favorite IN (0,1)),
        position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((name_mode = 'variable') = (name_value IS NULL)),
        CHECK ((amount_mode = 'variable') = (amount_cents IS NULL)),
        CHECK ((category_mode = 'variable') = (category_id IS NULL)),
        CHECK ((payment_mode = 'variable') = (payment_method IS NULL)),
        CHECK ((description_mode = 'variable') = (description IS NULL)),
        CHECK (account_mode <> 'variable' OR account_id IS NULL),
        CHECK (account_mode <> 'fixed' OR account_id IS NOT NULL OR (payment_mode = 'fixed' AND payment_method = 'cash'))
      )`,
      `CREATE INDEX expense_templates_order ON expense_templates(position,id)`,
    ],
  },
  {
    version: 9,
    name: 'fixed_template_names',
    statements: [
      `CREATE TABLE expense_templates_v2 (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
        amount_mode TEXT NOT NULL CHECK (amount_mode IN ('fixed','variable','suggested')),
        amount_cents INTEGER CHECK (amount_cents IS NULL OR (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991)),
        category_mode TEXT NOT NULL CHECK (category_mode IN ('fixed','variable','suggested')),
        category_id TEXT REFERENCES categories(id),
        payment_mode TEXT NOT NULL CHECK (payment_mode IN ('fixed','variable','suggested')),
        payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('debit','pix','cash','boleto')),
        account_mode TEXT NOT NULL CHECK (account_mode IN ('fixed','variable','suggested')),
        account_id TEXT REFERENCES accounts(id),
        description_mode TEXT NOT NULL CHECK (description_mode IN ('fixed','variable','suggested')),
        description TEXT CHECK (description IS NULL OR length(description) <= 500),
        date_mode TEXT NOT NULL CHECK (date_mode IN ('today','manual')),
        favorite INTEGER NOT NULL CHECK (favorite IN (0,1)),
        position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((amount_mode = 'variable') = (amount_cents IS NULL)),
        CHECK ((category_mode = 'variable') = (category_id IS NULL)),
        CHECK ((payment_mode = 'variable') = (payment_method IS NULL)),
        CHECK ((description_mode = 'variable') = (description IS NULL)),
        CHECK (account_mode <> 'variable' OR account_id IS NULL),
        CHECK (account_mode <> 'fixed' OR account_id IS NOT NULL OR (payment_mode = 'fixed' AND payment_method = 'cash'))
      )`,
      `INSERT INTO expense_templates_v2 (id,name,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,description_mode,description,date_mode,favorite,position,created_at,updated_at)
        SELECT id,COALESCE(name_value,title),amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,description_mode,description,date_mode,favorite,position,created_at,updated_at FROM expense_templates`,
      `DROP TABLE expense_templates`,
      `ALTER TABLE expense_templates_v2 RENAME TO expense_templates`,
      `CREATE INDEX expense_templates_order ON expense_templates(position,id)`,
    ],
  },
  {
    version: 10,
    name: 'credit_cards',
    statements: [
      `CREATE TABLE credit_cards (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
        name_key TEXT NOT NULL UNIQUE,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        payment_account_id TEXT NOT NULL REFERENCES accounts(id),
        limit_cents INTEGER NOT NULL CHECK (typeof(limit_cents)='integer' AND limit_cents BETWEEN 0 AND 9007199254740991),
        closing_day INTEGER NOT NULL CHECK (typeof(closing_day)='integer' AND closing_day BETWEEN 1 AND 31),
        due_day INTEGER NOT NULL CHECK (typeof(due_day)='integer' AND due_day BETWEEN 1 AND 31),
        closing_inclusive INTEGER NOT NULL CHECK (closing_inclusive IN (0,1)),
        auto_pay INTEGER NOT NULL CHECK (auto_pay IN (0,1)),
        color TEXT CHECK (color IS NULL OR (length(color)=7 AND substr(color,1,1)='#' AND substr(color,2) NOT GLOB '*[^0-9A-Fa-f]*')),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    version: 11,
    name: 'credit_invoices',
    statements: [
      `CREATE TABLE credit_invoices (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36),
        card_id TEXT NOT NULL REFERENCES credit_cards(id),
        start_date TEXT NOT NULL CHECK (length(start_date)=10),
        end_exclusive TEXT NOT NULL CHECK (length(end_exclusive)=10),
        closing_date TEXT NOT NULL CHECK (length(closing_date)=10),
        due_date TEXT NOT NULL CHECK (length(due_date)=10),
        paid_on TEXT CHECK (paid_on IS NULL OR length(paid_on)=10),
        created_at TEXT NOT NULL,
        CHECK (start_date < end_exclusive),
        CHECK (start_date <= closing_date AND closing_date <= end_exclusive),
        CHECK (due_date >= closing_date),
        UNIQUE(card_id,start_date,end_exclusive,closing_date,due_date)
      )`,
      `ALTER TABLE expenses ADD COLUMN invoice_id TEXT REFERENCES credit_invoices(id)
        CHECK ((payment_method='credit') = (invoice_id IS NOT NULL))`,
      `CREATE INDEX expenses_invoice ON expenses(invoice_id,cancelled)`,
      `CREATE INDEX credit_invoices_card ON credit_invoices(card_id,closing_date,id)`,
    ],
  },
  {
    version: 12,
    name: 'credit_limit_and_templates',
    statements: [
      `CREATE TABLE expense_templates_v3 (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
        amount_mode TEXT NOT NULL CHECK (amount_mode IN ('fixed','variable','suggested')),
        amount_cents INTEGER CHECK (amount_cents IS NULL OR (typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 9007199254740991)),
        category_mode TEXT NOT NULL CHECK (category_mode IN ('fixed','variable','suggested')),
        category_id TEXT REFERENCES categories(id),
        payment_mode TEXT NOT NULL CHECK (payment_mode IN ('fixed','variable','suggested')),
        payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('debit','credit','pix','cash','boleto')),
        account_mode TEXT NOT NULL CHECK (account_mode IN ('fixed','variable','suggested')),
        account_id TEXT REFERENCES accounts(id),
        card_mode TEXT NOT NULL CHECK (card_mode IN ('fixed','variable','suggested')),
        card_id TEXT REFERENCES credit_cards(id),
        description_mode TEXT NOT NULL CHECK (description_mode IN ('fixed','variable','suggested')),
        description TEXT CHECK (description IS NULL OR length(description) <= 500),
        date_mode TEXT NOT NULL CHECK (date_mode IN ('today','manual')),
        favorite INTEGER NOT NULL CHECK (favorite IN (0,1)),
        position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((amount_mode = 'variable') = (amount_cents IS NULL)),
        CHECK ((category_mode = 'variable') = (category_id IS NULL)),
        CHECK ((payment_mode = 'variable') = (payment_method IS NULL)),
        CHECK ((description_mode = 'variable') = (description IS NULL)),
        CHECK (account_mode <> 'variable' OR account_id IS NULL),
        CHECK (account_mode <> 'fixed' OR account_id IS NOT NULL OR (payment_mode = 'fixed' AND payment_method = 'cash')),
        CHECK ((card_mode = 'variable') = (card_id IS NULL)),
        CHECK (payment_mode <> 'fixed' OR payment_method = 'credit' OR card_mode = 'variable'),
        CHECK (payment_mode <> 'fixed' OR payment_method <> 'credit' OR account_mode = 'variable')
      )`,
      `INSERT INTO expense_templates_v3 (id,name,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,card_mode,card_id,description_mode,description,date_mode,favorite,position,created_at,updated_at)
        SELECT id,name,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,'variable',NULL,description_mode,description,date_mode,favorite,position,created_at,updated_at FROM expense_templates`,
      `DROP TABLE expense_templates`,
      `ALTER TABLE expense_templates_v3 RENAME TO expense_templates`,
      `CREATE INDEX expense_templates_order ON expense_templates(position,id)`,
      `CREATE TRIGGER credit_limit_expense_insert BEFORE INSERT ON expenses
        WHEN NEW.payment_method='credit' AND NEW.cancelled=0
        BEGIN
          SELECT RAISE(ABORT,'Fatura paga') WHERE EXISTS(SELECT 1 FROM credit_invoices WHERE id=NEW.invoice_id AND paid_on IS NOT NULL);
          SELECT RAISE(ABORT,'Limite insuficiente') WHERE EXISTS(
            SELECT 1 FROM credit_cards c JOIN credit_invoices ni ON ni.card_id=c.id
            WHERE ni.id=NEW.invoice_id AND NEW.amount_cents > c.limit_cents - COALESCE((
              SELECT SUM(e.amount_cents) FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
              WHERE i.card_id=c.id AND i.paid_on IS NULL AND e.cancelled=0
            ),0)
          );
        END`,
      `CREATE TRIGGER credit_limit_expense_update BEFORE UPDATE OF amount_cents,invoice_id,payment_method,cancelled ON expenses
        WHEN NEW.payment_method='credit' AND NEW.cancelled=0
        BEGIN
          SELECT RAISE(ABORT,'Fatura paga') WHERE EXISTS(SELECT 1 FROM credit_invoices WHERE id=NEW.invoice_id AND paid_on IS NOT NULL);
          SELECT RAISE(ABORT,'Limite insuficiente') WHERE EXISTS(
            SELECT 1 FROM credit_cards c JOIN credit_invoices ni ON ni.card_id=c.id
            WHERE ni.id=NEW.invoice_id AND NEW.amount_cents > c.limit_cents - COALESCE((
              SELECT SUM(e.amount_cents) FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
              WHERE i.card_id=c.id AND i.paid_on IS NULL AND e.cancelled=0 AND e.id<>OLD.id
            ),0)
          );
        END`,
      `CREATE TRIGGER credit_limit_card_update BEFORE UPDATE OF limit_cents ON credit_cards
        BEGIN
          SELECT RAISE(ABORT,'Limite menor que o valor comprometido') WHERE NEW.limit_cents < COALESCE((
            SELECT SUM(e.amount_cents) FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
            WHERE i.card_id=OLD.id AND i.paid_on IS NULL AND e.cancelled=0
          ),0);
        END`,
    ],
  },
  {
    version: 13,
    name: 'invoice_payment_history',
    statements: [
      `CREATE TABLE invoice_payments (
        id INTEGER PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES credit_invoices(id),
        action TEXT NOT NULL CHECK(action IN ('manual','automatic','correction','undo')),
        account_id TEXT NOT NULL REFERENCES accounts(id),
        amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        effective_on TEXT NOT NULL CHECK(length(effective_on)=10),
        cycle_start TEXT NOT NULL CHECK(length(cycle_start)=10 AND cycle_start<=effective_on),
        recorded_at TEXT NOT NULL
      )`,
      'CREATE INDEX invoice_payments_history ON invoice_payments(invoice_id,id DESC)',
      `CREATE VIEW active_invoice_payments AS
        SELECT p.* FROM invoice_payments p
        WHERE p.action<>'undo' AND p.id=(SELECT MAX(h.id) FROM invoice_payments h WHERE h.invoice_id=p.invoice_id)`,
      `CREATE TRIGGER invoice_payment_guard BEFORE INSERT ON invoice_payments BEGIN
        SELECT RAISE(ABORT,'Estado de pagamento inválido') WHERE NOT EXISTS (
          SELECT 1 FROM credit_invoices i WHERE i.id=NEW.invoice_id
            AND ((i.paid_on IS NULL AND NEW.action IN ('manual','automatic')) OR
              (i.paid_on IS NOT NULL AND NEW.action IN ('correction','undo') AND
              EXISTS(SELECT 1 FROM active_invoice_payments a WHERE a.invoice_id=i.id)))
        );
        SELECT RAISE(ABORT,'Automação já processada') WHERE NEW.action='automatic'
          AND EXISTS(SELECT 1 FROM invoice_payments p WHERE p.invoice_id=NEW.invoice_id);
        SELECT RAISE(ABORT,'Total da fatura alterado') WHERE NEW.amount_cents<>(
          SELECT COALESCE(SUM(amount_cents),0) FROM expenses WHERE invoice_id=NEW.invoice_id AND cancelled=0
        );
      END`,
      `CREATE TRIGGER invoice_payment_apply AFTER INSERT ON invoice_payments BEGIN
        UPDATE credit_invoices SET paid_on=CASE WHEN NEW.action='undo' THEN NULL ELSE NEW.effective_on END
          WHERE id=NEW.invoice_id;
      END`,
      `CREATE TRIGGER invoice_payment_date_guard BEFORE UPDATE OF paid_on ON credit_invoices
        WHEN NEW.paid_on IS NOT (SELECT effective_on FROM active_invoice_payments WHERE invoice_id=OLD.id)
        BEGIN SELECT RAISE(ABORT,'Pagamento inconsistente'); END`,
      `CREATE TRIGGER payment_no_edit BEFORE UPDATE ON invoice_payments
        BEGIN SELECT RAISE(ABORT,'Histórico imutável'); END`,
      `CREATE TRIGGER payment_no_delete BEFORE DELETE ON invoice_payments
        BEGIN SELECT RAISE(ABORT,'Histórico imutável'); END`,
      `CREATE TRIGGER paid_purchase_no_edit BEFORE UPDATE ON expenses
        WHEN EXISTS(SELECT 1 FROM credit_invoices WHERE id=OLD.invoice_id AND paid_on IS NOT NULL)
        BEGIN SELECT RAISE(ABORT,'Fatura paga'); END`,
      `CREATE TRIGGER paid_purchase_no_delete BEFORE DELETE ON expenses
        WHEN EXISTS(SELECT 1 FROM credit_invoices WHERE id=OLD.invoice_id AND paid_on IS NOT NULL)
        BEGIN SELECT RAISE(ABORT,'Fatura paga'); END`,
    ],
  },
  {
    version: 14,
    name: 'fixed_expense_recurrences',
    statements: [
      `CREATE TABLE fixed_expenses (
        id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE fixed_expense_revisions (
        id INTEGER PRIMARY KEY,
        fixed_expense_id TEXT NOT NULL REFERENCES fixed_expenses(id),
        effective_from TEXT NOT NULL CHECK(length(effective_from)=10 AND effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
        amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        category_id TEXT NOT NULL REFERENCES categories(id),
        payment_method TEXT NOT NULL CHECK(payment_method IN ('debit','credit','pix','cash','boleto')),
        account_id TEXT REFERENCES accounts(id),
        card_id TEXT REFERENCES credit_cards(id),
        billing_day INTEGER NOT NULL CHECK(typeof(billing_day)='integer' AND billing_day BETWEEN 1 AND 31),
        start_date TEXT NOT NULL CHECK(length(start_date)=10 AND start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        end_date TEXT CHECK(end_date IS NULL OR (length(end_date)=10 AND end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND end_date>=start_date)),
        notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=500),
        auto_pay INTEGER NOT NULL CHECK(auto_pay IN (0,1)),
        state TEXT NOT NULL CHECK(state IN ('active','inactive','archived','deleted')),
        recorded_at TEXT NOT NULL,
        CHECK((payment_method='credit')=(card_id IS NOT NULL)),
        CHECK(payment_method<>'credit' OR account_id IS NULL),
        CHECK(payment_method IN ('cash','credit') OR account_id IS NOT NULL),
        UNIQUE(fixed_expense_id,id)
      )`,
      `CREATE INDEX fixed_expense_revision_history ON fixed_expense_revisions(fixed_expense_id,id DESC)`,
      `CREATE TRIGGER fixed_expense_revision_order BEFORE INSERT ON fixed_expense_revisions
        WHEN EXISTS(SELECT 1 FROM fixed_expense_revisions r WHERE r.fixed_expense_id=NEW.fixed_expense_id
          AND (r.effective_from>NEW.effective_from OR r.state='deleted'))
        BEGIN SELECT RAISE(ABORT,'Histórico de recorrência inválido'); END`,
      `CREATE TRIGGER fixed_expense_revision_no_update BEFORE UPDATE ON fixed_expense_revisions
        BEGIN SELECT RAISE(ABORT,'Histórico de recorrência imutável'); END`,
      `CREATE TRIGGER fixed_expense_revision_no_delete BEFORE DELETE ON fixed_expense_revisions
        BEGIN SELECT RAISE(ABORT,'Histórico de recorrência imutável'); END`,
      `CREATE VIEW current_fixed_expenses AS
        SELECT r.*,f.created_at FROM fixed_expense_revisions r JOIN fixed_expenses f ON f.id=r.fixed_expense_id
        WHERE r.id=(SELECT MAX(h.id) FROM fixed_expense_revisions h WHERE h.fixed_expense_id=r.fixed_expense_id)`,
    ],
  },
  {
    version: 15,
    name: 'fixed_expense_occurrences',
    statements: [
      `CREATE TABLE fixed_expense_occurrences (
        id INTEGER PRIMARY KEY,
        fixed_expense_id TEXT NOT NULL REFERENCES fixed_expenses(id),
        revision_id INTEGER NOT NULL,
        month TEXT NOT NULL CHECK(length(month)=7 AND month=substr(due_date,1,7)),
        due_date TEXT NOT NULL CHECK(length(due_date)=10 AND date(due_date,'+0 days') IS due_date),
        cycle_start TEXT NOT NULL CHECK(length(cycle_start)=10 AND date(cycle_start,'+0 days') IS cycle_start AND cycle_start<=due_date),
        amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','paid','cancelled','withdrawn')),
        reserve_enabled INTEGER NOT NULL CHECK(reserve_enabled IN (0,1)),
        manual_only INTEGER NOT NULL DEFAULT 0 CHECK(manual_only IN (0,1)),
        adjusted INTEGER NOT NULL DEFAULT 0 CHECK(adjusted IN (0,1)),
        warning TEXT CHECK(warning IS NULL OR state='pending'),
        version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
        UNIQUE(fixed_expense_id,month),
        FOREIGN KEY(fixed_expense_id,revision_id) REFERENCES fixed_expense_revisions(fixed_expense_id,id)
      )`,
      'CREATE INDEX fixed_cycle ON fixed_expense_occurrences(cycle_start,state,due_date)',
      "CREATE INDEX fixed_pending ON fixed_expense_occurrences(due_date,id) WHERE state='pending'",
      `ALTER TABLE expenses ADD COLUMN fixed_occurrence_id INTEGER REFERENCES fixed_expense_occurrences(id)
        CHECK((origin='fixed')=(fixed_occurrence_id IS NOT NULL))`,
      `ALTER TABLE expenses ADD COLUMN fixed_action TEXT
        CHECK((fixed_action IS NULL AND fixed_occurrence_id IS NULL) OR
          (fixed_action IS NOT NULL AND fixed_action IN ('automatic','manual','correction') AND fixed_occurrence_id IS NOT NULL))`,
      'CREATE UNIQUE INDEX fixed_single_payment ON expenses(fixed_occurrence_id) WHERE fixed_occurrence_id IS NOT NULL AND cancelled=0',
      `CREATE TRIGGER fixed_payment_guard BEFORE INSERT ON expenses WHEN NEW.origin='fixed'
        BEGIN
          SELECT RAISE(ABORT,'Cobrança incompatível') WHERE NEW.cancelled<>0 OR NEW.kind<>'expense' OR NOT EXISTS(
            SELECT 1 FROM fixed_expense_occurrences o JOIN fixed_expense_revisions r ON r.id=o.revision_id
            WHERE o.id=NEW.fixed_occurrence_id AND o.state='pending' AND o.amount_cents=NEW.amount_cents
              AND r.payment_method=NEW.payment_method AND r.category_id=NEW.category_id
              AND ((r.card_id IS NULL AND r.account_id IS NEW.account_id) OR
                EXISTS(SELECT 1 FROM credit_invoices i WHERE i.id=NEW.invoice_id AND i.card_id=r.card_id))
              AND (NEW.fixed_action<>'automatic' OR (o.manual_only=0 AND r.auto_pay=1 AND NEW.date=o.due_date))
          );
        END`,
      `CREATE TRIGGER fixed_payment_apply AFTER INSERT ON expenses WHEN NEW.origin='fixed'
        BEGIN UPDATE fixed_expense_occurrences SET state='paid',warning=NULL,version=version+1
          WHERE id=NEW.fixed_occurrence_id; END`,
      `CREATE TRIGGER fixed_payment_undo AFTER UPDATE OF cancelled ON expenses
        WHEN OLD.origin='fixed' AND OLD.cancelled=0 AND NEW.cancelled=1
        BEGIN UPDATE fixed_expense_occurrences SET state='pending',manual_only=1,version=version+1
          WHERE id=OLD.fixed_occurrence_id; END`,
      `CREATE TRIGGER fixed_payment_lock BEFORE UPDATE ON expenses
        WHEN (OLD.origin='fixed' OR NEW.origin='fixed') AND NOT (
          OLD.cancelled=0 AND NEW.cancelled=1 AND NEW.id=OLD.id AND NEW.origin=OLD.origin
          AND NEW.fixed_occurrence_id=OLD.fixed_occurrence_id AND NEW.fixed_action=OLD.fixed_action
          AND NEW.amount_cents=OLD.amount_cents AND NEW.date=OLD.date AND NEW.name=OLD.name
          AND NEW.account_id IS OLD.account_id AND NEW.invoice_id IS OLD.invoice_id AND NEW.kind=OLD.kind
          AND NEW.payment_method=OLD.payment_method AND NEW.category_id=OLD.category_id
          AND NEW.description=OLD.description AND NEW.created_at=OLD.created_at)
        BEGIN SELECT RAISE(ABORT,'Use a correção do gasto fixo'); END`,
      `CREATE TRIGGER fixed_payment_keep BEFORE DELETE ON expenses WHEN OLD.origin='fixed'
        BEGIN SELECT RAISE(ABORT,'Histórico de pagamento protegido'); END`,
      `CREATE TRIGGER fixed_occurrence_guard BEFORE UPDATE ON fixed_expense_occurrences
        WHEN NEW.fixed_expense_id<>OLD.fixed_expense_id OR NEW.month<>OLD.month OR NEW.id<>OLD.id
          OR OLD.state='cancelled' OR (NEW.state='paid')<>EXISTS(
            SELECT 1 FROM expenses WHERE fixed_occurrence_id=OLD.id AND cancelled=0)
          OR (OLD.state='paid' AND NEW.state='paid')
        BEGIN SELECT RAISE(ABORT,'Alteração de cobrança inválida'); END`,
      `CREATE TRIGGER fixed_occurrence_keep BEFORE DELETE ON fixed_expense_occurrences
        BEGIN SELECT RAISE(ABORT,'Histórico de cobrança protegido'); END`,
      `CREATE VIEW fixed_expense_schedule AS
        SELECT o.id,o.fixed_expense_id AS fixedExpenseId,o.revision_id AS revisionId,o.month,
          o.due_date AS dueDate,o.cycle_start AS cycleStart,o.amount_cents AS amountCents,
          o.state,o.version,o.warning,r.name,r.category_id AS categoryId,r.payment_method AS paymentMethod,
          r.account_id AS accountId,r.card_id AS cardId,r.notes,r.auto_pay AS autoPay,o.manual_only AS manualOnly,
          o.adjusted,o.reserve_enabled AS reserveEnabled,
          CASE WHEN o.state='pending' AND o.reserve_enabled=1 AND r.payment_method<>'credit'
            THEN o.amount_cents ELSE 0 END AS reservedCents,
          e.id AS expenseId,e.date AS paidOn,e.fixed_action AS action,e.invoice_id AS invoiceId
        FROM fixed_expense_occurrences o JOIN fixed_expense_revisions r ON r.id=o.revision_id
        LEFT JOIN expenses e ON e.fixed_occurrence_id=o.id AND e.cancelled=0`,
    ],
  },
  {
    version: 16,
    name: 'investment_redemptions',
    statements: [
      `CREATE TABLE investment_redemptions (
        id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
        contribution_id TEXT NOT NULL REFERENCES expenses(id),
        date TEXT NOT NULL CHECK(length(date)=10 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 9007199254740991),
        account_id TEXT REFERENCES accounts(id),
        notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=500),
        cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1)),
        version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      'CREATE INDEX investment_redemption_contribution ON investment_redemptions(contribution_id,cancelled,date)',
      'CREATE INDEX investment_redemption_date ON investment_redemptions(cancelled,date)',
      `CREATE TRIGGER investment_redemption_insert BEFORE INSERT ON investment_redemptions BEGIN
        SELECT RAISE(ABORT,'Aporte indisponível ou data anterior ao aporte') WHERE NOT EXISTS (
          SELECT 1 FROM expenses e WHERE e.id=NEW.contribution_id AND e.kind='investment' AND e.cancelled=0 AND e.date<=NEW.date
        );
        SELECT RAISE(ABORT,'Resgate excede o capital disponível') WHERE NEW.cancelled=0 AND NEW.amount_cents+(
          SELECT COALESCE(SUM(r.amount_cents),0) FROM investment_redemptions r WHERE r.contribution_id=NEW.contribution_id AND r.cancelled=0
        )>(SELECT amount_cents FROM expenses WHERE id=NEW.contribution_id);
      END`,
      `CREATE TRIGGER investment_redemption_update BEFORE UPDATE ON investment_redemptions BEGIN
        SELECT RAISE(ABORT,'Histórico de resgate protegido') WHERE OLD.cancelled=1 OR NEW.id<>OLD.id OR NEW.contribution_id<>OLD.contribution_id
          OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1;
        SELECT RAISE(ABORT,'Aporte indisponível ou data anterior ao aporte') WHERE NEW.cancelled=0 AND NOT EXISTS (
          SELECT 1 FROM expenses e WHERE e.id=NEW.contribution_id AND e.kind='investment' AND e.cancelled=0 AND e.date<=NEW.date
        );
        SELECT RAISE(ABORT,'Resgate excede o capital disponível') WHERE NEW.cancelled=0 AND NEW.amount_cents+(
          SELECT COALESCE(SUM(r.amount_cents),0) FROM investment_redemptions r WHERE r.contribution_id=NEW.contribution_id AND r.cancelled=0 AND r.id<>OLD.id
        )>(SELECT amount_cents FROM expenses WHERE id=NEW.contribution_id);
      END`,
      `CREATE TRIGGER investment_redemption_no_delete BEFORE DELETE ON investment_redemptions
        BEGIN SELECT RAISE(ABORT,'Histórico de resgate protegido'); END`,
      `CREATE TRIGGER investment_contribution_update BEFORE UPDATE ON expenses
        WHEN OLD.kind='investment' OR NEW.kind='investment' BEGIN
        SELECT RAISE(ABORT,'Tipo de movimentação protegido') WHERE NEW.kind<>OLD.kind;
        SELECT RAISE(ABORT,'Aporte com resgates ativos') WHERE NEW.cancelled=1 AND EXISTS(
          SELECT 1 FROM investment_redemptions r WHERE r.contribution_id=OLD.id AND r.cancelled=0
        );
        SELECT RAISE(ABORT,'Valor do aporte inferior ao já resgatado') WHERE NEW.amount_cents<(
          SELECT COALESCE(SUM(r.amount_cents),0) FROM investment_redemptions r WHERE r.contribution_id=OLD.id AND r.cancelled=0
        );
        SELECT RAISE(ABORT,'Data do aporte posterior a resgate') WHERE EXISTS(
          SELECT 1 FROM investment_redemptions r WHERE r.contribution_id=OLD.id AND r.cancelled=0 AND r.date<NEW.date
        );
      END`,
      `CREATE TRIGGER investment_contribution_no_delete BEFORE DELETE ON expenses WHEN OLD.kind='investment'
        BEGIN SELECT RAISE(ABORT,'Histórico de aporte protegido'); END`,
    ],
  },
  {
    version: 17,
    name: 'investment_goals',
    statements: [
      `CREATE TABLE investment_goals (
        id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
        name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 160),
        target_cents INTEGER NOT NULL CHECK(typeof(target_cents)='integer' AND target_cents BETWEEN 1 AND 9007199254740991),
        due_date TEXT CHECK(due_date IS NULL OR (
          length(due_date)=10 AND due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          AND substr(due_date,1,4)<>'0000' AND date(due_date,'+0 days') IS NOT NULL AND date(due_date,'+0 days')=due_date
        )),
        notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=500),
        state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived','deleted')),
        version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      'CREATE INDEX investment_goal_state ON investment_goals(state,due_date,id)',
      `CREATE TRIGGER investment_goal_update BEFORE UPDATE ON investment_goals BEGIN
        SELECT RAISE(ABORT,'Histórico de meta protegido') WHERE OLD.state='deleted' OR NEW.id<>OLD.id
          OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1;
      END`,
      `CREATE TRIGGER investment_goal_no_delete BEFORE DELETE ON investment_goals
        BEGIN SELECT RAISE(ABORT,'Histórico de meta protegido'); END`,
    ],
  },
  {
    version: 18,
    name: 'investment_allocations',
    statements: [
      `CREATE TABLE investment_allocations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contribution_id TEXT NOT NULL REFERENCES expenses(id),
        goal_id TEXT NOT NULL REFERENCES investment_goals(id),
        amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 0 AND 9007199254740991),
        version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(contribution_id,goal_id)
      )`,
      'CREATE INDEX investment_allocation_goal ON investment_allocations(goal_id,amount_cents)',
      'CREATE INDEX investment_allocation_contribution ON investment_allocations(contribution_id,id)',
      `CREATE VIEW investment_allocation_capacity AS
        SELECT e.id AS contribution_id, CASE WHEN e.cancelled=1 THEN 0 ELSE e.amount_cents -
          (SELECT COALESCE(SUM(r.amount_cents),0) FROM investment_redemptions r WHERE r.contribution_id=e.id AND r.cancelled=0)
        END AS remaining_cents FROM expenses e WHERE e.kind='investment'`,
      `CREATE TRIGGER investment_allocation_insert BEFORE INSERT ON investment_allocations BEGIN
        SELECT RAISE(ABORT,'Aporte ou meta indisponível') WHERE NOT EXISTS (
          SELECT 1 FROM expenses e WHERE e.id=NEW.contribution_id AND e.kind='investment' AND e.cancelled=0
        ) OR NOT EXISTS (SELECT 1 FROM investment_goals g WHERE g.id=NEW.goal_id AND g.state='active');
        SELECT RAISE(ABORT,'Alocação excede o capital disponível') WHERE NEW.amount_cents+(
          SELECT COALESCE(SUM(a.amount_cents),0) FROM investment_allocations a WHERE a.contribution_id=NEW.contribution_id
        )>(SELECT remaining_cents FROM investment_allocation_capacity WHERE contribution_id=NEW.contribution_id);
      END`,
      `CREATE TRIGGER investment_allocation_update BEFORE UPDATE ON investment_allocations BEGIN
        SELECT RAISE(ABORT,'Identidade de alocação protegida') WHERE NEW.id<>OLD.id OR NEW.contribution_id<>OLD.contribution_id
          OR NEW.goal_id<>OLD.goal_id OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1;
        SELECT RAISE(ABORT,'Aporte ou meta indisponível') WHERE NEW.amount_cents>OLD.amount_cents AND (
          NOT EXISTS (SELECT 1 FROM expenses e WHERE e.id=NEW.contribution_id AND e.kind='investment' AND e.cancelled=0)
          OR NOT EXISTS (SELECT 1 FROM investment_goals g WHERE g.id=NEW.goal_id AND g.state='active'));
        SELECT RAISE(ABORT,'Alocação excede o capital disponível') WHERE NEW.amount_cents>OLD.amount_cents AND NEW.amount_cents+(
          SELECT COALESCE(SUM(a.amount_cents),0) FROM investment_allocations a WHERE a.contribution_id=NEW.contribution_id AND a.id<>OLD.id
        )>(SELECT remaining_cents FROM investment_allocation_capacity WHERE contribution_id=NEW.contribution_id);
      END`,
      `CREATE TRIGGER investment_allocation_no_delete BEFORE DELETE ON investment_allocations
        BEGIN SELECT RAISE(ABORT,'Histórico de vínculo protegido'); END`,
      `CREATE TRIGGER investment_allocation_redeem AFTER INSERT ON investment_redemptions
        WHEN NEW.cancelled=0 BEGIN ${trimInvestmentAllocations('NEW.contribution_id')} END`,
      `CREATE TRIGGER investment_allocation_edit_redemption AFTER UPDATE OF amount_cents,cancelled ON investment_redemptions
        WHEN NEW.cancelled=0 AND NEW.amount_cents>OLD.amount_cents BEGIN ${trimInvestmentAllocations('NEW.contribution_id')} END`,
      `CREATE TRIGGER investment_allocation_edit_contribution AFTER UPDATE OF amount_cents,cancelled ON expenses
        WHEN NEW.kind='investment' AND (NEW.cancelled=1 OR NEW.amount_cents<OLD.amount_cents)
        BEGIN ${trimInvestmentAllocations('NEW.id')} END`,
      `CREATE TRIGGER investment_allocation_release_goal AFTER UPDATE OF state ON investment_goals
        WHEN NEW.state<>'active' BEGIN
          UPDATE investment_allocations SET amount_cents=0,version=version+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
          WHERE goal_id=NEW.id AND amount_cents>0;
        END`,
    ],
  },
];

export const SCHEMA_VERSION = MIGRATIONS.length;

type AppliedMigration = { version: number; name: string };

async function atomic<T>(
  db: DatabaseConnection,
  task: () => Promise<T>,
  begin: 'BEGIN IMMEDIATE' | 'BEGIN DEFERRED' = 'BEGIN IMMEDIATE',
): Promise<T> {
  await db.execAsync(begin);
  try {
    const result = await task();
    await db.execAsync('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.execAsync('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Falha ao reverter a transação SQLite.');
    }
    throw error;
  }
}

// Called before the connection is made available to application consumers.
export async function initializeDatabase(
  db: DatabaseConnection,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<void> {
  for (const [index, migration] of migrations.entries()) {
    if (migration.version !== index + 1 || !migration.name.trim() || !migration.statements.length) {
      throw new Error('Sequência de migrações inválida.');
    }
  }

  await db.execAsync('PRAGMA busy_timeout = 5000');
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.execAsync('PRAGMA foreign_keys = ON');
  const foreignKeys = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (foreignKeys?.foreign_keys !== 1) {
    throw new Error('Não foi possível habilitar a integridade referencial.');
  }

  await atomic(db, async () => {
    await db.execAsync(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL CHECK (version > 0),
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`);
    const applied = await db.getAllAsync<AppliedMigration>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );

    for (const [index, entry] of applied.entries()) {
      const expected = migrations[index];
      if (!expected || entry.version !== expected.version || entry.name !== expected.name) {
        throw new Error('Histórico de migrações incompatível com esta versão do Financeiro.');
      }
    }

    for (const migration of migrations.slice(applied.length)) {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      await db.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
    }
  });
}

export type TransactionConnection = Omit<DatabaseConnection, 'closeAsync'>;

// All application access to this connection must use this queue.
// Do not nest session operations or retain an executor outside its callback.
export class DatabaseSession {
  private readonly connection: DatabaseConnection;
  private tail: Promise<void> = Promise.resolve();
  private closePromise: Promise<void> | undefined;
  private failed = false;

  constructor(connection: DatabaseConnection) {
    this.connection = connection;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.closePromise) {
      return Promise.reject(new Error('Conexão SQLite encerrada.'));
    }
    const result = this.tail.then(() => {
      if (this.failed) {
        throw new Error('Conexão SQLite indisponível após falha de rollback.');
      }
      return task();
    });
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  read<T>(task: (db: DatabaseReader) => Promise<T>): Promise<T> {
    return this.enqueue(() => task(this.connection));
  }

  /** A consistent SQLite snapshot even if another connection commits concurrently.
   * The callback receives a read-only interface and shares the session queue. */
  readSnapshot<T>(task: (db: DatabaseReader) => Promise<T>): Promise<T> {
    return this.queuedAtomic(() => task(this.connection), 'BEGIN DEFERRED');
  }

  transaction<T>(task: (db: TransactionConnection) => Promise<T>): Promise<T> {
    return this.queuedAtomic(() => task(this.connection), 'BEGIN IMMEDIATE');
  }

  private queuedAtomic<T>(
    task: () => Promise<T>,
    begin: 'BEGIN IMMEDIATE' | 'BEGIN DEFERRED',
  ): Promise<T> {
    return this.enqueue(async () => {
      try {
        return await atomic(this.connection, task, begin);
      } catch (error) {
        if (error instanceof AggregateError) {
          this.failed = true;
        }
        throw error;
      }
    });
  }

  close(): Promise<void> {
    this.closePromise ??= this.tail.then(() => this.connection.closeAsync());
    return this.closePromise;
  }
}
