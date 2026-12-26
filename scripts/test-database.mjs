import { cycleNeighbors } from '../build/database-tests/features/financial-cycles/infrastructure/cycle-navigation.js';
import { FirstAccessRepository } from '../build/database-tests/features/first-access/infrastructure/first-access-repository.js';
import {
  prepareRestore,
  RestoreRepository,
} from '../build/database-tests/features/backups/infrastructure/restore-repository.js';
import { BackupRepository } from '../build/database-tests/features/backups/infrastructure/backup-repository.js';
import {
  BACKUP_SCHEMA,
  BACKUP_TABLES,
} from '../build/database-tests/features/backups/domain/backup-schema.js';
import { serializeBackup } from '../build/database-tests/features/backups/domain/backup.js';
import { FinancialReportRepository } from '../build/database-tests/features/reports/infrastructure/financial-report-repository.js';
import {
  getAutomationService,
  automationFailure,
} from '../build/database-tests/features/automations/infrastructure/financial-automation-service.js';
import { FinancialSummaryRepository } from '../build/database-tests/features/financial-summary/infrastructure/financial-summary-repository.js';
import { AllocationRepository } from '../build/database-tests/features/investments/infrastructure/allocation-repository.js';
import {
  allocationTotals,
  goalProgress,
} from '../build/database-tests/features/investments/domain/investment-allocation.js';
import { GoalRepository } from '../build/database-tests/features/investments/infrastructure/goal-repository.js';
import {
  investmentMovements,
  summarizeInvestmentPeriod,
  filterPortfolio,
} from '../build/database-tests/features/investments/domain/investment-history.js';
import { InvestmentRepository } from '../build/database-tests/features/investments/infrastructure/investment-repository.js';
import { summarizeExpenseAmounts } from '../build/database-tests/features/expenses/domain/expense.js';
import { FixedOccurrenceRepository } from '../build/database-tests/features/fixed-expenses/infrastructure/fixed-occurrence-repository.js';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { FixedExpenseRepository } from '../build/database-tests/features/fixed-expenses/infrastructure/fixed-expense-repository.js';
import { InvoicePaymentRepository } from '../build/database-tests/features/credit-invoices/infrastructure/invoice-payment-repository.js';
import { CreditLimitRepository } from '../build/database-tests/features/credit-cards/infrastructure/credit-limit-repository.js';
import { CreditInvoiceRepository } from '../build/database-tests/features/credit-invoices/infrastructure/credit-invoice-repository.js';
import { CreditCardRepository } from '../build/database-tests/features/credit-cards/infrastructure/credit-card-repository.js';
import { ExpenseTemplateRepository } from '../build/database-tests/features/expense-templates/infrastructure/expense-template-repository.js';
import { initialQuickDraft } from '../build/database-tests/features/expense-templates/domain/expense-template.js';
import { ExpenseRepository } from '../build/database-tests/features/expenses/infrastructure/expense-repository.js';
import { IncomeRepository } from '../build/database-tests/features/income/infrastructure/income-repository.js';
import { AccountRepository } from '../build/database-tests/features/accounts/infrastructure/account-repository.js';
import { CategoryRepository } from '../build/database-tests/features/categories/infrastructure/category-repository.js';
import { FinancialSettingsRepository } from '../build/database-tests/features/settings/infrastructure/financial-settings-repository.js';

import { CycleRuleRepository } from '../build/database-tests/features/financial-cycles/infrastructure/cycle-rule-repository.js';

import {
  DatabaseSession,
  initializeDatabase,
  MIGRATIONS,
} from '../build/database-tests/core/database/database.js';

function open(path) {
  const sqlite = new DatabaseSync(path);
  return {
    async execAsync(sql) {
      sqlite.exec(sql);
    },
    async runAsync(sql, ...params) {
      const result = sqlite.prepare(sql).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getFirstAsync(sql, ...params) {
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    async getAllAsync(sql, ...params) {
      return sqlite.prepare(sql).all(...params);
    },
    async closeAsync() {
      sqlite.close();
    },
  };
}

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'financeiro-sqlite-'));
  const path = join(directory, 'financeiro.db');
  const connections = [];
  t.after(async () => {
    for (const connection of connections.reverse()) {
      await connection.closeAsync().catch(() => undefined);
    }
    rmSync(directory, { recursive: true, force: true });
  });
  return () => {
    const connection = open(path);
    connections.push(connection);
    return connection;
  };
}

const count = async (db, table) => (await db.getFirstAsync(`SELECT COUNT(*) AS n FROM ${table}`)).n;
const put = (db, key, value) =>
  db.runAsync(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
    key,
    value,
    '2026-01-01T00:00:00.000Z',
  );

const nextMigration = {
  version: MIGRATIONS.length + 1,
  name: 'test_only',
  statements: [
    'CREATE TABLE test_parent (id INTEGER PRIMARY KEY)',
    'CREATE TABLE test_child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES test_parent(id))',
  ],
};

test('cria banco vazio, registra todas as versões e habilita WAL e chaves estrangeiras', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  assert.equal(await count(db, 'settings'), 0);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(
    (await db.getFirstAsync('SELECT MAX(version) AS version FROM schema_migrations')).version,
    MIGRATIONS.length,
  );
  assert.equal((await db.getFirstAsync('PRAGMA journal_mode')).journal_mode, 'wal');
  assert.equal((await db.getFirstAsync('PRAGMA foreign_keys')).foreign_keys, 1);
});

test('reabertura preserva dados e não repete migrações', async (t) => {
  const connect = fixture(t);
  const first = connect();
  await initializeDatabase(first);
  await put(first, 'example', 'value');
  await first.closeAsync();
  const second = connect();
  await initializeDatabase(second);
  assert.equal(await count(second, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(
    (await second.getFirstAsync('SELECT value FROM settings WHERE key = ?', 'example')).value,
    'value',
  );
});

test('migração incremental preserva registros existentes e mantém integridade referencial', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  await put(db, 'example', 'value');
  await initializeDatabase(db, [...MIGRATIONS, nextMigration]);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length + 1);
  assert.equal(await count(db, 'settings'), 1);
  const session = new DatabaseSession(db);
  await assert.rejects(
    session.transaction((tx) => tx.runAsync('INSERT INTO test_child VALUES (?, ?)', 1, 99)),
    /FOREIGN KEY/,
  );
  assert.equal(await count(db, 'test_child'), 0);
});

test('migração inválida reverte DDL e preserva versão anterior', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  await put(db, 'example', 'value');
  await assert.rejects(
    initializeDatabase(db, [
      ...MIGRATIONS,
      {
        version: MIGRATIONS.length + 1,
        name: 'broken',
        statements: ['CREATE TABLE partial (id INTEGER PRIMARY KEY)', 'INVALID SQL'],
      },
    ]),
  );
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(await count(db, 'settings'), 1);
  assert.equal(
    await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'partial'"),
    null,
  );
});

test('impede abertura de banco com versão mais nova', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, [...MIGRATIONS, nextMigration]);
  await assert.rejects(initializeDatabase(db), /Histórico de migrações incompatível/);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length + 1);
});

test('rejeita sequência de migração com lacuna', async (t) => {
  const db = fixture(t)();
  await assert.rejects(
    initializeDatabase(db, [{ ...nextMigration, version: 3 }]),
    /Sequência de migrações inválida/,
  );
  assert.equal(
    await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'schema_migrations'"),
    null,
  );
});

test('transação confirma escrita parametrizada e rejeita chave duplicada', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const literal = "'; DROP TABLE settings; --";
  await session.transaction((tx) => put(tx, 'example', literal));
  await assert.rejects(
    session.transaction((tx) => put(tx, 'example', 'duplicate')),
    /UNIQUE/,
  );
  assert.equal(
    await session.read(
      async (reader) =>
        (await reader.getFirstAsync('SELECT value FROM settings WHERE key = ?', 'example')).value,
    ),
    literal,
  );
});

test('falha em transação reverte todas as escritas', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await assert.rejects(
    session.transaction(async (tx) => {
      await put(tx, 'first', 'value');
      await put(tx, 'first', 'duplicate');
    }),
  );
  assert.equal(await session.read((reader) => count(reader, 'settings')), 0);
});

test('fila serializa operações e encerra a conexão depois das operações pendentes', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const write = session.transaction(async (tx) => {
    await put(tx, 'first', 'value');
    await gate;
  });
  const read = session.read((reader) => count(reader, 'settings'));
  const close = session.close();
  release();
  await write;
  assert.equal(await read, 1);
  await close;
  await assert.rejects(
    session.read((reader) => count(reader, 'settings')),
    /encerrada/,
  );
});

test('migração real de v1 para v2 preserva preferências existentes', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 1));
  await put(db, 'example', 'value');
  await initializeDatabase(db);
  assert.equal(await count(db, 'financial_cycle_rules'), 0);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(
    (await db.getFirstAsync('SELECT value FROM settings WHERE key = ?', 'example')).value,
    'value',
  );
});

test('repositório inicia uma única regra, mesmo com chamadas concorrentes', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CycleRuleRepository(new DatabaseSession(db));
  assert.deepEqual(await repo.list(), []);
  await assert.rejects(repo.resolve('2027-01-01'));
  const results = await Promise.all([repo.initialize(20), repo.initialize(5)]);
  assert.deepEqual(results, [
    [{ startDay: 20, effectiveFrom: null }],
    [{ startDay: 20, effectiveFrom: null }],
  ]);
  assert.equal(await count(db, 'financial_cycle_rules'), 1);
});

test('mudança programada persiste após reabertura e preserva ciclos históricos', async (t) => {
  const connect = fixture(t);
  const first = connect();
  await initializeDatabase(first);
  const session = new DatabaseSession(first);
  const repo = new CycleRuleRepository(session);
  await repo.initialize(20);
  const before = await repo.resolve('2027-02-10');
  await repo.scheduleChange(5, '2027-02-10');
  await session.close();
  const second = connect();
  await initializeDatabase(second);
  const reopened = new CycleRuleRepository(new DatabaseSession(second));
  assert.deepEqual(await reopened.resolve('2027-02-10'), before);
  assert.equal((await reopened.resolve('2027-02-20')).endExclusive, '2027-03-05');
  assert.equal((await reopened.resolve('2027-03-05')).start, '2027-03-05');
  assert.equal((await reopened.list()).length, 2);
});

test('mudança repetida ou inválida não grava registros extras', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CycleRuleRepository(new DatabaseSession(db));
  await repo.initialize(20);
  await repo.scheduleChange(20, '2027-01-01');
  assert.equal(await count(db, 'financial_cycle_rules'), 1);
  await assert.rejects(repo.scheduleChange(32, '2027-01-01'));
  await repo.scheduleChange(5, '2027-01-01');
  await repo.scheduleChange(10, '2027-01-02');
  assert.deepEqual(await repo.list(), [
    { startDay: 20, effectiveFrom: null },
    { startDay: 10, effectiveFrom: '2027-01-20' },
  ]);
  assert.equal(await count(db, 'financial_cycle_rules'), 2);
  await repo.scheduleChange(20, '2027-01-03');
  assert.equal(await count(db, 'financial_cycle_rules'), 1);
});

test('SQLite rejeita dia inválido e segunda regra inicial', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  await db.runAsync(
    'INSERT INTO financial_cycle_rules (start_day, effective_from) VALUES (?, ?)',
    20,
    null,
  );
  await assert.rejects(
    db.runAsync(
      'INSERT INTO financial_cycle_rules (start_day, effective_from) VALUES (?, ?)',
      5,
      null,
    ),
    /UNIQUE/,
  );
  await assert.rejects(
    db.runAsync(
      'INSERT INTO financial_cycle_rules (start_day, effective_from) VALUES (?, ?)',
      32,
      '2027-01-20',
    ),
    /CHECK/,
  );
  assert.equal(await count(db, 'financial_cycle_rules'), 1);
});

test('migração v2 para v3 preserva a regra de ciclo e as preferências', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 2));
  await put(db, 'example', 'value');
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(25);
  await initializeDatabase(db);
  const result = await new FinancialSettingsRepository(session).load();
  assert.equal(result.cycleRules[0].startDay, 25);
  assert.deepEqual(result.salaryRules, []);
  assert.equal(await count(db, 'settings'), 1);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
});

test('configurações vazias possuem sugestões e não geram registros', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new FinancialSettingsRepository(new DatabaseSession(db));
  assert.deepEqual(await repo.load(), {
    cycleRules: [],
    salaryRules: [],
    automations: { autoPayInvoices: true, reserveFixedExpenses: true, autoPayFixedExpenses: false },
  });
  assert.equal(await count(db, 'salary_settings'), 0);
});

test('configurações de ciclo, salário e automações sobrevivem à reabertura', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new FinancialSettingsRepository(session);
  await repo.saveCycle(15, '2027-01-10');
  await repo.saveSalary({ amountCents: 123456, receiptDay: 27, autoGenerate: true }, '2027-01-10');
  await repo.saveAutomations({
    autoPayInvoices: false,
    reserveFixedExpenses: true,
    autoPayFixedExpenses: false,
  });
  const expected = await repo.load();
  await session.close();
  const second = connect();
  await initializeDatabase(second);
  assert.deepEqual(
    await new FinancialSettingsRepository(new DatabaseSession(second)).load(),
    expected,
  );
});

test('mudanças de salário preservam a regra vigente e substituem somente a futura', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new FinancialSettingsRepository(new DatabaseSession(db));
  const initial = { amountCents: 300000, receiptDay: 20, autoGenerate: true };
  await repo.saveSalary(initial, '2027-01-10');
  await repo.saveSalary({ ...initial, amountCents: 400000 }, '2027-01-31');
  await repo.saveSalary({ ...initial, autoGenerate: false }, '2027-01-31');
  assert.deepEqual((await repo.load()).salaryRules, [
    { ...initial, effectiveFrom: '2027-01-10' },
    { ...initial, autoGenerate: false, effectiveFrom: '2027-02-01' },
  ]);
});

test('configuração inválida não altera dados existentes', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new FinancialSettingsRepository(new DatabaseSession(db));
  const before = await repo.load();
  await assert.rejects(
    repo.saveSalary({ amountCents: -1, receiptDay: 20, autoGenerate: true }, '2027-01-10'),
  );
  await assert.rejects(repo.saveCycle(32, '2027-01-10'));
  await assert.rejects(
    db.runAsync(
      'INSERT INTO salary_settings (effective_from, amount_cents, receipt_day, auto_generate) VALUES (?, ?, ?, ?)',
      '2027-01-10',
      100,
      32,
      1,
    ),
    /CHECK/,
  );
  assert.deepEqual(await repo.load(), before);
});

test('migração v3 para v4 cria somente as cinco categorias padrão e preserva configurações', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 3));
  await put(db, 'example', 'value');
  await initializeDatabase(db);
  const repo = new CategoryRepository(new DatabaseSession(db));
  assert.deepEqual((await repo.list()).map((c) => c.name).sort(), [
    'Alimentação',
    'Compras',
    'Lazer',
    'Saúde',
    'Transporte',
  ]);
  assert.equal(await count(db, 'settings'), 1);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
});

test('cria categoria com UUID, normaliza espaços e impede duplicatas', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CategoryRepository(new DatabaseSession(db));
  const category = await repo.create('  Ensino   Superior ');
  assert.match(
    category.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(category.name, 'Ensino Superior');
  await assert.rejects(repo.create('ENSINO superior'), /Já existe/);
  await assert.rejects(repo.create('   '), /nome/);
  await assert.rejects(repo.create('SAU\u0301DE'), /Já existe/);
  assert.equal((await repo.list()).length, 6);
});

test('edição mantém o identificador e rejeita conflito com outra categoria', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CategoryRepository(new DatabaseSession(db));
  const item = await repo.create('Faculdade');
  assert.deepEqual(await repo.rename(item.id, 'FACULDADE'), { ...item, name: 'FACULDADE' });
  await assert.rejects(repo.rename(item.id, 'Compras'), /Já existe/);
  await assert.rejects(repo.rename('missing', 'Outro'), /não encontrada/);
  assert.equal((await repo.list()).find((c) => c.id === item.id).name, 'FACULDADE');
});

test('arquivamento preserva identificador e referências; reativação restaura seleção', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CategoryRepository(new DatabaseSession(db));
  const item = await repo.create('Faculdade');
  await db.execAsync(
    'CREATE TABLE test_expense (category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT)',
  );
  await db.runAsync('INSERT INTO test_expense VALUES (?)', item.id);
  await repo.setArchived(item.id, true);
  assert.equal(
    (await repo.list()).some((c) => c.id === item.id),
    false,
  );
  assert.equal((await repo.list(true)).find((c) => c.id === item.id).archived, true);
  await assert.rejects(repo.create('FACULDADE'), /Já existe/);
  await assert.rejects(db.runAsync('DELETE FROM categories WHERE id = ?', item.id), /FOREIGN KEY/);
  assert.equal(await count(db, 'test_expense'), 1);
  assert.deepEqual(await repo.setArchived(item.id, false), item);
  assert.equal(
    (await repo.list()).some((c) => c.id === item.id),
    true,
  );
});

test('categorias persistem após reabertura sem recriar padrões arquivados', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new CategoryRepository(session);
  const first = (await repo.list())[0];
  await repo.setArchived(first.id, true);
  await repo.create('Faculdade');
  const expected = await repo.list(true);
  await session.close();
  const second = connect();
  await initializeDatabase(second);
  assert.deepEqual(await new CategoryRepository(new DatabaseSession(second)).list(true), expected);
});

test('cadastros concorrentes de nomes equivalentes criam somente uma categoria', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new CategoryRepository(new DatabaseSession(db));
  const results = await Promise.allSettled([repo.create('Faculdade'), repo.create(' FACULDADE ')]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await repo.list()).length, 6);
});

test('migração v4 para v5 cria contas vazias e preserva categorias', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 4));
  await put(db, 'example', 'value');
  const session = new DatabaseSession(db);
  const category = await new CategoryRepository(session).create('Faculdade');
  await initializeDatabase(db);
  assert.deepEqual(await new AccountRepository(session).list(true), []);
  assert.equal(await count(db, 'settings'), 1);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(
    (await new CategoryRepository(session).list()).find((c) => c.id === category.id).name,
    'Faculdade',
  );
});

test('contas validam nomes e preservam UUID na edição', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new AccountRepository(new DatabaseSession(db));
  const account = await repo.create('  Banco   Exemplo ');
  assert.match(account.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(account.name, 'Banco Exemplo');
  await assert.rejects(repo.create('BANCO EXEMPLO'), /Já existe/);
  await assert.rejects(repo.create(' '), /nome/);
  assert.deepEqual(await repo.rename(account.id, 'Outro banco'), {
    ...account,
    name: 'Outro banco',
  });
  await assert.rejects(repo.rename('missing', 'Outro'), /não encontrada/);
});

test('arquivar e reativar conta preserva referências', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new AccountRepository(new DatabaseSession(db));
  const account = await repo.create('Banco exemplo');
  await db.execAsync(
    'CREATE TABLE test_movement (account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT)',
  );
  await db.runAsync('INSERT INTO test_movement VALUES (?)', account.id);
  await repo.setArchived(account.id, true);
  assert.deepEqual(await repo.list(), []);
  assert.deepEqual(await repo.list(true), [{ ...account, archived: true }]);
  await assert.rejects(repo.create('BANCO EXEMPLO'), /Já existe/);
  await assert.rejects(db.runAsync('DELETE FROM accounts WHERE id = ?', account.id), /FOREIGN KEY/);
  assert.equal(await count(db, 'test_movement'), 1);
  assert.deepEqual(await repo.setArchived(account.id, false), account);
});

test('contas persistem após reabertura', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new AccountRepository(session);
  const item = await repo.create('Banco exemplo');
  await repo.setArchived(item.id, true);
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  assert.deepEqual(await new AccountRepository(new DatabaseSession(reopened)).list(true), [
    { ...item, archived: true },
  ]);
});

test('contas concorrentes com mesmo nome não duplicam', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new AccountRepository(new DatabaseSession(db));
  const results = await Promise.allSettled([
    repo.create('Banco exemplo'),
    repo.create(' BANCO EXEMPLO '),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal((await repo.list()).length, 1);
});

test('migração v5 para v6 preserva salário e contas sem inventar entradas', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 5));
  await db.runAsync(
    'INSERT INTO salary_settings (effective_from,amount_cents,receipt_day,auto_generate) VALUES (?,?,?,?)',
    '2027-01-01',
    300000,
    20,
    1,
  );
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  assert.equal(
    (await new FinancialSettingsRepository(session).load()).salaryRules[0].amountCents,
    300000,
  );
  assert.equal(await new IncomeRepository(session).opening(), null);
  assert.equal(await count(db, 'income'), 0);
});

test('saldo inicial único aceita déficit e não muda a data de início', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new IncomeRepository(new DatabaseSession(db));
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: -500 }, '2027-01-31');
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: 1000 }, '2027-01-31');
  await assert.rejects(
    repo.saveOpening({ startDate: '2027-01-02', amountCents: 1000 }, '2027-01-31'),
  );
  assert.deepEqual(await repo.opening(), { startDate: '2027-01-01', amountCents: 1000 });
  assert.equal(await count(db, 'income'), 0);
});

test('salário automático espera saldo inicial e vencimento; não gera antes do início', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new IncomeRepository(session);
  await new FinancialSettingsRepository(session).saveSalary(
    { amountCents: 300000, receiptDay: 20, autoGenerate: true },
    '2027-01-01',
  );
  assert.equal(await repo.reconcileSalary('2027-01-21'), 0);
  await repo.saveOpening({ startDate: '2027-01-21', amountCents: 50000 }, '2027-01-21');
  assert.equal(await repo.reconcileSalary('2027-02-19'), 0);
  assert.equal(await repo.reconcileSalary('2027-02-20'), 1);
  assert.equal(await repo.reconcileSalary('2027-02-20'), 0);
  assert.equal((await repo.list())[0].salaryMonth, '2027-02');
});

test('reconciliação concorrente, reabertura e regras salariais históricas', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new IncomeRepository(session);
  const settings = new FinancialSettingsRepository(session);
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: 0 }, '2027-01-01');
  await settings.saveSalary(
    { amountCents: 300000, receiptDay: 31, autoGenerate: true },
    '2027-01-01',
  );
  await settings.saveSalary(
    { amountCents: 400000, receiptDay: 31, autoGenerate: true },
    '2027-02-01',
  );
  const counts = await Promise.all([
    repo.reconcileSalary('2027-02-28'),
    repo.reconcileSalary('2027-02-28'),
  ]);
  assert.equal(
    counts.reduce((a, b) => a + b, 0),
    2,
  );
  await session.close();
  const second = connect();
  await initializeDatabase(second);
  const reopened = new IncomeRepository(new DatabaseSession(second));
  assert.equal(await reopened.reconcileSalary('2027-02-28'), 0);
  assert.deepEqual(
    (await reopened.list()).map((r) => [r.date, r.amountCents]),
    [
      ['2027-02-28', 400000],
      ['2027-01-31', 300000],
    ],
  );
});

test('salário corrigido e cancelado não reaparece; restauração explícita preserva identidade', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new IncomeRepository(session);
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: 0 }, '2027-01-01');
  await new FinancialSettingsRepository(session).saveSalary(
    { amountCents: 300000, receiptDay: 20, autoGenerate: true },
    '2027-01-01',
  );
  await repo.reconcileSalary('2027-01-20');
  const old = (await repo.list())[0];
  const corrected = await repo.edit(
    old.id,
    { ...old, amountCents: 290000, date: '2027-01-21' },
    '2027-01-21',
  );
  assert.equal(corrected.amountCents, 290000);
  assert.equal(await repo.reconcileSalary('2027-01-22'), 0);
  await repo.cancel(old.id);
  assert.equal(await repo.reconcileSalary('2027-01-22'), 0);
  assert.deepEqual(await repo.list(), []);
  const restored = await repo.create({ ...old, amountCents: 280000 }, '2027-01-22');
  assert.equal(restored.id, old.id);
  assert.equal(restored.origin, 'manual');
});

test('entrada manual salarial bloqueia duplicata e renda extra aceita conta ativa', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new IncomeRepository(session);
  const accounts = new AccountRepository(session);
  const account = await accounts.create('Banco');
  const input = {
    date: '2027-01-20',
    kind: 'salary',
    description: '',
    amountCents: 300000,
    accountId: account.id,
  };
  const manual = await repo.create(input, '2027-01-21');
  assert.equal(manual.description, 'Salário');
  await assert.rejects(repo.create(input, '2027-01-21'), /Já existe/);
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: 0 }, '2027-01-21');
  await new FinancialSettingsRepository(session).saveSalary(
    { amountCents: 300000, receiptDay: 20, autoGenerate: true, accountId: account.id },
    '2027-01-01',
  );
  assert.equal(await repo.reconcileSalary('2027-01-21'), 0);
  const extra = await repo.create({ ...input, kind: 'extra' }, '2027-01-21');
  assert.equal(extra.accountId, account.id);
  await accounts.setArchived(account.id, true);
  await assert.rejects(repo.create({ ...input, kind: 'extra' }, '2027-01-21'), /conta ativa/);
  assert.equal(
    (await repo.edit(extra.id, { ...extra, amountCents: 100 }, '2027-01-21')).accountId,
    account.id,
  );
});

test('conta salarial é versionada e vinculada a novas entradas automáticas', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new IncomeRepository(session);
  const settings = new FinancialSettingsRepository(session);
  const account = await new AccountRepository(session).create('Banco');
  await repo.saveOpening({ startDate: '2027-01-01', amountCents: 0 }, '2027-01-01');
  const salary = { amountCents: 300000, receiptDay: 20, autoGenerate: true };
  await settings.saveSalary(salary, '2027-01-01');
  await settings.saveSalary({ ...salary, accountId: account.id }, '2027-01-21');
  await repo.reconcileSalary('2027-02-20');
  assert.deepEqual(
    (await repo.list()).map((r) => r.accountId),
    [account.id, null],
  );
});

const sampleExpense = {
  date: '2027-02-19',
  name: 'Mercado',
  categoryId: '00000000-0000-4000-8000-000000000001',
  paymentMethod: 'cash',
  amountCents: 12345,
  accountId: null,
  description: '',
  kind: 'expense',
};
async function expenseFixture(t) {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const cycles = new CycleRuleRepository(session);
  await cycles.initialize(20);
  return { db, session, cycles, repo: new ExpenseRepository(session) };
}
test('migração v6 para v7 preserva entradas, categorias e contas', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 6));
  const session = new DatabaseSession(db);
  const account = await new AccountRepository(session).create('Banco');
  const income = await new IncomeRepository(session).create(
    {
      date: '2027-02-19',
      kind: 'extra',
      description: 'Extra',
      amountCents: 5000,
      accountId: account.id,
    },
    '2027-02-19',
  );
  await initializeDatabase(db);
  assert.equal(await count(db, 'expenses'), 0);
  assert.equal(await count(db, 'categories'), 5);
  assert.deepEqual(await new IncomeRepository(session).list(), [income]);
});
test('gastos em dinheiro sem conta, identificação e limites de ciclo', async (t) => {
  const { repo } = await expenseFixture(t);
  const first = await repo.create(sampleExpense, '2027-02-20');
  const second = await repo.create(
    { ...sampleExpense, date: '2027-02-20', amountCents: 999 },
    '2027-02-20',
  );
  assert.match(first.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(first.id, second.id);
  assert.equal((await repo.cycleFor(first.id)).endInclusive, '2027-02-19');
  assert.equal((await repo.listForCycle('2027-02-19')).totalCents, 12345);
  assert.deepEqual((await repo.listForCycle('2027-02-20')).expenses, [second]);
  assert.deepEqual(await repo.list(), [second, first]);
});
test('gastos exigem categoria ativa, conta quando aplicável e não permitem vínculos inválidos', async (t) => {
  const { db, session, repo } = await expenseFixture(t);
  await assert.rejects(
    repo.create({ ...sampleExpense, paymentMethod: 'pix' }, '2027-02-20'),
    /conta/,
  );
  await assert.rejects(
    repo.create(
      { ...sampleExpense, categoryId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa' },
      '2027-02-20',
    ),
    /categoria ativa/,
  );
  const account = await new AccountRepository(session).create('Banco');
  const saved = await repo.create(
    { ...sampleExpense, paymentMethod: 'pix', accountId: account.id },
    '2027-02-20',
  );
  await new AccountRepository(session).setArchived(account.id, true);
  await new CategoryRepository(session).setArchived(sampleExpense.categoryId, true);
  await assert.rejects(
    repo.create({ ...sampleExpense, paymentMethod: 'pix', accountId: account.id }, '2027-02-20'),
    /categoria ativa/,
  );
  assert.equal(
    (await repo.edit(saved.id, { ...saved, amountCents: 500 }, '2027-02-20')).amountCents,
    500,
  );
  await assert.rejects(
    db.runAsync('DELETE FROM categories WHERE id=?', sampleExpense.categoryId),
    /FOREIGN KEY/,
  );
  await assert.rejects(db.runAsync('DELETE FROM accounts WHERE id=?', account.id), /FOREIGN KEY/);
});
test('edição e cancelamento preservam identidade e não duplicam gastos', async (t) => {
  const { repo, db } = await expenseFixture(t);
  const original = await repo.create(sampleExpense, '2027-02-20');
  const updated = await repo.edit(
    original.id,
    { ...sampleExpense, date: '2027-02-20', amountCents: 300 },
    '2027-02-20',
  );
  assert.equal(updated.id, original.id);
  assert.equal(updated.createdAt, original.createdAt);
  assert.equal((await repo.listForCycle('2027-02-19')).totalCents, 0);
  assert.equal((await repo.listForCycle('2027-02-20')).totalCents, 300);
  await repo.cancel(original.id);
  await repo.cancel(original.id);
  assert.deepEqual(await repo.list(), []);
  assert.equal(await count(db, 'expenses'), 1);
  await assert.rejects(repo.edit(original.id, sampleExpense, '2027-02-20'), /indisponível/);
});
test('impede gastos futuros, valores inválidos, crédito sem cartão e aportes ainda não integrados', async (t) => {
  const { repo, db } = await expenseFixture(t);
  for (const patch of [
    { date: '2027-02-21' },
    { amountCents: 0 },
    { amountCents: 1.5 },
    { paymentMethod: 'credit' },
    { kind: 'investment' },
  ]) {
    await assert.rejects(repo.create({ ...sampleExpense, ...patch }, '2027-02-20'));
  }
  assert.equal(await count(db, 'expenses'), 0);
});
test('reabertura preserva gasto e consulta com mudança de ciclo ainda pendente', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const cycles = new CycleRuleRepository(session);
  const repo = new ExpenseRepository(session);
  await cycles.initialize(20);
  const saved = await repo.create(sampleExpense, '2027-02-19');
  await cycles.scheduleChange(5, '2027-02-19');
  await cycles.scheduleChange(10, '2027-02-19');
  await session.close();
  const second = connect();
  await initializeDatabase(second);
  const reopened = new ExpenseRepository(new DatabaseSession(second));
  assert.deepEqual(await reopened.get(saved.id), saved);
  assert.equal((await reopened.cycleFor(saved.id)).endInclusive, '2027-02-19');
});

const fixedTemplate = {
  name: 'Almoço',
  amount: { mode: 'fixed', value: 2000 },
  category: { mode: 'fixed', value: sampleExpense.categoryId },
  payment: { mode: 'fixed', value: 'cash' },
  account: { mode: 'fixed', value: null },
  description: { mode: 'fixed', value: '' },
  dateMode: 'today',
  favorite: true,
  card: { mode: 'variable', value: null },
};

test('migração v7 para v8 preserva gastos anteriores e cria tabela de modelos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 7));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const expenses = new ExpenseRepository(session);
  // Fixture written using the v7 schema, not the current repository (which requires v11).
  const old = {
    ...sampleExpense,
    id: '00000000-0000-4000-8000-000000000500',
    origin: 'manual',
    cancelled: false,
    createdAt: 'a',
    updatedAt: 'b',
  };
  await db.runAsync(
    'INSERT INTO expenses (id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    old.id,
    old.date,
    old.name,
    old.categoryId,
    old.paymentMethod,
    old.amountCents,
    old.accountId,
    old.description,
    old.kind,
    old.origin,
    old.createdAt,
    old.updatedAt,
  );
  await initializeDatabase(db);
  assert.deepEqual(await expenses.get(old.id), old);
  assert.equal(await count(db, 'expense_templates'), 0);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
});

test('modelos criam, editam, duplicam, favoritam, reordenam e persistem após reabrir', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const models = new ExpenseTemplateRepository(session);
  const first = await models.create(fixedTemplate);
  const second = await models.duplicate(first.id);
  assert.notEqual(second.id, first.id);
  assert.equal(second.name, 'Almoço');
  assert.equal(second.favorite, false);
  await models.edit(second.id, {
    ...second,
    name: 'Jantar',
    amount: { mode: 'suggested', value: 3000 },
  });
  await models.setFavorite(first.id, false);
  await models.move(second.id, -1);
  assert.deepEqual(
    (await models.list()).map((x) => x.id),
    [second.id, first.id],
  );
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  const persisted = await new ExpenseTemplateRepository(new DatabaseSession(reopened)).list();
  assert.deepEqual(
    persisted.map((x) => [x.name, x.favorite, x.amount.value]),
    [
      ['Jantar', false, 3000],
      ['Almoço', false, 2000],
    ],
  );
});

test('modelo fixo registra pelo mesmo repositório, respeita valores fixos e permite desfazer', async (t) => {
  const { repo, session, db } = await expenseFixture(t);
  const models = new ExpenseTemplateRepository(session);
  const model = await models.create(fixedTemplate);
  const draft = initialQuickDraft(model, '2027-02-20');
  const expense = await repo.createFromTemplate(
    model.id,
    { ...draft, amount: '0,01', name: 'outro', date: '01/01/2000' },
    '2027-02-20',
  );
  assert.equal(expense.origin, 'template');
  assert.equal(expense.amountCents, 2000);
  assert.equal(expense.date, '2027-02-20');
  assert.equal(expense.name, 'Almoço');
  assert.equal((await repo.listForCycle('2027-02-20')).totalCents, 2000);
  const changed = await repo.edit(expense.id, { ...expense, amountCents: 2500 }, '2027-02-20');
  assert.equal(changed.origin, 'template');
  await repo.cancel(expense.id);
  assert.deepEqual(await repo.list(), []);
  assert.equal(await count(db, 'expenses'), 1);
});

test('modelo variável valida dados, data e conta; falhas não inserem gastos', async (t) => {
  const { repo, session, db } = await expenseFixture(t);
  const models = new ExpenseTemplateRepository(session);
  const model = await models.create({
    ...fixedTemplate,
    amount: { mode: 'variable', value: null },
    payment: { mode: 'variable', value: null },
    account: { mode: 'variable', value: null },
    dateMode: 'manual',
  });
  const draft = initialQuickDraft(model, '2027-02-20');
  await assert.rejects(repo.createFromTemplate(model.id, draft, '2027-02-20'));
  await assert.rejects(
    repo.createFromTemplate(
      model.id,
      { ...draft, amount: '5,00', date: '21/02/2027', paymentMethod: 'cash' },
      '2027-02-20',
    ),
  );
  await assert.rejects(
    repo.createFromTemplate(
      model.id,
      { ...draft, amount: '5,00', date: '20/02/2027', paymentMethod: 'pix' },
      '2027-02-20',
    ),
  );
  await assert.rejects(
    repo.createFromTemplate(
      model.id,
      { ...draft, amount: '5,00', date: '20/02/2027', paymentMethod: 'credit' },
      '2027-02-20',
    ),
  );
  assert.equal(await count(db, 'expenses'), 0);
  const saved = await repo.createFromTemplate(
    model.id,
    { ...draft, amount: '5,00', date: '19/02/2027', paymentMethod: 'cash' },
    '2027-02-20',
  );
  assert.equal(saved.date, '2027-02-19');
  assert.equal(saved.amountCents, 500);
});

test('arquivamento de categoria ou conta bloqueia modelo e lançamento; excluir modelo preserva histórico', async (t) => {
  const { repo, session, db } = await expenseFixture(t);
  const models = new ExpenseTemplateRepository(session);
  const accounts = new AccountRepository(session);
  const categories = new CategoryRepository(session);
  const account = await accounts.create('Banco');
  const input = {
    ...fixedTemplate,
    payment: { mode: 'fixed', value: 'pix' },
    account: { mode: 'fixed', value: account.id },
  };
  const model = await models.create(input);
  const draft = initialQuickDraft(model, '2027-02-20');
  const expense = await repo.createFromTemplate(model.id, draft, '2027-02-20');
  await accounts.setArchived(account.id, true);
  await assert.rejects(models.create(input), /conta ativa/);
  await assert.rejects(repo.createFromTemplate(model.id, draft, '2027-02-20'), /conta ativa/);
  await accounts.setArchived(account.id, false);
  await categories.setArchived(sampleExpense.categoryId, true);
  await assert.rejects(repo.createFromTemplate(model.id, draft, '2027-02-20'), /categoria ativa/);
  await models.remove(model.id);
  assert.equal(await count(db, 'expense_templates'), 0);
  assert.deepEqual(await repo.get(expense.id), expense);
  await assert.rejects(repo.createFromTemplate(model.id, draft, '2027-02-20'), /não encontrado/);
});

test('migração 9 unifica nomes preservando valores antigos, favoritos, ordem e referências', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 8));
  const categoryId = sampleExpense.categoryId;
  const first = '00000000-0000-4000-8000-000000000111';
  const second = '00000000-0000-4000-8000-000000000112';
  await db.runAsync(
    `INSERT INTO expense_templates
    (id,title,name_mode,name_value,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,description_mode,description,date_mode,favorite,position,created_at,updated_at)
    VALUES (?,?,'suggested',?,'fixed',2000,'fixed',?,'fixed','cash','fixed',NULL,'fixed','','today',1,4,'a','b')`,
    first,
    'Atalho antigo',
    'Nome real',
    categoryId,
  );
  await db.runAsync(
    `INSERT INTO expense_templates
    (id,title,name_mode,name_value,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,description_mode,description,date_mode,favorite,position,created_at,updated_at)
    VALUES (?,?,'variable',NULL,'fixed',3000,'fixed',?,'fixed','cash','fixed',NULL,'fixed','','today',0,5,'c','d')`,
    second,
    'Nome alternativo',
    categoryId,
  );
  await initializeDatabase(db);
  const rows = await new ExpenseTemplateRepository(new DatabaseSession(db)).list();
  assert.deepEqual(
    rows.map((x) => [
      x.id,
      x.name,
      x.favorite,
      x.position,
      x.category.value,
      x.createdAt,
      x.updatedAt,
    ]),
    [
      [first, 'Nome real', true, 4, categoryId, 'a', 'b'],
      [second, 'Nome alternativo', false, 5, categoryId, 'c', 'd'],
    ],
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('cartões: cria, edita, arquiva, reativa e reabre sem perder dados', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const accounts = new AccountRepository(session);
  const linked = await accounts.create('Banco');
  const payment = await accounts.create('Pagamento');
  const cards = new CreditCardRepository(session);
  const input = {
    name: 'Cartão',
    accountId: linked.id,
    paymentAccountId: payment.id,
    limitCents: 123456,
    closingDay: 31,
    dueDay: 10,
    closingInclusive: true,
    autoPay: false,
    color: null,
  };
  const card = await cards.create(input);
  await assert.rejects(cards.create({ ...input, name: ' cartão ' }), /Já existe/);
  await assert.rejects(
    cards.create({
      ...input,
      name: 'Outro',
      paymentAccountId: '00000000-0000-4000-8000-000000000123',
    }),
    /ativas/,
  );
  const edited = await cards.edit(card.id, {
    ...input,
    limitCents: 987654,
    autoPay: true,
    closingInclusive: false,
    color: '#42668A',
  });
  assert.equal(edited.id, card.id);
  assert.equal(edited.limitCents, 987654);
  assert.equal(edited.autoPay, true);
  assert.equal(edited.closingInclusive, false);
  await cards.setArchived(card.id, true);
  assert.equal((await cards.list()).length, 0);
  assert.equal((await cards.list(true))[0].archived, true);
  await accounts.setArchived(payment.id, true);
  await assert.rejects(cards.setArchived(card.id, false), /ativas/);
  await accounts.setArchived(payment.id, false);
  const reactivated = await cards.setArchived(card.id, false);
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  assert.deepEqual(
    await new CreditCardRepository(new DatabaseSession(reopened)).get(card.id),
    reactivated,
  );
  assert.deepEqual(await reopened.getAllAsync('PRAGMA foreign_key_check'), []);
});

async function creditFixture(t) {
  const fixture = await expenseFixture(t);
  const accounts = new AccountRepository(fixture.session);
  const account = await accounts.create('Banco crédito');
  const cards = new CreditCardRepository(fixture.session);
  const card = await cards.create({
    name: 'Cartão',
    accountId: account.id,
    paymentAccountId: account.id,
    limitCents: 100000,
    closingDay: 20,
    dueDay: 25,
    closingInclusive: true,
    autoPay: false,
    color: null,
  });
  const invoices = new CreditInvoiceRepository(fixture.session);
  const purchase = {
    ...sampleExpense,
    date: '2027-01-10',
    paymentMethod: 'credit',
    cardId: card.id,
    amountCents: 50000,
  };
  return { ...fixture, accounts, account, cards, card, invoices, purchase };
}

test('migração 11 mantém cartões e gastos comuns e prepara faturas sem fabricar registros', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 10));
  const session = new DatabaseSession(db);
  const account = await new AccountRepository(session).create('Banco legado');
  const card = await new CreditCardRepository(session).create({
    name: 'Legado',
    accountId: account.id,
    paymentAccountId: account.id,
    limitCents: 10000,
    closingDay: 31,
    dueDay: 5,
    closingInclusive: true,
    autoPay: false,
    color: null,
  });
  const id = '00000000-0000-4000-8000-000000000555';
  await db.runAsync(
    'INSERT INTO expenses (id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id,
    sampleExpense.date,
    sampleExpense.name,
    sampleExpense.categoryId,
    sampleExpense.paymentMethod,
    sampleExpense.amountCents,
    null,
    '',
    'expense',
    'manual',
    'a',
    'b',
  );
  await initializeDatabase(db);
  assert.deepEqual(await new CreditCardRepository(session).get(card.id), card);
  assert.equal(
    (await new ExpenseRepository(session).get(id)).amountCents,
    sampleExpense.amountCents,
  );
  assert.equal(await count(db, 'credit_invoices'), 0);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('compra integra gasto e fatura atômicos, reaproveita agrupamento e não mistura ciclos financeiros', async (t) => {
  const { repo, db, purchase, card, invoices } = await creditFixture(t);
  const first = await repo.create(purchase, '2027-02-20');
  const second = await repo.create(
    { ...purchase, date: '2027-01-20', amountCents: 10000 },
    '2027-02-20',
  );
  const third = await repo.create(
    { ...purchase, date: '2027-01-21', amountCents: 20000 },
    '2027-02-20',
  );
  assert.equal(first.cardId, card.id);
  assert.equal(first.accountId, card.accountId);
  assert.equal(first.invoiceId, second.invoiceId);
  assert.notEqual(first.invoiceId, third.invoiceId);
  const list = await invoices.list(card.id);
  assert.deepEqual(
    list.map((i) => [i.closingDate, i.dueDate, i.totalCents, i.purchases.length]),
    [
      ['2027-02-20', '2027-02-25', 20000, 1],
      ['2027-01-20', '2027-01-25', 60000, 2],
    ],
  );
  assert.equal((await repo.listForCycle('2027-01-10')).totalCents, 0);
  assert.equal((await repo.listForCycle('2027-01-20')).totalCents, 0);
  assert.deepEqual((await repo.listForCycle('2027-01-20')).expenses, []);
  assert.equal((await repo.list()).length, 3);
  assert.equal(await count(db, 'expenses'), 3);
  assert.equal(await count(db, 'credit_invoices'), 2);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('edição, troca de forma, cancelamento e calendário preservam vínculos e limite', async (t) => {
  const { repo, db, purchase, card, cards, invoices } = await creditFixture(t);
  const first = await repo.create(purchase, '2027-02-20');
  await assert.rejects(cards.edit(card.id, { ...card, closingDay: 10 }), /pendentes/);
  await assert.rejects(cards.edit(card.id, { ...card, limitCents: 49999 }), /comprometido/);
  await assert.rejects(
    repo.create({ ...purchase, date: '2027-02-01', amountCents: 50001 }, '2027-02-20'),
    /Limite insuficiente/,
  );
  assert.equal(await count(db, 'credit_invoices'), 1);
  const changed = await repo.edit(
    first.id,
    { ...purchase, date: '2027-01-21', amountCents: 100000 },
    '2027-02-20',
  );
  assert.equal(changed.id, first.id);
  assert.notEqual(changed.invoiceId, first.invoiceId);
  assert.equal((await invoices.list()).length, 1);
  await assert.rejects(
    repo.create({ ...purchase, amountCents: 1 }, '2027-02-20'),
    /Limite insuficiente/,
  );
  const cash = await repo.edit(first.id, sampleExpense, '2027-02-20');
  assert.equal(cash.invoiceId, undefined);
  assert.equal((await invoices.list()).length, 0);
  const next = await repo.create(purchase, '2027-02-20');
  await repo.cancel(next.id);
  assert.equal((await invoices.list()).length, 0);
  await cards.edit(card.id, { ...card, closingDay: 10 });
  const updated = await repo.create({ ...purchase, date: '2027-01-11' }, '2027-02-20');
  assert.equal((await invoices.get(updated.invoiceId)).closingDate, '2027-02-10');
  assert.equal((await invoices.get(first.invoiceId)).closingDate, '2027-01-20');
});

test('cartões isolados, compras simultâneas e faturas pagas não modificáveis', async (t) => {
  const { repo, session, db, purchase, card, cards, invoices } = await creditFixture(t);
  const results = await Promise.allSettled([
    repo.create({ ...purchase, amountCents: 60000 }, '2027-02-20'),
    repo.create({ ...purchase, amountCents: 60000 }, '2027-02-20'),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const [saved] = await repo.list();
  const other = await cards.create({ ...card, name: 'Outro' });
  await repo.create({ ...purchase, cardId: other.id, amountCents: 100000 }, '2027-02-20');
  assert.equal((await invoices.list(other.id))[0].totalCents, 100000);
  await assert.rejects(
    db.runAsync('UPDATE credit_invoices SET paid_on=? WHERE id=?', '2027-01-25', saved.invoiceId),
    /inconsistente/,
  );
  await new InvoicePaymentRepository(session).pay(
    {
      invoiceId: saved.invoiceId,
      accountId: card.paymentAccountId,
      effectiveOn: '2027-01-25',
      expectedCents: saved.amountCents,
      previousId: null,
    },
    '2027-02-20',
  );
  await assert.rejects(
    repo.edit(saved.id, { ...purchase, amountCents: 1 }, '2027-02-20'),
    /faturas pagas/,
  );
  await assert.rejects(repo.cancel(saved.id), /faturas pagas/);
  await assert.rejects(repo.create({ ...purchase, amountCents: 1 }, '2027-02-20'), /já paga/);
  await cards.edit(card.id, { ...card, closingDay: 15, dueDay: 20 });
  await assert.rejects(repo.create({ ...purchase, amountCents: 1 }, '2027-02-20'), /já paga/);
  await repo.create({ ...purchase, date: '2027-01-26', amountCents: 100000 }, '2027-02-20');
  assert.equal((await invoices.get(saved.invoiceId)).closingDate, '2027-01-20');
  assert.equal((await invoices.get(saved.invoiceId)).dueDate, '2027-01-25');
});

test('crédito exige cartão e contas ativos e o banco rejeita vínculos inconsistentes', async (t) => {
  const { repo, db, purchase, card, cards, accounts, account } = await creditFixture(t);
  await cards.setArchived(card.id, true);
  await assert.rejects(repo.create(purchase, '2027-02-20'), /cartão ativo/);
  await cards.setArchived(card.id, false);
  await accounts.setArchived(account.id, true);
  await assert.rejects(repo.create(purchase, '2027-02-20'), /contas do cartão/);
  assert.equal(await count(db, 'credit_invoices'), 0);
  const normal = await repo.create(sampleExpense, '2027-02-20');
  await assert.rejects(
    db.runAsync("UPDATE expenses SET payment_method='credit' WHERE id=?", normal.id),
    /CHECK constraint failed/,
  );
});

test('migração 12 preserva modelos existentes e acrescenta cartão variável', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 11));
  const id = '00000000-0000-4000-8000-000000000550';
  await db.runAsync(
    `INSERT INTO expense_templates
  (id,name,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,description_mode,description,date_mode,favorite,position,created_at,updated_at)
  VALUES (?,?,'fixed',2000,'fixed',?,'fixed','cash','fixed',NULL,'fixed','','today',1,4,'a','b')`,
    id,
    'Legado',
    sampleExpense.categoryId,
  );
  await initializeDatabase(db);
  const model = await new ExpenseTemplateRepository(new DatabaseSession(db)).get(id);
  assert.deepEqual(model.card, { mode: 'variable', value: null });
  assert.equal(model.position, 4);
  assert.equal(model.favorite, true);
  assert.equal(model.name, 'Legado');
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});
test('limite compartilhado por compras manuais e rápidas, edição, cancelamento e faturas pagas', async (t) => {
  const { repo, db, session, purchase, card } = await creditFixture(t);
  const limits = new CreditLimitRepository(session);
  const models = new ExpenseTemplateRepository(session);
  const model = await models.create({
    ...fixedTemplate,
    payment: { mode: 'fixed', value: 'credit' },
    card: { mode: 'fixed', value: card.id },
    amount: { mode: 'fixed', value: 50000 },
  });
  const first = await repo.create(purchase, '2027-02-20');
  const quick = await repo.createFromTemplate(
    model.id,
    initialQuickDraft(model, '2027-02-20'),
    '2027-02-20',
  );
  assert.equal(quick.cardId, card.id);
  assert.equal((await limits.list())[0].availableCents, 0);
  assert.equal((await limits.list(first.id))[0].availableCents, 50000);
  await assert.rejects(
    repo.createFromTemplate(model.id, initialQuickDraft(model, '2027-02-20'), '2027-02-20'),
    /Limite insuficiente/,
  );
  await assert.rejects(
    db.runAsync('UPDATE expenses SET amount_cents=? WHERE id=?', 50001, first.id),
    /Limite insuficiente/,
  );
  await assert.rejects(
    db.runAsync('UPDATE credit_cards SET limit_cents=? WHERE id=?', 99999, card.id),
    /comprometido/,
  );
  assert.equal((await repo.listForCycle('2027-02-20')).totalCents, 0);
  await repo.cancel(quick.id);
  assert.equal((await limits.list())[0].usedCents, 50000);
  await new InvoicePaymentRepository(session).pay(
    {
      invoiceId: first.invoiceId,
      accountId: card.paymentAccountId,
      effectiveOn: '2027-01-25',
      expectedCents: first.amountCents,
      previousId: null,
    },
    '2027-02-20',
  );
  assert.equal((await limits.list())[0].usedCents, 0);
  assert.equal((await limits.list())[0].availableCents, 100000);
  const normal = await repo.create(sampleExpense, '2027-02-20');
  const cycle = await repo.listForCycle(normal.date);
  assert.equal(cycle.totalCents, normal.amountCents);
  assert.deepEqual(
    cycle.expenses.map((e) => e.id),
    [normal.id],
  );
});

async function paymentFixture(t, autoPay = true) {
  const f = await creditFixture(t);
  if (autoPay) await f.cards.edit(f.card.id, { ...f.card, autoPay: true });
  const purchase = await f.repo.create(f.purchase, '2027-01-12');
  const payments = new InvoicePaymentRepository(f.session);
  const limits = new CreditLimitRepository(f.session);
  const input = {
    invoiceId: purchase.invoiceId,
    accountId: f.account.id,
    effectiveOn: '2027-01-18',
    expectedCents: 50000,
    previousId: null,
  };
  return { ...f, first: purchase, payments, limits, input };
}
test('migração 13 preserva compras e faturas do C19 sem criar pagamentos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 12));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const account = await new AccountRepository(session).create('Conta antiga');
  const card = await new CreditCardRepository(session).create({
    name: 'Cartão antigo',
    accountId: account.id,
    paymentAccountId: account.id,
    limitCents: 50000,
    closingDay: 20,
    dueDay: 25,
    closingInclusive: true,
    autoPay: false,
    color: null,
  });
  const repo = new ExpenseRepository(session);
  const expense = await repo.create(
    {
      ...sampleExpense,
      date: '2027-01-10',
      paymentMethod: 'credit',
      cardId: card.id,
      amountCents: 40000,
    },
    '2027-01-21',
  );
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.deepEqual(await repo.get(expense.id), expense);
  assert.equal(await count(db, 'invoice_payments'), 0);
  assert.equal((await new CreditInvoiceRepository(session).get(expense.invoiceId)).paidOn, null);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});
test('pagamento antecipado, correção de conta e ciclo, desfazer e novo registro sem duplicar gastos', async (t) => {
  const { session, accounts, payments, limits, repo, invoices, db, first, input } =
    await paymentFixture(t);
  const income = new IncomeRepository(session);
  const other = await accounts.create('Outra conta');
  const today = '2027-02-05';
  assert.equal(await payments.cashAfterPayments(today), null);
  await income.saveOpening({ startDate: '2027-01-01', amountCents: 40000 }, today);
  const paid = await payments.pay(input, today);
  assert.equal(paid.cycleStart, '2026-12-20');
  assert.equal((await invoices.get(first.invoiceId)).paidOn, '2027-01-18');
  assert.equal((await limits.list())[0].availableCents, 100000);
  assert.equal((await payments.listForCycle('2027-01-19')).totalCents, 50000);
  assert.equal((await payments.listForCycle('2027-01-20')).totalCents, 0);
  assert.equal((await repo.listForCycle('2027-01-18')).totalCents, 0);
  assert.equal(await payments.cashAfterPayments(today), -10000);
  assert.equal(await payments.reconcile(today), 0);
  await assert.rejects(repo.cancel(first.id), /pagas/);
  await assert.rejects(
    db.runAsync('UPDATE expenses SET cancelled=1 WHERE id=?', first.id),
    /Fatura paga/,
  );
  const changed = await payments.correct(
    { ...input, accountId: other.id, previousId: paid.id, effectiveOn: '2027-01-22' },
    today,
  );
  assert.equal(changed.cycleStart, '2027-01-20');
  assert.equal((await payments.listForCycle('2027-01-19')).totalCents, 0);
  const active = await payments.listForCycle('2027-01-22');
  assert.equal(active.totalCents, 50000);
  assert.equal(active.payments[0].accountId, other.id);
  assert.equal(await payments.cashAfterPayments(today), -10000);
  await assert.rejects(payments.undo(input.invoiceId, paid.id), /alterada/);
  const undo = await payments.undo(input.invoiceId, changed.id);
  assert.equal((await invoices.get(input.invoiceId)).paidOn, null);
  assert.equal(await payments.reconcile(today), 0);
  assert.equal((await limits.list())[0].usedCents, 50000);
  assert.equal(await payments.cashAfterPayments(today), 40000);
  assert.equal((await payments.listForCycle('2027-01-22')).totalCents, 0);
  await payments.pay({ ...input, previousId: undo.id }, today);
  assert.equal(await count(db, 'expenses'), 1);
  assert.equal(await count(db, 'active_invoice_payments'), 1);
  assert.deepEqual(
    (await payments.history(input.invoiceId)).map((e) => e.action),
    ['manual', 'undo', 'correction', 'manual'],
  );
  await assert.rejects(db.runAsync('DELETE FROM invoice_payments'), /imutável/);
  await assert.rejects(db.runAsync('UPDATE credit_invoices SET paid_on=NULL'), /inconsistente/);
});

test('automação recupera vencimentos após meses sem acesso, usa datas corretas e respeita desfazer', async (t) => {
  const { payments, repo, purchase, input, limits, db } = await paymentFixture(t);
  const second = await repo.create(
    { ...purchase, date: '2027-02-11', amountCents: 12000 },
    '2027-02-15',
  );
  assert.equal(await payments.reconcile('2027-01-24'), 0);
  const updates = [];
  const unsubscribe = payments.subscribe(() => updates.push(true));
  assert.equal(await payments.reconcile('2027-04-01'), 2);
  assert.equal((await limits.list())[0].usedCents, 0);
  const [a] = await payments.history(input.invoiceId);
  const [b] = await payments.history(second.invoiceId);
  assert.equal(a.action, 'automatic');
  assert.equal(a.effectiveOn, '2027-01-25');
  assert.equal(b.effectiveOn, '2027-02-25');
  assert.equal(a.accountId, input.accountId);
  assert.equal((await payments.listForCycle('2027-02-19')).totalCents, 50000);
  assert.equal((await payments.listForCycle('2027-02-20')).totalCents, 12000);
  for (let i = 0; i < 10; i++) assert.equal(await payments.reconcile('2027-04-01'), 0);
  assert.equal(updates.length, 1);
  unsubscribe();
  await payments.undo(input.invoiceId, a.id);
  assert.equal(await payments.reconcile('2027-04-02'), 0);
  assert.equal((await limits.list())[0].usedCents, 50000);
  assert.equal(await count(db, 'active_invoice_payments'), 1);
  assert.equal(updates.length, 1);
});
test('chaves global e individual, conta arquivada e cartão arquivado impedem quitação automática', async (t) => {
  const { payments, session, accounts, account, cards, card, input } = await paymentFixture(
    t,
    false,
  );
  const settings = new FinancialSettingsRepository(session);
  const prefs = (await settings.load()).automations;
  const due = '2027-01-25';
  assert.equal(await payments.reconcile(due), 0);
  await settings.saveAutomations({ ...prefs, autoPayInvoices: false });
  await cards.edit(card.id, { ...card, autoPay: true });
  assert.equal(await payments.reconcile(due), 0);
  await settings.saveAutomations({ ...prefs, autoPayInvoices: true });
  await cards.setArchived(card.id, true);
  assert.equal(await payments.reconcile(due), 0);
  await cards.setArchived(card.id, false);
  await accounts.setArchived(account.id, true);
  assert.equal(await payments.reconcile(due), 0);
  await assert.rejects(payments.pay(input, due), /ativa/);
  await accounts.setArchived(account.id, false);
  assert.equal(await payments.reconcile(due), 1);
  const [auto] = await payments.history(input.invoiceId);
  const correction = await payments.correct(
    { ...input, previousId: auto.id, effectiveOn: '2027-01-24' },
    due,
  );
  assert.equal(correction.action, 'correction');
  assert.equal(await payments.reconcile(due), 0);
});
test('pagamentos concorrentes, inclusive automação, geram uma única saída', async (t) => {
  const { payments, input, db } = await paymentFixture(t);
  const today = '2027-01-25';
  const results = await Promise.allSettled([
    payments.pay(input, today),
    payments.reconcile(today),
    payments.pay(input, today),
  ]);
  assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
  assert.equal(await count(db, 'invoice_payments'), 1);
  assert.equal(await count(db, 'active_invoice_payments'), 1);
  assert.equal((await payments.listForCycle(input.effectiveOn)).totalCents, 50000);
});
test('rollback mantém fatura pendente e limite intacto se falhar a gravação', async (t) => {
  const { payments, input, db, limits, invoices } = await paymentFixture(t);
  await db.execAsync(
    "CREATE TRIGGER fail_payment BEFORE UPDATE OF paid_on ON credit_invoices BEGIN SELECT RAISE(ABORT,'Falha simulada'); END",
  );
  await assert.rejects(payments.pay(input, '2027-01-25'), /Falha simulada/);
  assert.equal(await count(db, 'invoice_payments'), 0);
  assert.equal((await invoices.get(input.invoiceId)).paidOn, null);
  assert.equal((await limits.list())[0].usedCents, 50000);
});
test('não aceita data futura, anterior à compra, total desatualizado ou fatura vazia', async (t) => {
  const { payments, input, repo, first, db } = await paymentFixture(t);
  const today = '2027-01-25';
  await assert.rejects(payments.pay({ ...input, effectiveOn: '2027-01-26' }, today), /futura/);
  await assert.rejects(
    payments.pay({ ...input, effectiveOn: '2027-01-09' }, today),
    /última compra/,
  );
  await assert.rejects(payments.pay({ ...input, expectedCents: 49999 }, today), /valor/);
  await repo.cancel(first.id);
  await assert.rejects(payments.pay(input, today), /compras ativas/);
  assert.equal(await payments.reconcile(today), 0);
  assert.equal(await count(db, 'invoice_payments'), 0);
});
test('desfazer após reutilizar limite expõe excesso e bloqueia novas compras', async (t) => {
  const { payments, input, repo, purchase, limits } = await paymentFixture(t);
  const today = '2027-02-19';
  const paid = await payments.pay(input, today);
  await repo.create({ ...purchase, date: today, amountCents: 80000 }, today);
  await payments.undo(input.invoiceId, paid.id);
  const [limit] = await limits.list();
  assert.equal(limit.usedCents, 130000);
  assert.equal(limit.availableCents, 0);
  await assert.rejects(
    repo.create({ ...purchase, date: today, amountCents: 1 }, today),
    /Limite insuficiente/,
  );
});

test('C21 lista somente totais ativos e carrega separadamente as compras da fatura escolhida', async (t) => {
  const { invoices, repo, purchase, card, cards } = await creditFixture(t);
  const today = '2027-02-15';
  const a = await repo.create(purchase, today);
  const b = await repo.create({ ...purchase, name: 'Lanche', amountCents: 1200 }, today);
  const c = await repo.create({ ...purchase, date: '2027-01-22', amountCents: 300 }, today);
  const other = await cards.create({ ...card, name: 'Segundo' });
  const d = await repo.create({ ...purchase, cardId: other.id, amountCents: 444 }, today);
  await repo.cancel(b.id);
  const summaries = await invoices.summaries();
  assert.equal(summaries.length, 3);
  assert.ok(summaries.every((item) => !('purchases' in item)));
  assert.equal(summaries.find((item) => item.id === a.invoiceId).totalCents, 50000);
  assert.deepEqual(
    (await invoices.details(a.invoiceId)).purchases.map((item) => item.id),
    [a.id],
  );
  assert.deepEqual(
    (await invoices.details(d.invoiceId)).purchases.map((item) => item.id),
    [d.id],
  );
  await repo.cancel(c.id);
  await assert.rejects(invoices.details(c.invoiceId), /compras ativas/);
  assert.equal((await invoices.summaries()).length, 2);
});
test('C21 reflete pagamento, correção e reversão no resumo e nos detalhes sem alterar a compra', async (t) => {
  const { payments, input, invoices, first } = await paymentFixture(t);
  const initial = await invoices.details(input.invoiceId);
  const paid = await payments.pay(input, '2027-02-01');
  assert.equal((await invoices.summaries())[0].paidOn, input.effectiveOn);
  const updated = await payments.correct(
    { ...input, effectiveOn: '2027-01-24', previousId: paid.id },
    '2027-02-01',
  );
  assert.equal((await invoices.details(first.invoiceId)).paidOn, '2027-01-24');
  assert.equal((await invoices.summaries())[0].paidOn, '2027-01-24');
  await payments.undo(input.invoiceId, updated.id);
  assert.equal((await invoices.summaries())[0].paidOn, null);
  assert.deepEqual(await invoices.details(first.invoiceId), initial);
});

const fixedInput = {
  name: 'Academia',
  amountCents: 10000,
  categoryId: sampleExpense.categoryId,
  paymentMethod: 'cash',
  accountId: null,
  cardId: null,
  billingDay: 5,
  startDate: '2027-01-01',
  endDate: null,
  notes: 'Mensalidade',
  autoPay: false,
};
async function fixedFixture(t) {
  const f = await creditFixture(t);
  return { ...f, fixed: new FixedExpenseRepository(f.session) };
}

test('C22 migração 14 preserva compras e pagamentos anteriores sem gerar compromissos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 13));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const account = await new AccountRepository(session).create('Banco legado');
  const card = await new CreditCardRepository(session).create({
    name: 'Cartão legado',
    accountId: account.id,
    paymentAccountId: account.id,
    limitCents: 50000,
    closingDay: 20,
    dueDay: 25,
    closingInclusive: true,
    autoPay: false,
    color: null,
  });
  const expenses = new ExpenseRepository(session);
  const expense = await expenses.create(
    { ...sampleExpense, date: '2027-01-10', paymentMethod: 'credit', cardId: card.id },
    '2027-02-01',
  );
  const payments = new InvoicePaymentRepository(session);
  const paid = await payments.pay(
    {
      invoiceId: expense.invoiceId,
      accountId: account.id,
      effectiveOn: '2027-01-25',
      expectedCents: expense.amountCents,
      previousId: null,
    },
    '2027-02-01',
  );
  const invoices = new CreditInvoiceRepository(session);
  const before = await invoices.details(expense.invoiceId);
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.equal(await count(db, 'fixed_expenses'), 0);
  assert.equal(await count(db, 'fixed_expense_revisions'), 0);
  assert.deepEqual(await expenses.get(expense.id), expense);
  assert.deepEqual(await invoices.details(expense.invoiceId), before);
  assert.deepEqual(
    (await payments.history(expense.invoiceId)).map((event) => ({ ...event })),
    [paid],
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C22 cadastro e revisões persistem após fechar e reabrir a conexão', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const repo = new FixedExpenseRepository(session);
  const created = await repo.create(fixedInput, '2027-01-01');
  assert.match(created.id, /^[0-9a-f-]{36}$/);
  const edited = await repo.edit(
    created.id,
    { ...fixedInput, amountCents: 12500 },
    '2027-02-10',
    created.revisionId,
  );
  assert.equal(edited.id, created.id);
  assert.equal(edited.createdAt, created.createdAt);
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  const read = new FixedExpenseRepository(new DatabaseSession(reopened));
  assert.deepEqual(await read.list(), [edited]);
  assert.deepEqual(await read.history(created.id), [created, edited]);
  assert.deepEqual(
    (await read.preview('2027-01-01', '2027-04-01')).map((item) => [
      item.dueDate,
      item.input.amountCents,
    ]),
    [
      ['2027-01-05', 10000],
      ['2027-02-05', 10000],
      ['2027-03-05', 12500],
    ],
  );
  assert.deepEqual(await reopened.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C22 valida vínculos de categoria, conta e cartão sem deixar cadastro parcial', async (t) => {
  const { db, fixed, account, card } = await fixedFixture(t);
  await assert.rejects(
    fixed.create(
      { ...fixedInput, categoryId: '00000000-0000-4000-8000-000000000099' },
      '2027-01-01',
    ),
    /categoria ativa/,
  );
  await assert.rejects(
    fixed.create({ ...fixedInput, paymentMethod: 'pix' }, '2027-01-01'),
    /conta/,
  );
  await assert.rejects(
    fixed.create({ ...fixedInput, amountCents: -100 }, '2027-01-01'),
    /maior que zero/,
  );
  await assert.rejects(
    fixed.create(
      { ...fixedInput, paymentMethod: 'credit', accountId: account.id, cardId: card.id },
      '2027-01-01',
    ),
    /conta será definida/,
  );
  assert.equal(await count(db, 'fixed_expenses'), 0);
  assert.equal(await count(db, 'fixed_expense_revisions'), 0);
  const pix = await fixed.create(
    { ...fixedInput, paymentMethod: 'pix', accountId: account.id },
    '2027-01-01',
  );
  assert.equal(pix.accountId, account.id);
  const credit = await fixed.create(
    { ...fixedInput, paymentMethod: 'credit', cardId: card.id, autoPay: true },
    '2027-01-01',
  );
  assert.equal(credit.cardId, card.id);
  assert.equal(credit.accountId, null);
  assert.equal(credit.autoPay, true);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C22 referências arquivadas preservam histórico, mas não podem ser escolhidas nem reativadas', async (t) => {
  const { fixed, cards, card, session, accounts, account } = await fixedFixture(t);
  const categories = new CategoryRepository(session);
  const r = await fixed.create(
    { ...fixedInput, paymentMethod: 'credit', cardId: card.id },
    '2027-01-01',
  );
  const stopped = await fixed.setState(r.id, 'inactive', '2027-02-01', r.revisionId);
  await cards.setArchived(card.id, true);
  await assert.rejects(
    fixed.setState(r.id, 'active', '2027-02-02', stopped.revisionId),
    /cartão ativo/,
  );
  await assert.rejects(
    fixed.create({ ...fixedInput, paymentMethod: 'credit', cardId: card.id }, '2027-02-02'),
    /cartão ativo/,
  );
  await accounts.setArchived(account.id, true);
  await assert.rejects(
    fixed.create({ ...fixedInput, paymentMethod: 'pix', accountId: account.id }, '2027-02-02'),
    /conta ativa/,
  );
  await categories.setArchived(fixedInput.categoryId, true);
  await assert.rejects(fixed.create(fixedInput, '2027-02-02'), /categoria ativa/);
  const edited = await fixed.edit(
    r.id,
    { ...stopped, notes: 'Ajuste de observação' },
    '2027-02-02',
    stopped.revisionId,
  );
  assert.equal(edited.cardId, r.cardId);
  assert.equal(edited.categoryId, r.categoryId);
  assert.equal((await fixed.history(r.id)).length, 3);
});

test('C22 desativar, reativar, arquivar e excluir preservam competências anteriores', async (t) => {
  const { fixed, db } = await fixedFixture(t);
  const a = await fixed.create(fixedInput, '2027-01-01');
  const b = await fixed.setState(a.id, 'inactive', '2027-02-01', a.revisionId);
  assert.equal((await fixed.list())[0].state, 'inactive');
  const c = await fixed.setState(a.id, 'active', '2027-03-01', b.revisionId);
  const d = await fixed.setState(a.id, 'archived', '2027-04-01', c.revisionId);
  assert.equal((await fixed.list()).length, 0);
  assert.deepEqual(await fixed.list(true), [d]);
  const e = await fixed.setState(a.id, 'active', '2027-05-01', d.revisionId);
  const f = await fixed.setState(a.id, 'deleted', '2027-06-01', e.revisionId);
  assert.deepEqual(await fixed.list(true), []);
  assert.deepEqual(await fixed.get(a.id), f);
  assert.deepEqual(await fixed.history(a.id), [a, b, c, d, e, f]);
  assert.deepEqual(
    (await fixed.preview('2027-01-01', '2027-07-01')).map((x) => x.month),
    ['2027-01', '2027-03', '2027-05'],
  );
  await assert.rejects(fixed.setState(a.id, 'active', '2027-06-02', f.revisionId), /excluído/);
  await assert.rejects(fixed.edit(a.id, fixedInput, '2027-06-02', f.revisionId), /excluído/);
  assert.equal(await count(db, 'fixed_expenses'), 1);
  assert.equal(await count(db, 'fixed_expense_revisions'), 6);
});

test('C22 alterações concorrentes e data retroativa não sobrescrevem revisões', async (t) => {
  const { fixed, db } = await fixedFixture(t);
  const a = await fixed.create(fixedInput, '2027-01-01');
  assert.deepEqual(
    await fixed.edit(a.id, { ...fixedInput, name: ' Academia ' }, '2027-01-02', a.revisionId),
    a,
  );
  const outcomes = await Promise.allSettled([
    fixed.edit(a.id, { ...fixedInput, amountCents: 11000 }, '2027-02-01', a.revisionId),
    fixed.edit(a.id, { ...fixedInput, amountCents: 13000 }, '2027-02-01', a.revisionId),
  ]);
  assert.deepEqual(
    outcomes.map((x) => x.status),
    ['fulfilled', 'rejected'],
  );
  const current = await fixed.get(a.id);
  assert.equal(current.amountCents, 11000);
  await assert.rejects(
    fixed.edit(a.id, fixedInput, '2027-01-31', current.revisionId),
    /data do dispositivo/,
  );
  assert.equal(await count(db, 'fixed_expense_revisions'), 2);
});

test('C22 SQLite protege histórico e associações mesmo em escritas diretas', async (t) => {
  const { db, fixed } = await fixedFixture(t);
  const a = await fixed.create(fixedInput, '2027-01-01');
  const clone = `INSERT INTO fixed_expense_revisions
    (fixed_expense_id,effective_from,name,amount_cents,category_id,payment_method,account_id,card_id,billing_day,start_date,end_date,notes,auto_pay,state,recorded_at)
    SELECT fixed_expense_id,?,name,amount_cents,category_id,payment_method,account_id,card_id,?,start_date,end_date,notes,auto_pay,state,recorded_at
    FROM fixed_expense_revisions WHERE id=?`;
  await assert.rejects(
    db.runAsync('UPDATE fixed_expense_revisions SET amount_cents=999 WHERE id=?', a.revisionId),
    /imutável/,
  );
  await assert.rejects(
    db.runAsync('DELETE FROM fixed_expense_revisions WHERE id=?', a.revisionId),
    /imutável/,
  );
  await assert.rejects(db.runAsync('DELETE FROM fixed_expenses WHERE id=?', a.id), /FOREIGN KEY/);
  await assert.rejects(db.runAsync(clone, '2026-12-01', 10, a.revisionId), /inválido/);
  await assert.rejects(db.runAsync(clone, '2027-02-01', 32, a.revisionId), /CHECK constraint/);
  await fixed.setState(a.id, 'deleted', '2027-02-01', a.revisionId);
  await assert.rejects(db.runAsync(clone, '2027-03-01', 10, a.revisionId), /inválido/);
  assert.equal(await count(db, 'fixed_expense_revisions'), 2);
});

test('C22 previsão em ciclos personalizados sem gerar gastos, reservas ou consumir limite', async (t) => {
  const { db, fixed, card, session } = await fixedFixture(t);
  const limit = new CreditLimitRepository(session);
  const payments = new InvoicePaymentRepository(session);
  const today = '2027-01-21';
  await new IncomeRepository(session).saveOpening(
    { startDate: '2027-01-01', amountCents: 300000 },
    today,
  );
  await fixed.create({ ...fixedInput, autoPay: true }, today);
  await fixed.create(
    { ...fixedInput, name: 'Streaming', paymentMethod: 'credit', cardId: card.id, autoPay: true },
    today,
  );
  await fixed.create({ ...fixedInput, name: 'Não iniciado', startDate: '2027-02-06' }, today);
  await fixed.create({ ...fixedInput, name: 'Desativado' }, today, 'inactive');
  const original = await limit.list();
  const first = await fixed.preview('2027-01-20', '2027-02-20');
  assert.equal(first.length, 2);
  assert.ok(first.every((charge) => charge.dueDate === '2027-02-05'));
  assert.deepEqual(await fixed.preview('2027-01-20', '2027-02-20'), first);
  assert.deepEqual(await limit.list(), original);
  assert.equal(await payments.cashAfterPayments(today), 300000);
  assert.equal(await count(db, 'expenses'), 0);
  assert.equal(await count(db, 'credit_invoices'), 0);
  assert.equal(await count(db, 'invoice_payments'), 0);
  assert.equal(await count(db, 'fixed_expense_revisions'), 4);
});

const monthly = { ...fixedInput, startDate: '2027-01-20' };
async function occurrenceFixture(t) {
  const f = await fixedFixture(t);
  const occurrences = new FixedOccurrenceRepository(f.session);
  const payments = new InvoicePaymentRepository(f.session);
  const settings = new FinancialSettingsRepository(f.session);
  const income = new IncomeRepository(f.session);
  const limits = new CreditLimitRepository(f.session);
  const options = (reserveFixedExpenses, autoPayFixedExpenses, autoPayInvoices = false) =>
    settings.saveAutomations(
      { reserveFixedExpenses, autoPayFixedExpenses, autoPayInvoices },
      '2027-01-01',
    );
  const cycle = (today) => occurrences.listForCycle(today, today);
  return { ...f, occurrences, payments, settings, income, limits, options, cycle };
}
test('C23 migra a versão 14, preserva cadastros, histórico, gastos e não cria pagamentos', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db, MIGRATIONS.slice(0, 14));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const fixed = new FixedExpenseRepository(session);
  const expenses = new ExpenseRepository(session);
  const original = await fixed.create(monthly, '2027-01-20');
  const spent = await expenses.create(sampleExpense, '2027-02-19');
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 0);
  assert.deepEqual(await fixed.get(original.id), original);
  assert.deepEqual(await expenses.get(spent.id), spent);
  const occurrences = new FixedOccurrenceRepository(session);
  const first = await occurrences.reconcile('2027-02-06');
  assert.equal(first.created, 1);
  const item = (await occurrences.listForCycle('2027-02-06', '2027-02-06')).items[0];
  const paid = await occurrences.pay(item, '2027-02-06', '2027-02-06');
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  const another = new FixedOccurrenceRepository(new DatabaseSession(reopened));
  assert.deepEqual(await another.get(item.id), paid);
  assert.deepEqual(await another.reconcile('2027-02-06'), { created: 0, posted: 0, warnings: [] });
  assert.deepEqual(await reopened.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C23 reserva no dia 20, paga no dia 5 e mantém disponibilidade sem duplicidade', async (t) => {
  const { db, occurrences, fixed, repo, income, payments, cycle } = await occurrenceFixture(t);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 300000 }, '2027-01-20');
  await fixed.create(monthly, '2027-01-20');
  const before = await occurrences.budget('2027-01-20');
  assert.equal(before.cashCents, 300000);
  assert.equal(before.reservedCents, 10000);
  assert.equal(before.committedCents, 10000);
  assert.equal(before.availableCashCents, 290000);
  const planned = await cycle('2027-01-20');
  assert.equal(planned.items.length, 1);
  const [item] = planned.items;
  assert.equal(item.month, '2027-02');
  assert.equal(item.dueDate, '2027-02-05');
  assert.equal(item.cycleStart, '2027-01-20');
  assert.equal(await count(db, 'expenses'), 0);
  await assert.rejects(occurrences.pay(item, '2027-02-05', '2027-02-04'), /futura/);
  const results = await Promise.allSettled([
    occurrences.pay(item, '2027-02-05', '2027-02-05'),
    occurrences.pay(item, '2027-02-05', '2027-02-05'),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['fulfilled', 'rejected'],
  );
  const paid = await occurrences.get(item.id);
  assert.equal(paid.action, 'manual');
  assert.equal(paid.state, 'paid');
  assert.equal((await repo.get(paid.expenseId)).origin, 'fixed');
  await assert.rejects(repo.cancel(paid.expenseId), /edição manual/);
  const after = await occurrences.budget('2027-02-05');
  assert.equal(after.reservedCents, 0);
  assert.equal(after.outflowsCents, 10000);
  assert.equal(after.cashCents, 290000);
  assert.equal(after.availableCashCents, before.availableCashCents);
  assert.equal(after.committedCents, before.committedCents);
  assert.equal(await payments.cashAfterPayments('2027-02-05'), after.cashCents);
  assert.equal((await cycle('2027-02-05')).paidCents, 10000);
  assert.equal(await count(db, 'expenses'), 1);
});

for (const reserve of [false, true])
  for (const auto of [false, true]) {
    test(`C23 independência entre reserva ${reserve} e automação ${auto}`, async (t) => {
      const { occurrences, fixed, options, cycle } = await occurrenceFixture(t);
      await options(reserve, !auto);
      await fixed.create({ ...monthly, autoPay: auto }, '2027-01-20');
      await fixed.create({ ...monthly, name: 'Manual' }, '2027-01-20');
      const before = await occurrences.reconcile('2027-02-04');
      assert.equal(before.posted, 0);
      assert.equal((await cycle('2027-02-04')).reservedCents, reserve ? 20000 : 0);
      const result = await occurrences.reconcile('2027-02-05');
      assert.equal(result.posted, auto ? 1 : 0);
      const summary = await cycle('2027-02-06');
      assert.equal(summary.paidCents, auto ? 10000 : 0);
      assert.equal(summary.overdueCents, auto ? 10000 : 20000);
      assert.equal(summary.reservedCents, reserve ? summary.pendingCents : 0);
      assert.equal((await occurrences.budget('2027-02-06')).availableCashCents, null);
    });
  }

test('C23 mudar reserva no ciclo aberto não reescreve ciclos encerrados', async (t) => {
  const { fixed, options, occurrences, cycle } = await occurrenceFixture(t);
  await fixed.create(monthly, '2027-01-20');
  assert.equal((await cycle('2027-02-01')).reservedCents, 10000);
  await options(false, false);
  assert.equal((await cycle('2027-02-01')).reservedCents, 0);
  await options(true, false);
  assert.equal((await cycle('2027-02-20')).reservedCents, 10000);
  assert.equal((await occurrences.listForCycle('2027-02-01', '2027-02-20')).reservedCents, 0);
});

test('C23 meses sem acesso, fevereiro bissexto e repetição concorrente sem duplicatas', async (t) => {
  const { fixed, db, occurrences, options, repo } = await occurrenceFixture(t);
  await options(true, true);
  await fixed.create(
    { ...monthly, billingDay: 31, startDate: '2027-12-01', autoPay: true },
    '2027-12-01',
  );
  const results = await Promise.all(
    Array.from({ length: 10 }, () => occurrences.reconcile('2028-03-31')),
  );
  assert.equal(
    results.reduce((a, r) => a + r.created, 0),
    4,
  );
  assert.equal(
    results.reduce((a, r) => a + r.posted, 0),
    4,
  );
  assert.deepEqual(
    (await repo.list()).map((row) => row.date),
    ['2028-03-31', '2028-02-29', '2028-01-31', '2027-12-31'],
  );
  assert.equal(await count(db, 'fixed_expense_occurrences'), 4);
  assert.equal(await count(db, 'expenses'), 4);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C23 troca de ciclo limita a transição e atribui o dia de fronteira ao novo ciclo', async (t) => {
  const { fixed, cycle, cycles } = await occurrenceFixture(t);
  await fixed.create({ ...monthly, billingDay: 20 }, '2027-01-20');
  await fixed.create({ ...monthly, billingDay: 10, name: 'Outra' }, '2027-01-20');
  await cycles.scheduleChange(10, '2027-02-01');
  const first = await cycle('2027-02-19');
  assert.deepEqual(
    first.items.map((x) => x.dueDate),
    ['2027-01-20', '2027-02-10'],
  );
  const short = await cycle('2027-02-20');
  assert.equal(short.cycle.endExclusive, '2027-03-10');
  assert.deepEqual(
    short.items.map((x) => x.dueDate),
    ['2027-02-20'],
  );
  assert.deepEqual(
    (await cycle('2027-03-10')).items.map((x) => x.dueDate),
    ['2027-03-10', '2027-03-20'],
  );
});

test('C23 correção, reversão, pagamento manual e exclusão intencional bloqueiam repetição', async (t) => {
  const { fixed, cycle, occurrences, options, repo, db } = await occurrenceFixture(t);
  await options(true, true);
  await fixed.create({ ...monthly, autoPay: true }, '2027-01-20');
  const today = '2027-02-07';
  await occurrences.reconcile(today);
  const [paid] = (await cycle(today)).items;
  assert.equal(paid.action, 'automatic');
  assert.equal(paid.paidOn, '2027-02-05');
  await assert.rejects(occurrences.correct(paid, '2027-02-08', 12000, today), /futura/);
  assert.deepEqual(await occurrences.get(paid.id), paid);
  const corrected = await occurrences.correct(paid, today, 12000, today);
  assert.equal(corrected.action, 'correction');
  assert.equal(corrected.amountCents, 12000);
  assert.equal((await repo.get(paid.expenseId)).cancelled, true);
  assert.equal((await repo.listForCycle(today)).totalCents, 12000);
  await assert.rejects(occurrences.undo(paid), /alterada/);
  const undone = await occurrences.undo(corrected);
  assert.equal(undone.reservedCents, 12000);
  assert.equal((await occurrences.reconcile(today)).posted, 0);
  assert.equal((await repo.list()).length, 0);
  const manual = await occurrences.pay(undone, today, today);
  assert.equal(manual.action, 'manual');
  const again = await occurrences.undo(manual);
  await occurrences.cancel(again);
  await occurrences.reconcile(today);
  assert.equal((await cycle(today)).plannedCents, 0);
  assert.equal((await repo.list()).length, 0);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 1);
});

test('C23 revisões futuras, pausa, retomada e ajuste individual preservam o que foi pago', async (t) => {
  const { fixed, cycle, occurrences, db } = await occurrenceFixture(t);
  const initial = await fixed.create(monthly, '2027-01-20');
  const [item] = (await cycle('2027-01-20')).items;
  const edited = await fixed.edit(
    initial.id,
    { ...monthly, billingDay: 9, amountCents: 14000 },
    '2027-01-22',
    initial.revisionId,
  );
  await assert.rejects(occurrences.pay(item, '2027-01-22', '2027-01-22'), /alterada/);
  const [changed] = (await cycle('2027-01-22')).items;
  assert.equal(changed.id, item.id);
  assert.equal(changed.amountCents, 14000);
  assert.equal(changed.dueDate, '2027-02-09');
  const pause = await fixed.setState(initial.id, 'inactive', '2027-01-23', edited.revisionId);
  assert.equal((await cycle('2027-01-23')).items.length, 0);
  const active = await fixed.setState(initial.id, 'active', '2027-01-25', pause.revisionId);
  const [resumed] = (await cycle('2027-01-25')).items;
  assert.equal(resumed.id, item.id);
  await assert.rejects(occurrences.adjust(resumed, 16000, '2027-03-01', '2027-01-25'), /mês/);
  const adjustment = await occurrences.adjust(resumed, 16000, '2027-02-08', '2027-01-25');
  const paid = await occurrences.pay(adjustment, '2027-02-05', '2027-02-05');
  await fixed.edit(initial.id, { ...monthly, amountCents: 18000 }, '2027-02-06', active.revisionId);
  assert.deepEqual((await cycle('2027-02-06')).items[0], paid);
  assert.equal((await cycle('2027-02-20')).items[0].amountCents, 18000);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 2);
});

test('C23 crédito usa fatura e limite sem consumir caixa duas vezes', async (t) => {
  const { fixed, card, cycle, payments, account, income, occurrences, repo, limits } =
    await occurrenceFixture(t);
  const today = '2027-02-05';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 300000 }, today);
  await fixed.create({ ...monthly, paymentMethod: 'credit', cardId: card.id }, '2027-01-20');
  const plan = await cycle('2027-01-20');
  assert.equal(plan.reservedCents, 0);
  assert.equal(plan.pendingCreditCents, 10000);
  const paid = await occurrences.pay(plan.items[0], today, today);
  assert.ok(paid.invoiceId);
  assert.equal((await limits.list())[0].availableCents, 90000);
  assert.equal((await repo.listForCycle(today)).totalCents, 0);
  assert.equal((await occurrences.budget(today)).committedCents, 0);
  assert.equal(await payments.cashAfterPayments(today), 300000);
  await assert.rejects(occurrences.correct(paid, today, 100001, today), /Limite insuficiente/);
  assert.deepEqual(await occurrences.get(paid.id), paid);
  await payments.pay(
    {
      invoiceId: paid.invoiceId,
      expectedCents: 10000,
      accountId: account.id,
      effectiveOn: today,
      previousId: null,
    },
    today,
  );
  assert.equal((await occurrences.budget(today)).availableCashCents, 290000);
  assert.equal((await occurrences.budget(today)).committedCents, 10000);
  assert.equal((await limits.list())[0].availableCents, 100000);
  await assert.rejects(occurrences.undo(paid), /faturas pagas/);
});

test('C23 limite insuficiente mantém pendência com aviso e permite nova tentativa', async (t) => {
  const { fixed, card, cards, cycle, payments, db, limits, options } = await occurrenceFixture(t);
  await options(true, true);
  const today = '2027-02-05';
  await fixed.create(
    { ...monthly, autoPay: true, paymentMethod: 'credit', cardId: card.id, amountCents: 100001 },
    '2027-01-20',
  );
  await fixed.create({ ...monthly, name: 'Outra', autoPay: true }, '2027-01-20');
  const result = await payments.reconcileScheduled(today);
  assert.equal(result.posted, 1);
  assert.equal(result.warnings[0].message, 'Limite insuficiente.');
  assert.equal(await count(db, 'credit_invoices'), 0);
  assert.equal((await limits.list())[0].usedCents, 0);
  const pending = (await cycle(today)).items.find((row) => row.state === 'pending');
  assert.equal(pending.warning, 'Limite insuficiente.');
  await cards.edit(card.id, { ...card, limitCents: 120000 });
  assert.equal((await payments.reconcileScheduled(today)).posted, 1);
  assert.equal((await payments.reconcileScheduled(today)).posted, 0);
  assert.equal((await cycle(today)).pendingCents, 0);
  assert.equal((await limits.list())[0].usedCents, 100001);
  assert.equal(await count(db, 'expenses'), 2);
});

test('C23 reconcilia faturas anteriores antes de reutilizar limite em meses seguintes', async (t) => {
  const { fixed, card, cards, options, payments, db, limits } = await occurrenceFixture(t);
  await options(true, true, true);
  await cards.edit(card.id, { ...card, autoPay: true });
  await fixed.create(
    { ...monthly, paymentMethod: 'credit', cardId: card.id, autoPay: true, amountCents: 85000 },
    '2027-01-20',
  );
  const result = await payments.reconcileScheduled('2027-04-10');
  assert.deepEqual(result, { created: 3, posted: 3, warnings: [], invoicesPaid: 2 });
  assert.equal((await limits.list())[0].usedCents, 85000);
  assert.equal(await count(db, 'active_invoice_payments'), 2);
  assert.equal(await count(db, 'expenses'), 3);
  assert.deepEqual(await payments.reconcileScheduled('2027-04-10'), {
    created: 0,
    posted: 0,
    warnings: [],
    invoicesPaid: 0,
  });
});

test('C23 falha de gravação reverte a compra, a fatura e a baixa em conjunto', async (t) => {
  const { db, fixed, card, cycle, occurrences, options } = await occurrenceFixture(t);
  await options(true, true);
  await fixed.create(
    { ...monthly, paymentMethod: 'credit', cardId: card.id, autoPay: true },
    '2027-01-20',
  );
  const [item] = (await cycle('2027-01-20')).items;
  await db.execAsync(`CREATE TRIGGER simulate_failure BEFORE UPDATE ON fixed_expense_occurrences
    WHEN NEW.state='paid' BEGIN SELECT RAISE(ABORT,'falha simulada'); END`);
  await assert.rejects(occurrences.reconcile('2027-02-05'), /falha simulada/);
  assert.equal(await count(db, 'expenses'), 0);
  assert.equal(await count(db, 'credit_invoices'), 0);
  assert.deepEqual(await occurrences.get(item.id), item);
  await db.execAsync('DROP TRIGGER simulate_failure');
  assert.equal((await occurrences.reconcile('2027-02-05')).posted, 1);
});

test('C23 conta arquivada impede baixa automática e não impede os demais registros', async (t) => {
  const { fixed, account, accounts, options, occurrences, cycle } = await occurrenceFixture(t);
  await options(true, true);
  await fixed.create(
    { ...monthly, paymentMethod: 'pix', accountId: account.id, autoPay: true },
    '2027-01-20',
  );
  await accounts.setArchived(account.id, true);
  const result = await occurrences.reconcile('2027-02-05');
  assert.match(result.warnings[0].message, /conta ativa/);
  assert.equal((await cycle('2027-02-05')).reservedCents, 10000);
  await accounts.setArchived(account.id, false);
  assert.equal((await occurrences.reconcile('2027-02-06')).posted, 1);
  assert.equal((await cycle('2027-02-06')).items[0].paidOn, '2027-02-05');
});

test('C23 ativar a automação não inventa pagamentos para vencimentos anteriores', async (t) => {
  const { db, settings, fixed, occurrences, cycle } = await occurrenceFixture(t);
  const old = await fixed.create({ ...monthly, autoPay: true }, '2027-01-20');
  // Snapshot from C38, before per-recurring-expense start dates.
  await db.runAsync('DELETE FROM settings WHERE key=?', 'fixed_auto_since:' + old.id);
  assert.equal((await fixed.get(old.id)).autoPay, false);
  const prefs = { reserveFixedExpenses: true, autoPayFixedExpenses: true, autoPayInvoices: false };
  await settings.saveAutomations(prefs, '2027-02-06');
  await settings.saveAutomations({ ...prefs, reserveFixedExpenses: false }, '2027-03-09');
  assert.equal((await occurrences.reconcile('2027-03-09')).posted, 1);
  assert.equal(
    (await occurrences.listForCycle('2027-02-05', '2027-03-09')).items[0].state,
    'pending',
  );
  assert.equal((await cycle('2027-03-09')).items[0].paidOn, '2027-03-05');
});

test('C23 pausar antes de um vencimento ajustado impede a cobrança automática', async (t) => {
  const { fixed, options, occurrences, cycle, db } = await occurrenceFixture(t);
  await options(true, true);
  const f = await fixed.create({ ...monthly, autoPay: true }, '2027-01-20');
  const [pending] = (await cycle('2027-01-20')).items;
  await occurrences.adjust(pending, 15000, '2027-02-10', '2027-01-20');
  await fixed.setState(f.id, 'inactive', '2027-02-01', f.revisionId);
  assert.equal((await occurrences.reconcile('2027-02-12')).posted, 0);
  assert.equal((await cycle('2027-02-12')).reservedCents, 0);
  assert.equal(await count(db, 'expenses'), 0);
});

test('C23/C25 caso integrado de caixa, aporte real, reserva e pagamento de fatura', async (t) => {
  const { income, account, card, session, fixed, repo, occurrences, cycle, limits, payments } =
    await occurrenceFixture(t);
  const today = '2027-02-05';
  const date = '2027-01-20';
  await income.saveOpening({ startDate: date, amountCents: 50000 }, today);
  for (const [kind, amountCents] of [
    ['salary', 300000],
    ['extra', 20000],
  ]) {
    await income.create(
      { kind, amountCents, date, accountId: account.id, description: kind },
      today,
    );
  }
  await repo.create(
    { ...sampleExpense, date, paymentMethod: 'pix', accountId: account.id, amountCents: 30000 },
    today,
  );
  const investments = new InvestmentRepository(session);
  await investments.contribute(
    {
      ...sampleExpense,
      date,
      name: 'Aporte',
      kind: 'investment',
      paymentMethod: 'pix',
      accountId: account.id,
      amountCents: 100000,
    },
    today,
  );
  await fixed.create(monthly, date);
  const purchase = await repo.create(
    {
      ...sampleExpense,
      date: '2027-02-01',
      paymentMethod: 'credit',
      cardId: card.id,
      amountCents: 20000,
    },
    today,
  );
  const consolidated = new FinancialSummaryRepository(session);
  const budget = async () => {
    const { cashCents, reservedCents, committedCents, availableCashCents, outflowsCents } =
      await occurrences.budget(today);
    const credit = (await limits.list())[0].availableCents;
    const snapshot = await consolidated.snapshot(today);
    assert.deepEqual(snapshot.budget, {
      cashCents,
      reservedCents,
      committedCents,
      availableCashCents,
      outflowsCents,
      purchasingCapacityCents: availableCashCents + credit,
    });
    assert.equal(snapshot.credit.availableCents, credit);
    assert.equal(snapshot.netWorthCents, (await investments.overview(today)).netWorthCents);
    assert.equal(snapshot.flows.incomeCents, 320000);
    assert.equal(snapshot.flows.contributionCents, 100000);
    assert.equal(snapshot.flows.creditConsumptionCents, 20000);
    return [
      cashCents,
      reservedCents,
      committedCents,
      availableCashCents,
      outflowsCents,
      credit,
      availableCashCents + credit,
    ];
  };
  assert.deepEqual(await budget(), [240000, 10000, 140000, 230000, 130000, 80000, 310000]);
  await occurrences.pay((await cycle(today)).items[0], today, today);
  assert.deepEqual(await budget(), [230000, 0, 140000, 230000, 140000, 80000, 310000]);
  await payments.pay(
    {
      invoiceId: purchase.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 20000,
      previousId: null,
    },
    today,
  );
  assert.deepEqual(await budget(), [210000, 0, 160000, 210000, 160000, 100000, 310000]);
  const investmentOverview = await investments.overview(today);
  assert.equal(investmentOverview.netCapitalCents, 100000);
  assert.equal(investmentOverview.netWorthCents, 310000);
});

test('C24 previsão futura é somente leitura e exclui competência já cancelada', async (t) => {
  const { fixed, occurrences, db, options } = await occurrenceFixture(t);
  const today = '2027-02-03';
  await options(true, true);
  const rec = await fixed.create({ ...monthly, autoPay: false }, '2027-01-20');
  const current = await occurrences.listForCycle(today, today);
  const charge = current.items.find((item) => item.fixedExpenseId === rec.id);
  assert.ok(charge);
  await occurrences.cancel(charge);
  await fixed.edit(rec.id, { ...monthly, billingDay: 25 }, today, rec.revisionId);
  const countBefore = await count(db, 'fixed_expense_occurrences');
  const preview = await occurrences.previewForCycle('2027-02-20', today);
  assert.ok(preview.charges.every((item) => item.month !== '2027-02'));
  assert.equal(preview.plannedCents, 0);
  assert.equal(await count(db, 'fixed_expense_occurrences'), countBefore);
  assert.equal(await count(db, 'expenses'), 0);
  assert.equal(await count(db, 'credit_invoices'), 0);
  const next = await occurrences.previewForCycle('2027-03-20', today);
  assert.equal(next.charges[0].dueDate, '2027-03-25');
  assert.equal(next.plannedCents, monthly.amountCents);
  assert.equal(await count(db, 'fixed_expense_occurrences'), countBefore);
  await assert.rejects(occurrences.previewForCycle(today, today), /futuro/);
});

test('C24 edição de cadastro e situação grava uma única revisão e protege versão', async (t) => {
  const { fixed, db } = await fixedFixture(t);
  const rec = await fixed.create(monthly, '2027-01-20');
  const edited = await fixed.edit(
    rec.id,
    { ...monthly, amountCents: 15000 },
    '2027-01-21',
    rec.revisionId,
    'inactive',
  );
  assert.equal(edited.amountCents, 15000);
  assert.equal(edited.state, 'inactive');
  assert.equal(await count(db, 'fixed_expense_revisions'), 2);
  await assert.rejects(
    fixed.edit(rec.id, monthly, '2027-01-22', rec.revisionId, 'active'),
    /alterado/,
  );
  const active = await fixed.edit(edited.id, edited, '2027-01-22', edited.revisionId, 'active');
  assert.equal(active.state, 'active');
  assert.equal((await fixed.history(rec.id)).length, 3);
});

test('C24 previsão acompanha revisão de cobrança projetada, mas respeita ajuste individual', async (t) => {
  const { fixed, occurrences, db } = await occurrenceFixture(t);
  const today = '2027-02-03';
  const first = await fixed.create(monthly, '2027-01-20');
  const second = await fixed.create({ ...monthly, name: 'Individual' }, '2027-01-20');
  const current = await occurrences.listForCycle(today, today);
  const adjusted = current.items.find((item) => item.fixedExpenseId === second.id);
  assert.ok(adjusted);
  await occurrences.adjust(adjusted, 12500, '2027-02-10', today);
  await fixed.edit(first.id, { ...monthly, billingDay: 25 }, today, first.revisionId);
  await fixed.edit(
    second.id,
    { ...monthly, name: 'Individual', billingDay: 25 },
    today,
    second.revisionId,
  );
  const before = await count(db, 'fixed_expense_occurrences');
  const preview = await occurrences.previewForCycle('2027-02-20', today);
  assert.deepEqual(
    preview.charges.map((item) => item.fixedExpenseId),
    [first.id],
  );
  assert.equal(preview.charges[0].dueDate, '2027-02-25');
  assert.equal(await count(db, 'fixed_expense_occurrences'), before);
  assert.equal(await count(db, 'expenses'), 0);
});

const contributionInput = {
  ...sampleExpense,
  name: 'Aporte teste',
  kind: 'investment',
  date: '2027-02-01',
  amountCents: 100000,
};
const redemptionInput = (contribution, amountCents = 25000, date = '2027-02-05') => ({
  contributionId: contribution.id,
  amountCents,
  date,
  accountId: null,
  notes: 'Devolução parcial',
});
test('C25 migra versão 15 preservando gastos, aporte legado e ocorrências existentes', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db, MIGRATIONS.slice(0, 15));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const repo = new ExpenseRepository(session);
  const expense = await repo.create(sampleExpense, sampleExpense.date);
  const fixed = new FixedExpenseRepository(session);
  const item = await fixed.create(
    { ...monthly, paymentMethod: 'cash', accountId: null },
    '2027-01-20',
  );
  const occurrences = new FixedOccurrenceRepository(session);
  const before = await occurrences.listForCycle('2027-02-05', '2027-02-05');
  const legacyId = '00000000-0000-4000-8000-000000000099';
  await db.runAsync(
    `INSERT INTO expenses(id,date,name,category_id,payment_method,amount_cents,description,kind,origin,created_at,updated_at)
    VALUES (?,?,?,?,'cash',10000,'','investment','import',?,?)`,
    legacyId,
    '2027-02-01',
    'Legado',
    sampleExpense.categoryId,
    '2027-02-01',
    '2027-02-01',
  );
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.deepEqual(await repo.get(expense.id), expense);
  assert.deepEqual(await fixed.get(item.id), item);
  assert.deepEqual(await occurrences.listForCycle('2027-02-05', '2027-02-05'), before);
  assert.equal(await count(db, 'investment_redemptions'), 0);
  const investments = new InvestmentRepository(session);
  assert.equal((await investments.overview('2027-02-20')).netCapitalCents, 10000);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C25 aporte a vista reduz caixa uma vez; resgate devolve capital sem criar renda', async (t) => {
  const { session, account, repo, occurrences, income, db, payments } = await occurrenceFixture(t);
  const investments = new InvestmentRepository(session);
  const today = '2027-02-10';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 300000 }, today);
  const ordinary = await repo.create(
    { ...sampleExpense, date: '2027-02-03', amountCents: 30000 },
    today,
  );
  const aporte = await investments.contribute(
    { ...contributionInput, paymentMethod: 'pix', accountId: account.id },
    today,
  );
  const spending = await repo.listForCycle(today);
  assert.equal(spending.totalCents, 130000);
  assert.deepEqual(summarizeExpenseAmounts(spending.expenses), {
    consumptionCents: 30000,
    contributionCents: 100000,
  });
  const before = await investments.overview(today);
  assert.deepEqual(
    [before.cashCents, before.netCapitalCents, before.netWorthCents],
    [170000, 100000, 270000],
  );
  const resgate = await investments.redeem(
    { ...redemptionInput(aporte), accountId: account.id },
    today,
  );
  const after = await investments.overview(today);
  assert.deepEqual(
    [
      after.cashCents,
      after.contributedCents,
      after.redeemedCents,
      after.netCapitalCents,
      after.netWorthCents,
    ],
    [195000, 100000, 25000, 75000, 270000],
  );
  assert.equal(await payments.cashAfterPayments(today), 195000);
  assert.equal((await occurrences.budget(today)).outflowsCents, 130000);
  assert.equal(await count(db, 'expenses'), 2);
  assert.equal(await count(db, 'income'), 0);
  assert.equal(await count(db, 'investment_redemptions'), 1);
  assert.equal((await repo.get(ordinary.id)).kind, 'expense');
  await investments.cancelRedemption(resgate.id, resgate.version);
  assert.equal((await investments.overview(today)).cashCents, 170000);
  assert.equal((await investments.overview(today)).netCapitalCents, 100000);
  await investments.cancelContribution(aporte.id, aporte.updatedAt);
  assert.equal((await investments.overview(today)).netCapitalCents, 0);
  assert.equal(await payments.cashAfterPayments(today), 270000);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C25 limita resgates parciais concorrentes e impede alterações incompatíveis', async (t) => {
  const { session, db, repo } = await expenseFixture(t);
  const investments = new InvestmentRepository(session);
  const today = '2027-02-10';
  const aporte = await investments.contribute(contributionInput, today);
  await assert.rejects(investments.redeem(redemptionInput(aporte, 100001), today), /excede/);
  await assert.rejects(
    investments.redeem(redemptionInput(aporte, 1, '2027-01-31'), today),
    /anterior/,
  );
  await assert.rejects(
    investments.redeem(redemptionInput(aporte, 1, '2027-02-11'), today),
    /futura/,
  );
  const results = await Promise.allSettled([
    investments.redeem(redemptionInput(aporte, 60000), today),
    investments.redeem(redemptionInput(aporte, 50000), today),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  const first = results[0].value;
  const second = await investments.redeem(redemptionInput(aporte, 40000), today);
  assert.equal((await investments.overview(today)).netCapitalCents, 0);
  await assert.rejects(
    investments.editRedemption(first.id, first.version, redemptionInput(aporte, 60001), today),
    /excede/,
  );
  await assert.rejects(
    investments.editContribution(
      aporte.id,
      { ...contributionInput, amountCents: 99999 },
      today,
      aporte.updatedAt,
    ),
    /inferior/,
  );
  await assert.rejects(
    investments.editContribution(
      aporte.id,
      { ...contributionInput, date: '2027-02-06' },
      today,
      aporte.updatedAt,
    ),
    /posterior/,
  );
  await assert.rejects(
    investments.cancelContribution(aporte.id, aporte.updatedAt),
    /resgates ativos/,
  );
  await assert.rejects(repo.cancel(aporte.id), /indisponível/);
  await assert.rejects(
    repo.edit(aporte.id, { ...sampleExpense, date: contributionInput.date }, today),
    /indisponível/,
  );
  await assert.rejects(
    db.runAsync(
      'UPDATE investment_redemptions SET amount_cents=60001,version=version+1 WHERE id=?',
      first.id,
    ),
    /excede/,
  );
  await assert.rejects(
    db.runAsync('UPDATE expenses SET amount_cents=99999 WHERE id=?', aporte.id),
    /inferior/,
  );
  await assert.rejects(
    db.runAsync('UPDATE expenses SET cancelled=1 WHERE id=?', aporte.id),
    /resgates ativos/,
  );
  await assert.rejects(
    db.runAsync("UPDATE expenses SET kind='expense' WHERE id=?", aporte.id),
    /Tipo/,
  );
  await assert.rejects(
    db.runAsync('DELETE FROM investment_redemptions WHERE id=?', second.id),
    /protegido/,
  );
  const edited = await investments.editRedemption(
    first.id,
    first.version,
    redemptionInput(aporte, 50000),
    today,
  );
  assert.equal(edited.version, first.version + 1);
  await assert.rejects(investments.cancelRedemption(first.id, first.version), /alterado/);
  const newDeposit = await investments.editContribution(
    aporte.id,
    { ...contributionInput, amountCents: 110000 },
    today,
    aporte.updatedAt,
  );
  await assert.rejects(investments.cancelContribution(aporte.id, aporte.updatedAt), /alterado/);
  assert.equal(newDeposit.id, aporte.id);
  assert.equal((await investments.overview(today)).netCapitalCents, 20000);
});

test('C25 aporte no crédito usa limite, fatura, quitação única e dívida no patrimônio', async (t) => {
  const { session, account, card, invoices, repo, db } = await creditFixture(t);
  const today = '2027-02-10';
  const investments = new InvestmentRepository(session);
  const payments = new InvoicePaymentRepository(session);
  const income = new IncomeRepository(session);
  const limits = new CreditLimitRepository(session);
  await income.saveOpening({ startDate: '2027-01-01', amountCents: 300000 }, today);
  const input = {
    ...contributionInput,
    amountCents: 60000,
    paymentMethod: 'credit',
    cardId: card.id,
  };
  await assert.rejects(repo.create(input, today), /inválida|integração/);
  const aporte = await investments.contribute(input, today);
  assert.equal((await limits.list())[0].availableCents, 40000);
  assert.equal((await repo.listForCycle(today)).totalCents, 0);
  assert.equal((await invoices.details(aporte.invoiceId)).purchases[0].kind, 'investment');
  assert.equal((await invoices.details(aporte.invoiceId)).totalCents, 60000);
  await assert.rejects(investments.contribute({ ...input, amountCents: 40001 }, today), /limite/i);
  assert.equal(await count(db, 'expenses'), 1);
  const before = await investments.overview(today);
  assert.deepEqual(
    [before.cashCents, before.debtCents, before.netCapitalCents, before.netWorthCents],
    [300000, 60000, 60000, 300000],
  );
  await investments.redeem(redemptionInput(aporte, 10000), today);
  const redeemed = await investments.overview(today);
  assert.deepEqual(
    [redeemed.cashCents, redeemed.debtCents, redeemed.netCapitalCents, redeemed.netWorthCents],
    [310000, 60000, 50000, 300000],
  );
  await payments.pay(
    {
      invoiceId: aporte.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 60000,
      previousId: null,
    },
    today,
  );
  const after = await investments.overview(today);
  assert.deepEqual(
    [after.cashCents, after.debtCents, after.netCapitalCents, after.netWorthCents],
    [250000, 0, 50000, 300000],
  );
  assert.equal((await limits.list())[0].availableCents, 100000);
  await assert.rejects(
    investments.editContribution(
      aporte.id,
      { ...input, amountCents: 61000 },
      today,
      aporte.updatedAt,
    ),
    /pagas/,
  );
  assert.equal(await count(db, 'expenses'), 1);
  assert.equal(await count(db, 'income'), 0);
});

test('C25 reabrir SQLite mantém aporte, resgate e capital; sem saldo inicial patrimônio desconhecido', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const repo = new InvestmentRepository(session);
  const aporte = await repo.contribute(contributionInput, '2027-02-10');
  const resgate = await repo.redeem(redemptionInput(aporte), '2027-02-10');
  const before = await repo.overview('2027-02-10');
  assert.equal(before.netWorthCents, null);
  assert.equal(before.netCapitalCents, 75000);
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  const other = new InvestmentRepository(new DatabaseSession(reopened));
  assert.deepEqual(await other.overview('2027-02-10'), before);
  assert.deepEqual(await other.getRedemption(resgate.id), resgate);
  assert.equal((await other.overview('2027-02-04')).netCapitalCents, 100000);
});

test('C25 erro ao gravar aporte no crédito reverte fatura e limite', async (t) => {
  const { session, card, db } = await creditFixture(t);
  const investments = new InvestmentRepository(session);
  await db.execAsync(
    "CREATE TRIGGER fail_contribution BEFORE INSERT ON expenses WHEN NEW.kind='investment' BEGIN SELECT RAISE(ABORT,'falha teste'); END",
  );
  await assert.rejects(
    investments.contribute(
      { ...contributionInput, amountCents: 10000, paymentMethod: 'credit', cardId: card.id },
      '2027-02-10',
    ),
    /falha teste/,
  );
  assert.equal(await count(db, 'credit_invoices'), 0);
  assert.equal(await count(db, 'expenses'), 0);
  assert.equal((await new CreditLimitRepository(session).list())[0].availableCents, 100000);
});

test('C26 consulta histórico por ciclo sem alterar capital atual e exclui cancelamentos', async (t) => {
  const { session, cycles, db } = await expenseFixture(t);
  const investments = new InvestmentRepository(session);
  const today = '2027-02-21';
  const aporte = await investments.contribute({ ...contributionInput, date: '2027-02-19' }, today);
  await investments.redeem(redemptionInput(aporte, 25000, '2027-02-20'), today);
  const cancelled = await investments.redeem(redemptionInput(aporte, 10000, today), today);
  await investments.cancelRedemption(cancelled.id, cancelled.version);
  const cleared = await investments.contribute(
    { ...contributionInput, date: today, amountCents: 5000 },
    today,
  );
  await investments.redeem(redemptionInput(cleared, 5000, today), today);
  const snapshot = await investments.overview(today);
  const movements = investmentMovements(snapshot.contributions, snapshot.redemptions);
  const previous = summarizeInvestmentPeriod(movements, await cycles.resolve('2027-02-19'));
  const current = summarizeInvestmentPeriod(movements, await cycles.resolve(today));
  assert.equal(previous.netMovementCents, 100000);
  assert.equal(current.contributedCents, 5000);
  assert.equal(current.redeemedCents, 30000);
  assert.equal(current.netMovementCents, -25000);
  assert.equal(
    summarizeInvestmentPeriod(movements, null).netMovementCents,
    snapshot.netCapitalCents,
  );
  assert.equal(snapshot.netCapitalCents, 75000);
  assert.equal(
    movements.some((item) => item.id === cancelled.id),
    false,
  );
  assert.deepEqual(
    filterPortfolio(snapshot.contributions, 'active').map((item) => item.expense.id),
    [aporte.id],
  );
  assert.deepEqual(
    filterPortfolio(snapshot.contributions, 'redeemed').map((item) => item.expense.id),
    [cleared.id],
  );
  assert.equal(await count(db, 'investment_redemptions'), 3);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

const goalInput = {
  name: 'Meta teste',
  targetCents: 500000,
  dueDate: '2028-02-29',
  notes: 'Somente teste',
};
test('C27 migra versão 16 sem alterar aportes, resgates, caixas ou criar metas fictícias', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db, MIGRATIONS.slice(0, 16));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const investments = new InvestmentRepository(session);
  const today = '2027-02-10';
  const aporte = await investments.contribute(contributionInput, today);
  await investments.redeem(redemptionInput(aporte), today);
  const before = await investments.overview(today);
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.equal(await count(db, 'investment_goals'), 0);
  assert.deepEqual(await investments.overview(today), before);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C27 CRUD persistente de metas não cria despesas, renda, resgates ou altera patrimônio', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const investments = new InvestmentRepository(session);
  const today = '2027-02-10';
  await investments.contribute(contributionInput, today);
  const before = await investments.overview(today);
  const goals = new GoalRepository(session);
  const goal = await goals.create(goalInput);
  assert.match(goal.id, /^[0-9a-f-]{36}$/);
  assert.equal(goal.state, 'active');
  assert.equal(goal.version, 1);
  const edited = await goals.edit(goal.id, goal.version, {
    ...goalInput,
    targetCents: 600000,
    dueDate: null,
  });
  assert.equal(edited.version, 2);
  assert.equal(edited.targetCents, 600000);
  assert.equal(edited.dueDate, null);
  const archived = await goals.setState(edited.id, edited.version, 'archived');
  assert.equal(archived.state, 'archived');
  assert.deepEqual(await goals.list(), [archived]);
  const reopened = connect();
  await initializeDatabase(reopened);
  const other = new GoalRepository(new DatabaseSession(reopened));
  const active = await other.setState(archived.id, archived.version, 'active');
  assert.equal(active.state, 'active');
  const deleted = await other.setState(active.id, active.version, 'deleted');
  assert.equal(deleted.version, 5);
  assert.deepEqual(await goals.list(), []);
  await assert.rejects(goals.get(goal.id), /excluída/);
  assert.equal(await count(db, 'investment_goals'), 1);
  assert.equal(await count(db, 'expenses'), 1);
  assert.equal(await count(db, 'income'), 0);
  assert.equal(await count(db, 'investment_redemptions'), 0);
  assert.deepEqual(await investments.overview(today), before);
});

test('C27 valida centavos, prazo e proteção contra versão desatualizada ou exclusão física', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new GoalRepository(new DatabaseSession(db));
  await assert.rejects(repo.create({ ...goalInput, targetCents: 0 }), /maior que zero/);
  await assert.rejects(repo.create({ ...goalInput, dueDate: '2027-02-29' }));
  assert.equal(await count(db, 'investment_goals'), 0);
  const goal = await repo.create(goalInput);
  const outcomes = await Promise.allSettled([
    repo.edit(goal.id, goal.version, { ...goalInput, name: 'Versão A' }),
    repo.edit(goal.id, goal.version, { ...goalInput, name: 'Versão B' }),
  ]);
  assert.equal(outcomes[0].status, 'fulfilled');
  assert.equal(outcomes[1].status, 'rejected');
  await assert.rejects(repo.setState(goal.id, goal.version, 'archived'), /alterada/);
  await assert.rejects(
    db.runAsync('UPDATE investment_goals SET name=?,version=version+1 WHERE id=?', '', goal.id),
  );
  await assert.rejects(
    db.runAsync(
      'UPDATE investment_goals SET target_cents=1.5,version=version+1 WHERE id=?',
      goal.id,
    ),
  );
  await assert.rejects(
    db.runAsync(
      'UPDATE investment_goals SET due_date=?,version=version+1 WHERE id=?',
      '2027-02-29',
      goal.id,
    ),
  );
  await assert.rejects(
    db.runAsync('UPDATE investment_goals SET name=? WHERE id=?', 'Sem versão', goal.id),
    /protegido/,
  );
  await assert.rejects(
    db.runAsync('DELETE FROM investment_goals WHERE id=?', goal.id),
    /protegido/,
  );
  const current = await repo.get(goal.id);
  assert.equal(current.name, 'Versão A');
  const deleted = await repo.setState(current.id, current.version, 'deleted');
  await assert.rejects(repo.edit(goal.id, deleted.version, goalInput), /excluída/);
  await assert.rejects(
    db.runAsync("UPDATE investment_goals SET state='active',version=version+1 WHERE id=?", goal.id),
    /protegido/,
  );
});

test('C27 rollback preserva meta quando a alteração falha no SQLite', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const repo = new GoalRepository(new DatabaseSession(db));
  const goal = await repo.create(goalInput);
  await db.execAsync(
    "CREATE TRIGGER fail_goal BEFORE UPDATE ON investment_goals BEGIN SELECT RAISE(ABORT,'falha teste'); END",
  );
  await assert.rejects(repo.setState(goal.id, goal.version, 'archived'), /falha teste/);
  assert.deepEqual(await repo.get(goal.id), goal);
});

test('C28 migra versão 17 preservando aportes, resgates e metas, sem vínculos implícitos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, MIGRATIONS.slice(0, 17));
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const investments = new InvestmentRepository(session);
  const goals = new GoalRepository(session);
  const today = '2027-02-10';
  const aporte = await investments.contribute(contributionInput, today);
  await investments.redeem(redemptionInput(aporte), today);
  const goal = await goals.create(goalInput);
  const before = await investments.overview(today);
  await initializeDatabase(db);
  await initializeDatabase(db);
  assert.equal(await count(db, 'investment_allocations'), 0);
  assert.deepEqual(await investments.overview(today, true), before);
  assert.deepEqual(await goals.get(goal.id), goal);
  assert.equal(await count(db, 'schema_migrations'), MIGRATIONS.length);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

async function allocationFixture(t) {
  const { session, db, income } = await occurrenceFixture(t);
  const today = '2027-02-10';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 400000 }, today);
  const investments = new InvestmentRepository(session);
  const goals = new GoalRepository(session);
  const allocations = new AllocationRepository(session);
  const aporte = await investments.contribute(contributionInput, today);
  const a = await goals.create({ ...goalInput, name: 'A', targetCents: 40000 });
  const b = await goals.create({ ...goalInput, name: 'B', targetCents: 50000 });
  const c = await goals.create({ ...goalInput, name: 'C', targetCents: 10000 });
  const set = async (id, entries) => {
    const editor = await allocations.editor(id, today);
    return allocations.replace(id, today, editor.token, entries);
  };
  const current = () => investments.overview(today, true);
  return { session, db, today, investments, goals, allocations, aporte, a, b, c, set, current };
}
const allocationEntry = (goal, amountCents) => ({ goalId: goal.id, amountCents });
const amounts = (data) => data.allocations.map((item) => [item.goalId, item.amountCents]);

test('C28 distribui um aporte entre metas, soma vários aportes e realoca atomicamente sem novo gasto', async (t) => {
  const { db, today, investments, aporte, a, b, allocations, set, current } =
    await allocationFixture(t);
  const before = await current();
  const first = await set(aporte.id, [allocationEntry(a, 40000), allocationEntry(b, 30000)]);
  assert.deepEqual(amounts(first), [
    [a.id, 40000],
    [b.id, 30000],
  ]);
  let overview = await current();
  let totals = allocationTotals(overview.contributions, overview.allocations);
  assert.equal(totals.allocatedCents, 70000);
  assert.equal(totals.unallocatedCents, 30000);
  assert.equal(overview.cashCents, before.cashCents);
  assert.equal(overview.netWorthCents, before.netWorthCents);
  assert.equal(overview.netCapitalCents, before.netCapitalCents);
  assert.equal(await count(db, 'expenses'), 1);
  assert.equal(await count(db, 'income'), 0);
  assert.equal(await count(db, 'investment_redemptions'), 0);
  const second = await investments.contribute(
    { ...contributionInput, name: 'Outro', amountCents: 50000 },
    today,
  );
  await set(second.id, [allocationEntry(a, 10000)]);
  overview = await current();
  totals = allocationTotals(overview.contributions, overview.allocations);
  assert.equal(totals.byGoal.get(a.id), 50000);
  assert.equal(goalProgress(a, totals.byGoal.get(a.id), today).status, 'Concluída');
  // Fill first contribution, then release A and redistribute to B; no intermediate over-allocation.
  await set(aporte.id, [allocationEntry(a, 40000), allocationEntry(b, 60000)]);
  const prior = await allocations.editor(aporte.id, today);
  const changed = await allocations.replace(aporte.id, today, prior.token, [
    allocationEntry(b, 100000),
  ]);
  assert.deepEqual(amounts(changed), [
    [a.id, 0],
    [b.id, 100000],
  ]);
  assert.equal((await current()).allocations.length, 2);
  assert.equal(await count(db, 'investment_allocations'), 3);
  assert.equal(await count(db, 'expenses'), 2);
  assert.deepEqual((await investments.overview(today)).allocations, []);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C28 resgate consome capital sem vínculo e depois reduz os vínculos mais recentes; correção não restaura vínculos', async (t) => {
  const { today, investments, aporte, a, b, c, set, current, allocations } =
    await allocationFixture(t);
  await set(aporte.id, [
    allocationEntry(a, 30000),
    allocationEntry(b, 25000),
    allocationEntry(c, 25000),
  ]);
  const r1 = await investments.redeem(redemptionInput(aporte, 10000), today);
  assert.deepEqual(amounts(await allocations.editor(aporte.id, today)), [
    [a.id, 30000],
    [b.id, 25000],
    [c.id, 25000],
  ]);
  const r2 = await investments.redeem(redemptionInput(aporte, 30000), today);
  assert.deepEqual(amounts(await allocations.editor(aporte.id, today)), [
    [a.id, 30000],
    [b.id, 25000],
    [c.id, 5000],
  ]);
  let overview = await current();
  assert.equal(overview.netCapitalCents, 60000);
  assert.equal(allocationTotals(overview.contributions, overview.allocations).unallocatedCents, 0);
  const edited = await investments.editRedemption(
    r2.id,
    r2.version,
    redemptionInput(aporte, 55000),
    today,
  );
  // shrink across two links; oldest is preserved
  assert.deepEqual(amounts(await allocations.editor(aporte.id, today)), [
    [a.id, 30000],
    [b.id, 5000],
    [c.id, 0],
  ]);
  await investments.editRedemption(
    edited.id,
    edited.version,
    redemptionInput(aporte, 20000),
    today,
  );
  await investments.cancelRedemption(r1.id, r1.version);
  const after = await current();
  assert.equal(after.netCapitalCents, 80000);
  assert.equal(allocationTotals(after.contributions, after.allocations).allocatedCents, 35000);
  assert.equal(allocationTotals(after.contributions, after.allocations).unallocatedCents, 45000);
  assert.equal(after.netWorthCents, 400000);
});

test('C28 diminuição e cancelamento de aporte e arquivamento de meta liberam vínculos sem recriá-los', async (t) => {
  const { today, investments, aporte, a, b, c, goals, set, current, allocations, db } =
    await allocationFixture(t);
  await set(aporte.id, [
    allocationEntry(a, 40000),
    allocationEntry(b, 40000),
    allocationEntry(c, 20000),
  ]);
  const edited = await investments.editContribution(
    aporte.id,
    { ...contributionInput, amountCents: 50000 },
    today,
    aporte.updatedAt,
  );
  assert.deepEqual(amounts(await allocations.editor(aporte.id, today)), [
    [a.id, 40000],
    [b.id, 10000],
    [c.id, 0],
  ]);
  const archived = await goals.setState(a.id, a.version, 'archived');
  assert.deepEqual(amounts(await allocations.editor(aporte.id, today)), [
    [a.id, 0],
    [b.id, 10000],
    [c.id, 0],
  ]);
  await goals.setState(a.id, archived.version, 'active');
  assert.equal((await current()).allocations.length, 1);
  await goals.setState(b.id, b.version, 'deleted');
  assert.equal((await current()).allocations.length, 0);
  await set(aporte.id, [allocationEntry(c, 10000)]);
  await investments.cancelContribution(aporte.id, edited.updatedAt);
  assert.equal((await current()).netCapitalCents, 0);
  assert.equal((await current()).allocations.length, 0);
  assert.equal(
    (await db.getFirstAsync('SELECT SUM(amount_cents) AS total FROM investment_allocations')).total,
    0,
  );
  await assert.rejects(allocations.editor(aporte.id, today), /indisponível/);
});

test('C28 rejeita excesso, meta arquivada, repetição, versão obsoleta e concorrência', async (t) => {
  const { today, investments, aporte, a, b, c, goals, allocations, set, current, db } =
    await allocationFixture(t);
  const first = await allocations.editor(aporte.id, today);
  await assert.rejects(
    allocations.replace(aporte.id, today, first.token, [allocationEntry(a, 100001)]),
    /excede/,
  );
  await assert.rejects(
    allocations.replace(aporte.id, today, first.token, [
      allocationEntry(a, 1),
      allocationEntry(a, 1),
    ]),
    /repetida/,
  );
  await goals.setState(c.id, c.version, 'archived');
  const open = await allocations.editor(aporte.id, today);
  await assert.rejects(
    allocations.replace(aporte.id, today, open.token, [allocationEntry(c, 1)]),
    /ativas/,
  );
  const results = await Promise.allSettled([
    allocations.replace(aporte.id, today, open.token, [allocationEntry(a, 80000)]),
    allocations.replace(aporte.id, today, open.token, [allocationEntry(b, 80000)]),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  const stale = await allocations.editor(aporte.id, today);
  await investments.redeem(redemptionInput(aporte, 5000), today);
  await assert.rejects(
    allocations.replace(aporte.id, today, stale.token, [allocationEntry(b, 1)]),
    /alterados/,
  );
  const now = new Date().toISOString();
  await assert.rejects(
    db.runAsync(
      'INSERT INTO investment_allocations(contribution_id,goal_id,amount_cents,created_at,updated_at) VALUES(?,?,?,?,?)',
      aporte.id,
      b.id,
      15001,
      now,
      now,
    ),
    /excede/,
  );
  await assert.rejects(
    db.runAsync(
      'INSERT INTO investment_allocations(contribution_id,goal_id,amount_cents,created_at,updated_at) VALUES(?,?,?,?,?)',
      aporte.id,
      c.id,
      1,
      now,
      now,
    ),
    /indisponível/,
  );
  const row = (await current()).allocations[0];
  await assert.rejects(
    db.runAsync(
      'UPDATE investment_allocations SET amount_cents=95001,version=version+1 WHERE id=?',
      row.id,
    ),
    /excede/,
  );
  await assert.rejects(
    db.runAsync('UPDATE investment_allocations SET amount_cents=1 WHERE id=?', row.id),
    /protegida/,
  );
  await assert.rejects(
    db.runAsync('DELETE FROM investment_allocations WHERE id=?', row.id),
    /protegido/,
  );
  await set(aporte.id, [allocationEntry(a, 40000)]);
  const same = await allocations.editor(aporte.id, today);
  assert.deepEqual(
    await allocations.replace(aporte.id, today, same.token, [allocationEntry(a, 40000)]),
    same,
  );
});

test('C28 falha durante realocação ou ajuste automático reverte todo o conjunto', async (t) => {
  const { db, today, investments, aporte, a, b, set, allocations, current } =
    await allocationFixture(t);
  const before = await set(aporte.id, [allocationEntry(a, 100000)]);
  await db.execAsync(
    "CREATE TRIGGER fail_allocation_insert BEFORE INSERT ON investment_allocations BEGIN SELECT RAISE(ABORT,'falha teste'); END",
  );
  await assert.rejects(
    allocations.replace(aporte.id, today, before.token, [allocationEntry(b, 100000)]),
    /falha teste/,
  );
  assert.deepEqual(await allocations.editor(aporte.id, today), before);
  await db.execAsync('DROP TRIGGER fail_allocation_insert');
  await db.execAsync(
    "CREATE TRIGGER fail_allocation_update BEFORE UPDATE ON investment_allocations BEGIN SELECT RAISE(ABORT,'falha teste'); END",
  );
  await assert.rejects(investments.redeem(redemptionInput(aporte, 1000), today), /falha teste/);
  assert.equal(await count(db, 'investment_redemptions'), 0);
  assert.equal((await current()).netCapitalCents, 100000);
  assert.deepEqual(await allocations.editor(aporte.id, today), before);
});

test('C28 aporte no crédito pode ser vinculado sem alterar limite, fatura ou quitação; resgate integral libera vínculos', async (t) => {
  const { session, account, card, invoices, db } = await creditFixture(t);
  const today = '2027-02-10';
  const investments = new InvestmentRepository(session);
  const payments = new InvoicePaymentRepository(session);
  const income = new IncomeRepository(session);
  const limits = new CreditLimitRepository(session);
  const goals = new GoalRepository(session);
  const allocations = new AllocationRepository(session);
  await income.saveOpening({ startDate: '2027-01-01', amountCents: 300000 }, today);
  const input = {
    ...contributionInput,
    amountCents: 60000,
    paymentMethod: 'credit',
    cardId: card.id,
  };
  const aporte = await investments.contribute(input, today);
  const goal = await goals.create(goalInput);
  const initial = await allocations.editor(aporte.id, today);
  await allocations.replace(aporte.id, today, initial.token, [allocationEntry(goal, 60000)]);
  assert.equal((await limits.list())[0].availableCents, 40000);
  assert.equal((await invoices.details(aporte.invoiceId)).totalCents, 60000);
  const before = await investments.overview(today, true);
  assert.deepEqual(
    [before.cashCents, before.debtCents, before.netCapitalCents, before.netWorthCents],
    [300000, 60000, 60000, 300000],
  );
  assert.equal(before.allocations[0].amountCents, 60000);
  await payments.pay(
    {
      invoiceId: aporte.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 60000,
      previousId: null,
    },
    today,
  );
  const afterPay = await investments.overview(today, true);
  assert.deepEqual(afterPay.allocations, before.allocations);
  await assert.rejects(
    investments.editContribution(
      aporte.id,
      { ...input, amountCents: 50000 },
      today,
      aporte.updatedAt,
    ),
    /pagas/,
  );
  assert.deepEqual((await investments.overview(today, true)).allocations, before.allocations);
  await investments.redeem(redemptionInput(aporte, 60000), today);
  const after = await investments.overview(today, true);
  assert.equal(after.netCapitalCents, 0);
  assert.equal(after.netWorthCents, 300000);
  assert.equal(after.allocations.length, 0);
  assert.equal(await count(db, 'expenses'), 1);
  assert.equal(await count(db, 'income'), 0);
});

test('C29 ciclo não configurado, caixa desconhecido e previsão manual não criam lançamentos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-02-05';
  assert.equal(await summary.snapshot(today), null);
  await new CycleRuleRepository(session).initialize(20);
  const initial = await summary.snapshot(today);
  assert.equal(initial.salary.plannedCents, null);
  assert.equal(initial.budget.cashCents, null);
  assert.equal(initial.netWorthCents, null);
  await new FinancialSettingsRepository(session).saveSalary(
    { amountCents: 300000, receiptDay: 10, autoGenerate: false },
    '2027-01-01',
  );
  const forecast = await summary.snapshot(today);
  assert.equal(forecast.salary.plannedCents, 300000);
  assert.equal(forecast.salary.pendingCents, 300000);
  assert.equal(forecast.salary.receivedCents, 0);
  assert.equal(forecast.budget.purchasingCapacityCents, null);
  assert.equal(await count(db, 'income'), 0);
  const income = new IncomeRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 0 }, today);
  const received = await income.create(
    { date: today, kind: 'salary', amountCents: 290000, description: 'Salário', accountId: null },
    today,
  );
  const actual = await summary.snapshot(today);
  assert.equal(actual.salary.receivedCents, 290000);
  assert.equal(actual.salary.pendingCents, 0);
  assert.equal(actual.budget.cashCents, 290000);
  await income.cancel(received.id);
  const cancelled = await summary.snapshot(today);
  assert.equal(cancelled.salary.receivedCents, 0);
  assert.equal(cancelled.salary.pendingCents, 0);
  assert.equal(cancelled.budget.cashCents, 0);
});

test('C29 movimentos retroativos antes do saldo inicial não são somados novamente ao caixa', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const today = '2027-02-05';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-25', amountCents: 50000 }, today);
  const item = await repo.create(
    { ...sampleExpense, date: '2027-01-20', amountCents: 10000, paymentMethod: 'cash' },
    today,
  );
  await income.create(
    {
      date: '2027-01-19',
      kind: 'extra',
      description: 'Outro ciclo',
      amountCents: 15000,
      accountId: null,
    },
    today,
  );
  let snapshot = await summary.snapshot(today);
  assert.equal(snapshot.flows.cashConsumptionCents, 10000);
  assert.equal(snapshot.flows.incomeCents, 0);
  assert.equal(snapshot.budget.outflowsCents, 0);
  assert.equal(snapshot.budget.cashCents, 50000);
  await repo.edit(
    item.id,
    { ...sampleExpense, date: '2027-01-25', amountCents: 10000, paymentMethod: 'cash' },
    today,
  );
  snapshot = await summary.snapshot(today);
  assert.equal(snapshot.flows.cashConsumptionCents, 10000);
  assert.equal(snapshot.budget.cashCents, 40000);
  assert.equal(snapshot.budget.committedCents, 10000);
  await repo.cancel(item.id);
  assert.equal((await summary.snapshot(today)).budget.cashCents, 50000);
  assert.equal((await summary.snapshot('2027-02-20')).flows.consumptionCents, 0);
});

test('C29 crédito arquivado mantém dívida; quitação e estorno não viram consumo', async (t) => {
  const { session, income, repo, card, account, payments } = await occurrenceFixture(t);
  const today = '2027-02-05';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 50000 }, today);
  const purchase = await repo.create(
    { ...sampleExpense, date: today, paymentMethod: 'credit', cardId: card.id, amountCents: 20000 },
    today,
  );
  await new CreditCardRepository(session).setArchived(card.id, true);
  let snapshot = await summary.snapshot(today);
  assert.equal(snapshot.credit.availableCents, 0);
  assert.equal(snapshot.credit.archivedDebtCents, 20000);
  assert.equal(snapshot.credit.debtCents, 20000);
  assert.equal(snapshot.netWorthCents, 30000);
  const payment = await payments.pay(
    {
      invoiceId: purchase.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 20000,
      previousId: null,
    },
    today,
  );
  snapshot = await summary.snapshot(today);
  assert.equal(snapshot.credit.debtCents, 0);
  assert.equal(snapshot.flows.consumptionCents, 20000);
  assert.equal(snapshot.flows.invoicePaymentCents, 20000);
  assert.equal(snapshot.budget.cashCents, 30000);
  assert.equal(snapshot.netWorthCents, 30000);
  await payments.undo(purchase.invoiceId, payment.id);
  snapshot = await summary.snapshot(today);
  assert.equal(snapshot.flows.invoicePaymentCents, 0);
  assert.equal(snapshot.budget.cashCents, 50000);
  assert.equal(snapshot.credit.debtCents, 20000);
});

test('C29 metas, classificação de aporte e resgate refletem dados confirmados sem alterar patrimônio', async (t) => {
  const { session, db, today, investments, aporte, a, set } = await allocationFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const before = await summary.snapshot(today);
  await set(aporte.id, [allocationEntry(a, 40000)]);
  let snapshot = await summary.snapshot(today);
  assert.equal(snapshot.investments.allocatedCents, 40000);
  assert.equal(snapshot.investments.unallocatedCents, 60000);
  assert.equal(
    snapshot.investments.goals.find((item) => item.goal.id === a.id).status,
    'Concluída',
  );
  assert.equal(snapshot.netWorthCents, before.netWorthCents);
  assert.equal(snapshot.flows.contributionCents, 100000);
  const r = await investments.redeem(redemptionInput(aporte, 80000), today);
  snapshot = await summary.snapshot(today);
  assert.equal(snapshot.investments.netCapitalCents, 20000);
  assert.equal(snapshot.investments.allocatedCents, 20000);
  assert.equal(snapshot.investments.unallocatedCents, 0);
  assert.equal(snapshot.flows.redemptionCents, 80000);
  assert.equal(snapshot.flows.incomeCents, 0);
  assert.equal(snapshot.netWorthCents, before.netWorthCents);
  const tables = [
    'income',
    'expenses',
    'investment_redemptions',
    'investment_allocations',
    'fixed_expense_occurrences',
    'invoice_payments',
  ];
  const counts = await Promise.all(tables.map((table) => count(db, table)));
  assert.deepEqual(await summary.snapshot(today), snapshot);
  assert.deepEqual(await Promise.all(tables.map((table) => count(db, table))), counts);
  await investments.cancelRedemption(r.id, r.version);
  assert.equal((await summary.snapshot(today)).investments.netCapitalCents, 100000);
  assert.equal((await summary.snapshot(today)).investments.allocatedCents, 20000);
});

test('C29 fixos ainda não materializados não são criados na leitura; reserva de crédito é zero', async (t) => {
  const { session, db, fixed, occurrences, card } = await occurrenceFixture(t);
  const today = '2027-02-05';
  await fixed.create(monthly, '2027-01-20');
  await fixed.create(
    { ...monthly, name: 'Fixo crédito', paymentMethod: 'credit', cardId: card.id, accountId: null },
    '2027-01-20',
  );
  const summary = new FinancialSummaryRepository(session);
  assert.equal((await summary.snapshot(today)).fixed.plannedCents, 0);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 0);
  await occurrences.listForCycle(today, today);
  const snapshot = await summary.snapshot(today);
  assert.equal(snapshot.fixed.plannedCents, 20000);
  assert.equal(snapshot.fixed.pendingCreditCents, 10000);
  assert.equal(snapshot.budget.reservedCents, 10000);
  assert.equal(snapshot.credit.debtCents, 0);
  assert.equal(await count(db, 'expenses'), 0);
});

test('C29 aporte no crédito em ciclo anterior e quitação no ciclo atual têm efeitos distintos', async (t) => {
  const { session, income, card, account, payments } = await occurrenceFixture(t);
  const today = '2027-02-25';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 200000 }, today);
  const investments = new InvestmentRepository(session);
  const aporte = await investments.contribute(
    { ...contributionInput, paymentMethod: 'credit', cardId: card.id, amountCents: 60000 },
    today,
  );
  const prior = await summary.snapshot('2027-02-19');
  assert.equal(prior.flows.creditContributionCents, 60000);
  assert.equal(prior.budget.cashCents, 200000);
  assert.equal(prior.netWorthCents, 200000);
  const payment = await payments.pay(
    {
      invoiceId: aporte.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 60000,
      previousId: null,
    },
    today,
  );
  let snapshot = await summary.snapshot(today);
  assert.equal(snapshot.flows.contributionCents, 0);
  assert.equal(snapshot.flows.invoicePaymentCents, 60000);
  assert.equal(snapshot.budget.cashCents, 140000);
  assert.equal(snapshot.investments.netCapitalCents, 60000);
  assert.equal(snapshot.netWorthCents, 200000);
  await payments.correct(
    {
      invoiceId: aporte.invoiceId,
      accountId: account.id,
      effectiveOn: '2027-02-19',
      expectedCents: 60000,
      previousId: payment.id,
    },
    today,
  );
  snapshot = await summary.snapshot(today);
  assert.equal(snapshot.flows.invoicePaymentCents, 0);
  assert.equal(snapshot.budget.cashCents, 140000);
  assert.equal(snapshot.netWorthCents, 200000);
});

test('C30 transporta saldo anterior positivo sem nova receita, prioriza saídas e reservas', async (t) => {
  const { session, db, income, repo, fixed, occurrences, card, account, payments } =
    await occurrenceFixture(t);
  const today = '2027-02-05';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-19', amountCents: 50000 }, today);
  await income.create(
    {
      date: '2027-01-21',
      kind: 'salary',
      description: 'Salário',
      amountCents: 300000,
      accountId: null,
    },
    today,
  );
  await income.create(
    {
      date: '2027-01-22',
      kind: 'extra',
      description: 'Extra',
      amountCents: 20000,
      accountId: null,
    },
    today,
  );
  await repo.create(
    { ...sampleExpense, date: '2027-01-23', amountCents: 30000, paymentMethod: 'cash' },
    today,
  );
  await fixed.create(monthly, '2027-01-20');
  await occurrences.listForCycle(today, today);
  let snap = await summary.snapshot(today);
  assert.equal(snap.carryover.previousBalanceCents, 50000);
  assert.equal(snap.carryover.priorSurplusUsedCents, 30000);
  assert.equal(snap.carryover.reservedFromPriorSurplusCents, 10000);
  assert.equal(snap.carryover.priorSurplusAvailableCents, 10000);
  const investments = new InvestmentRepository(session);
  await investments.contribute(contributionInput, today);
  const credit = await repo.create(
    {
      ...sampleExpense,
      date: '2027-02-02',
      amountCents: 20000,
      paymentMethod: 'credit',
      cardId: card.id,
    },
    today,
  );
  snap = await summary.snapshot(today);
  assert.equal(snap.flows.incomeCents, 320000);
  assert.equal(snap.carryover.priorSurplusUsedCents, 50000);
  assert.equal(snap.carryover.priorSurplusAvailableCents, 0);
  assert.equal(snap.carryover.closingCashCents, 240000);
  assert.equal(snap.budget.availableCashCents, 230000);
  assert.equal(snap.credit.availableCents, 80000);
  const nextBefore = await summary.cycleCash('2027-01-19', today);
  assert.equal(nextBefore.carryover.closingCashCents, 50000);
  assert.equal(nextBefore.closed, true);
  await payments.pay(
    {
      invoiceId: credit.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 20000,
      previousId: null,
    },
    today,
  );
  snap = await summary.snapshot(today);
  assert.equal(snap.carryover.closingCashCents, 220000);
  assert.equal(snap.carryover.outflowsCents, 150000);
  assert.equal(snap.budget.availableCashCents, 210000);
  const counts = await Promise.all(
    ['income', 'expenses', 'invoice_payments', 'fixed_expense_occurrences'].map((table) =>
      count(db, table),
    ),
  );
  assert.deepEqual(await summary.snapshot(today), snap);
  assert.deepEqual(
    await Promise.all(
      ['income', 'expenses', 'invoice_payments', 'fixed_expense_occurrences'].map((table) =>
        count(db, table),
      ),
    ),
    counts,
  );
});

test('C30 déficit atravessa ciclos vazios e entradas reais abatem saldo negativo', async (t) => {
  const { session, income, repo, settings } = await occurrenceFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-05-01';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 10000 }, today);
  await repo.create(
    { ...sampleExpense, date: '2027-01-21', amountCents: 60000, paymentMethod: 'cash' },
    today,
  );
  await settings.saveSalary(
    { amountCents: 300000, receiptDay: 10, autoGenerate: false },
    '2027-01-01',
  );
  const empty = await summary.cycleCash('2027-03-01', today);
  assert.equal(empty.carryover.previousBalanceCents, -50000);
  assert.equal(empty.carryover.closingCashCents, -50000);
  assert.equal(empty.carryover.inflowsCents, 0);
  await income.create(
    {
      date: '2027-03-20',
      kind: 'extra',
      description: 'Extra',
      amountCents: 20000,
      accountId: null,
    },
    today,
  );
  await repo.create(
    { ...sampleExpense, date: '2027-03-21', amountCents: 10000, paymentMethod: 'cash' },
    today,
  );
  const partial = await summary.cycleCash('2027-04-01', today);
  assert.equal(partial.carryover.priorDeficitCoveredCents, 20000);
  assert.equal(partial.carryover.priorDeficitRemainingCents, 30000);
  assert.equal(partial.carryover.closingCashCents, -40000);
  await income.create(
    {
      date: '2027-04-20',
      kind: 'extra',
      description: 'Extra',
      amountCents: 50000,
      accountId: null,
    },
    today,
  );
  const snap = await summary.snapshot(today);
  assert.equal(snap.salary.plannedCents, 300000);
  assert.equal(snap.carryover.previousBalanceCents, -40000);
  assert.equal(snap.carryover.priorDeficitCoveredCents, 40000);
  assert.equal(snap.carryover.closingCashCents, 10000);
  assert.equal(snap.budget.cashCents, 10000);
});

test('C30 correções no passado atravessam ciclos, inclusive alteração de sinal e reabertura', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await new CycleRuleRepository(session).initialize(20);
  const income = new IncomeRepository(session);
  const repo = new ExpenseRepository(session);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-04-01';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 50000 }, today);
  const extra = await income.create(
    {
      date: '2027-02-01',
      kind: 'extra',
      description: 'Extra',
      amountCents: 10000,
      accountId: null,
    },
    today,
  );
  const spent = await repo.create(
    { ...sampleExpense, date: '2027-02-19', amountCents: 30000, paymentMethod: 'cash' },
    today,
  );
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 30000);
  await repo.edit(
    spent.id,
    { ...sampleExpense, date: '2027-02-20', amountCents: 80000, paymentMethod: 'cash' },
    today,
  );
  assert.equal((await summary.cycleCash('2027-02-19', today)).carryover.closingCashCents, 60000);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, -20000);
  await income.edit(extra.id, { ...extra, amountCents: 50000 }, today);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 20000);
  await income.cancel(extra.id);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, -30000);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 90000 }, today);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 10000);
  await repo.cancel(spent.id);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 90000);
  const reopened = new FinancialSummaryRepository(new DatabaseSession(connect()));
  assert.deepEqual(await reopened.snapshot(today), await summary.snapshot(today));
});

test('C30 respeita transição de vigência, dia de fronteira e ciclo futuro', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-03-03';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 100000 }, today);
  await new CycleRuleRepository(session).scheduleChange(25, '2027-02-10');
  await repo.create(
    { ...sampleExpense, date: '2027-02-19', amountCents: 10000, paymentMethod: 'cash' },
    today,
  );
  await repo.create(
    { ...sampleExpense, date: '2027-02-20', amountCents: 20000, paymentMethod: 'cash' },
    today,
  );
  await repo.create(
    { ...sampleExpense, date: '2027-02-25', amountCents: 30000, paymentMethod: 'cash' },
    today,
  );
  const previous = await summary.cycleCash('2027-02-19', today);
  const transition = await summary.cycleCash('2027-02-22', today);
  const open = await summary.cycleCash('2027-03-24', today);
  assert.equal(previous.cycle.endExclusive, '2027-02-20');
  assert.equal(previous.carryover.closingCashCents, 90000);
  assert.equal(transition.cycle.endExclusive, '2027-02-25');
  assert.equal(transition.carryover.previousBalanceCents, 90000);
  assert.equal(transition.carryover.closingCashCents, 70000);
  assert.equal(open.carryover.previousBalanceCents, 70000);
  assert.equal(open.carryover.closingCashCents, 40000);
  assert.equal(open.through, today);
  assert.equal(open.closed, false);
  await assert.rejects(summary.cycleCash('2027-03-25', today), /futuro/);
});

test('C30 sem saldo inicial ou antes da data de controle não inventa transporte', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-02-05';
  await repo.create(
    { ...sampleExpense, date: '2027-01-20', amountCents: 20000, paymentMethod: 'cash' },
    today,
  );
  const unknown = await summary.snapshot(today);
  assert.equal(unknown.carryover.source, 'unknown');
  assert.equal(unknown.carryover.closingCashCents, null);
  await income.saveOpening({ startDate: '2027-01-25', amountCents: 0 }, today);
  const first = await summary.snapshot(today);
  assert.equal(first.carryover.source, 'opening');
  assert.equal(first.carryover.openingAppliedCents, 0);
  assert.equal(first.carryover.previousBalanceCents, null);
  assert.equal(first.carryover.outflowsCents, 0);
  assert.equal(first.flows.cashConsumptionCents, 20000);
  const before = await summary.cycleCash('2027-01-19', today);
  assert.equal(before.carryover.source, 'unknown');
  assert.equal(before.carryover.closingCashCents, null);
  const later = await summary.cycleCash('2027-02-20', '2027-02-20');
  assert.equal(later.carryover.source, 'carryover');
  assert.equal(later.carryover.previousBalanceCents, 0);
});

test('C30 reserva pendente não vira perda no encerramento e pagamento corrigido muda o transporte', async (t) => {
  const { session, income, fixed, occurrences, repo, card, account, payments } =
    await occurrenceFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const today = '2027-02-25';
  await income.saveOpening({ startDate: '2027-01-19', amountCents: 100000 }, today);
  await fixed.create(monthly, '2027-01-20');
  await occurrences.listForCycle('2027-02-19', '2027-02-19');
  const pending = await summary.snapshot('2027-02-19');
  assert.equal(pending.budget.availableCashCents, 90000);
  assert.equal(pending.carryover.closingCashCents, 100000);
  const buy = await repo.create(
    {
      ...sampleExpense,
      date: '2027-02-18',
      amountCents: 30000,
      paymentMethod: 'credit',
      cardId: card.id,
    },
    today,
  );
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 100000);
  const payment = await payments.pay(
    {
      invoiceId: buy.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 30000,
      previousId: null,
    },
    today,
  );
  let snap = await summary.snapshot(today);
  assert.equal(snap.carryover.previousBalanceCents, 100000);
  assert.equal(snap.carryover.priorSurplusUsedCents, 30000);
  assert.equal(snap.carryover.closingCashCents, 70000);
  const corrected = await payments.correct(
    {
      invoiceId: buy.invoiceId,
      accountId: account.id,
      effectiveOn: '2027-02-19',
      expectedCents: 30000,
      previousId: payment.id,
    },
    today,
  );
  snap = await summary.snapshot(today);
  assert.equal(snap.carryover.previousBalanceCents, 70000);
  assert.equal(snap.carryover.priorSurplusUsedCents, 0);
  assert.equal(snap.carryover.closingCashCents, 70000);
  await payments.undo(buy.invoiceId, corrected.id);
  assert.equal((await summary.snapshot(today)).carryover.previousBalanceCents, 100000);
});

test('C30 resgate devolve caixa e cobre déficit sem ser receita; correção recalcula ciclo seguinte', async (t) => {
  const { session, income } = await occurrenceFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const investments = new InvestmentRepository(session);
  const today = '2027-04-01';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 50000 }, today);
  const deposit = await investments.contribute(contributionInput, today);
  const redemption = await investments.redeem(redemptionInput(deposit, 60000, '2027-02-20'), today);
  const recovered = await summary.cycleCash('2027-03-01', today);
  assert.equal(recovered.carryover.previousBalanceCents, -50000);
  assert.equal(recovered.carryover.inflowsCents, 60000);
  assert.equal(recovered.carryover.priorDeficitCoveredCents, 50000);
  assert.equal(recovered.carryover.closingCashCents, 10000);
  const next = await summary.snapshot(today);
  assert.equal(next.carryover.previousBalanceCents, 10000);
  assert.equal(next.flows.incomeCents, 0);
  assert.equal(next.investments.netCapitalCents, 40000);
  await investments.cancelRedemption(redemption.id, redemption.version);
  const corrected = await summary.snapshot(today);
  assert.equal(corrected.carryover.previousBalanceCents, -50000);
  assert.equal(corrected.investments.netCapitalCents, 100000);
});

test('C31 coordenador único recupera meses de salário, fixos e faturas em uma transação, sem duplicar', async (t) => {
  const { session, db, income, settings, fixed, card, cards, options, limits } =
    await occurrenceFixture(t);
  const today = '2027-04-10';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 50000 }, today);
  await settings.saveSalary(
    { amountCents: 300000, receiptDay: 20, autoGenerate: true },
    '2027-01-01',
  );
  await options(true, true, true);
  await cards.edit(card.id, { ...card, autoPay: true });
  await fixed.create(
    { ...monthly, autoPay: true, paymentMethod: 'credit', cardId: card.id, amountCents: 85000 },
    '2027-01-20',
  );
  await fixed.create({ ...monthly, name: 'Reserva manual', autoPay: false }, '2027-01-20');
  const service = getAutomationService(session);
  assert.equal(service, getAutomationService(session));
  const reports = [];
  const unsub = service.subscribe((report) => reports.push(report));
  const first = service.reconcile(today);
  const concurrent = service.reconcile(today);
  assert.equal(first, concurrent);
  const [a, b] = await Promise.all([first, concurrent]);
  assert.equal(a, b);
  assert.deepEqual(a, {
    status: 'success',
    today,
    salariesCreated: 3,
    created: 6,
    posted: 3,
    warnings: [],
    invoicesPaid: 2,
  });
  assert.equal(reports.length, 1);
  assert.equal(service.latest, a);
  assert.equal(await count(db, 'income'), 3);
  assert.equal(await count(db, 'expenses'), 3);
  assert.equal(await count(db, 'active_invoice_payments'), 2);
  assert.equal((await limits.list())[0].usedCents, 85000);
  const snapshot = await new FinancialSummaryRepository(session).snapshot(today);
  assert.equal(snapshot.budget.cashCents, 780000);
  assert.equal(snapshot.budget.reservedCents, 10000);
  assert.equal(snapshot.credit.debtCents, 85000);
  const again = await service.reconcile(today);
  assert.deepEqual(again, {
    status: 'success',
    today,
    salariesCreated: 0,
    created: 0,
    posted: 0,
    warnings: [],
    invoicesPaid: 0,
  });
  assert.equal(reports.length, 1);
  unsub();
  await service.reconcile(today);
  assert.equal(reports.length, 1);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('C31 falha inesperada no pagamento reverte também salário e reservas, e permite repetir', async (t) => {
  const { session, db, income, settings, fixed, card, cards, options } = await occurrenceFixture(t);
  const today = '2027-04-10';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 0 }, today);
  await settings.saveSalary(
    { amountCents: 100000, receiptDay: 20, autoGenerate: true },
    '2027-01-01',
  );
  await options(true, true, true);
  await cards.edit(card.id, { ...card, autoPay: true });
  await fixed.create(
    { ...monthly, autoPay: true, paymentMethod: 'credit', cardId: card.id, amountCents: 85000 },
    '2027-01-20',
  );
  await db.execAsync(
    "CREATE TRIGGER c31_fail BEFORE INSERT ON invoice_payments BEGIN SELECT RAISE(ABORT,'falha de teste'); END",
  );
  const service = getAutomationService(session);
  const reports = [];
  service.subscribe((report) => reports.push(report));
  const failed = await service.reconcile(today);
  assert.deepEqual(failed, { status: 'error', today });
  assert.match(automationFailure(failed), /automações/);
  for (const table of [
    'income',
    'expenses',
    'fixed_expense_occurrences',
    'credit_invoices',
    'invoice_payments',
  ])
    assert.equal(await count(db, table), 0);
  await db.execAsync('DROP TRIGGER c31_fail');
  // Observer failure must not affect committed records or prevent another observer.
  service.subscribe(() => {
    throw new Error('observador');
  });
  const other = [];
  service.subscribe((report) => other.push(report));
  const result = await service.reconcile(today);
  assert.equal(result.status, 'success');
  assert.equal(automationFailure(result), '');
  assert.equal(result.salariesCreated, 3);
  assert.equal(result.posted, 3);
  assert.equal(result.invoicesPaid, 2);
  assert.equal(reports.length, 2);
  assert.equal(other.length, 1);
  assert.equal(await count(db, 'income'), 3);
});

test('C31 pendência esperada não impede salário e demais baixas; recuperação respeita estornos', async (t) => {
  const { session, db, fixed, card, cards, options, occurrences, income, settings } =
    await occurrenceFixture(t);
  const today = '2027-02-05';
  await options(true, true);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 0 }, today);
  await settings.saveSalary(
    { amountCents: 100000, receiptDay: 20, autoGenerate: true },
    '2027-01-01',
  );
  await fixed.create(
    { ...monthly, autoPay: true, paymentMethod: 'credit', cardId: card.id, amountCents: 100001 },
    '2027-01-20',
  );
  await fixed.create({ ...monthly, name: 'Outra', autoPay: true }, '2027-01-20');
  const service = getAutomationService(session);
  const result = await service.reconcile(today);
  assert.equal(result.status, 'success');
  assert.equal(result.salariesCreated, 1);
  assert.equal(result.posted, 1);
  assert.equal(result.warnings[0].message, 'Limite insuficiente.');
  const [salary] = await income.list();
  await income.cancel(salary.id);
  const paid = (await occurrences.listForCycle(today, today, false)).items.find(
    (item) => item.state === 'paid',
  );
  await occurrences.undo(paid);
  await cards.edit(card.id, { ...card, limitCents: 120000 });
  const retry = await service.reconcile(today);
  assert.equal(retry.salariesCreated, 0);
  assert.equal(retry.posted, 1);
  assert.equal(retry.warnings.length, 0);
  assert.equal(
    (await occurrences.listForCycle(today, today, false)).items.filter(
      (item) => item.state === 'paid',
    ).length,
    1,
  );
  assert.equal(await count(db, 'income'), 1);
});

test('C31 nova solicitação depois de gravar preferências não reutiliza execução anterior', async (t) => {
  const { session, db, options, fixed, occurrences } = await occurrenceFixture(t);
  const today = '2027-02-05';
  await fixed.create(monthly, '2027-01-20');
  const service = getAutomationService(session);
  const first = service.reconcile(today);
  const preference = options(false, false, false);
  const fresh = service.reconcile(today, true);
  assert.notEqual(first, fresh);
  await Promise.all([first, preference, fresh]);
  const list = await occurrences.listForCycle(today, today, false);
  assert.equal(list.items.length, 1);
  assert.equal(list.reservedCents, 0);
  assert.equal(await count(db, 'expenses'), 0);
});

test('C31 leitura de fixos e previsão futura não executam automações; sem configuração nada é inventado', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const service = getAutomationService(session);
  assert.deepEqual(await service.reconcile('2027-02-05'), {
    status: 'success',
    today: '2027-02-05',
    salariesCreated: 0,
    created: 0,
    posted: 0,
    warnings: [],
    invoicesPaid: 0,
  });
  assert.equal(await count(db, 'income'), 0);
  await new CycleRuleRepository(session).initialize(20);
  const fixed = new FixedExpenseRepository(session);
  const occurrences = new FixedOccurrenceRepository(session);
  await fixed.create(monthly, '2027-01-20');
  assert.equal((await occurrences.listForCycle('2027-02-05', '2027-02-05', false)).items.length, 0);
  assert.equal((await occurrences.previewForCycle('2027-03-01', '2027-02-05')).charges.length, 1);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 0);
  const next = await service.reconcile('2027-02-05');
  assert.equal(next.created, 1);
  assert.equal((await occurrences.listForCycle('2027-02-05', '2027-02-05', false)).items.length, 1);
  assert.equal(await count(db, 'expenses'), 0);
});

test('C32 dashboard atual concilia consumo por categoria, caixa, crédito e investimentos sem gravar', async (t) => {
  const { session, db, income, repo, fixed, card, account, payments } = await occurrenceFixture(t);
  const today = '2027-02-05';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-19', amountCents: 50000 }, today);
  await income.create(
    {
      date: '2027-01-21',
      kind: 'salary',
      amountCents: 300000,
      description: 'Salário',
      accountId: null,
    },
    today,
  );
  await income.create(
    {
      date: '2027-01-22',
      kind: 'extra',
      amountCents: 20000,
      description: 'Extra',
      accountId: null,
    },
    today,
  );
  await repo.create({ ...sampleExpense, date: '2027-01-23', amountCents: 30000 }, today);
  const expense = await repo.create(
    { ...sampleExpense, date: today, amountCents: 20000, paymentMethod: 'credit', cardId: card.id },
    today,
  );
  const cancelled = await repo.create({ ...sampleExpense, date: today, amountCents: 123 }, today);
  await repo.cancel(cancelled.id);
  await fixed.create(monthly, '2027-01-20');
  await new InvestmentRepository(session).contribute(contributionInput, today);
  await getAutomationService(session).reconcile(today);
  const tables = [
    'income',
    'expenses',
    'credit_invoices',
    'invoice_payments',
    'fixed_expense_occurrences',
    'investment_redemptions',
  ];
  const counts = await Promise.all(tables.map((table) => count(db, table)));
  const snap = await summary.dashboard(today);
  assert.equal(snap.closed, false);
  assert.deepEqual(snap.current, await summary.snapshot(today));
  assert.equal(snap.current.budget.availableCashCents, 230000);
  assert.equal(snap.current.credit.availableCents, 80000);
  assert.equal(snap.current.budget.purchasingCapacityCents, 310000);
  assert.equal(snap.flows.incomeCents, 320000);
  assert.equal(snap.flows.contributionCents, 100000);
  assert.equal(snap.categories.length, 1);
  assert.equal(snap.categories[0].amountCents, 50000);
  assert.equal(snap.categories[0].amountCents, snap.flows.consumptionCents);
  assert.equal(snap.invoices.pending[0].id, expense.invoiceId);
  assert.equal(snap.invoices.pending[0].totalCents, 20000);
  assert.deepEqual(await summary.dashboard(today), snap);
  assert.deepEqual(await Promise.all(tables.map((table) => count(db, table))), counts);
  await payments.pay(
    {
      invoiceId: expense.invoiceId,
      accountId: account.id,
      effectiveOn: today,
      expectedCents: 20000,
      previousId: null,
    },
    today,
  );
  const after = await summary.dashboard(today);
  assert.equal(after.current.budget.availableCashCents, 210000);
  assert.equal(after.current.credit.availableCents, 100000);
  assert.equal(after.flows.invoicePaymentCents, 20000);
  assert.deepEqual(after.categories, snap.categories);
  assert.equal(after.invoices.pending.length, 0);
});

test('C32 ciclos encerrados mostram somente realização, respeitam fronteiras e correções retroativas', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const today = '2027-02-20';
  const summary = new FinancialSummaryRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 10000 }, today);
  const item = await repo.create(
    { ...sampleExpense, date: '2027-02-19', amountCents: 12000 },
    today,
  );
  await repo.create({ ...sampleExpense, date: today, amountCents: 5000 }, today);
  const past = await summary.dashboard(today, '2027-02-19');
  assert.equal(past.closed, true);
  assert.equal(past.through, '2027-02-19');
  assert.equal(past.current, null);
  assert.equal(past.invoices, null);
  assert.equal(past.carryover.closingCashCents, -2000);
  assert.equal(past.categories[0].amountCents, 12000);
  const open = await summary.dashboard(today);
  assert.equal(open.currentCycleStart, today);
  assert.equal(open.carryover.previousBalanceCents, -2000);
  assert.equal(open.categories[0].amountCents, 5000);
  await repo.edit(item.id, { ...sampleExpense, date: '2027-02-19', amountCents: 6000 }, today);
  assert.equal((await summary.dashboard(today, '2027-02-19')).carryover.closingCashCents, 4000);
  assert.equal((await summary.dashboard(today)).carryover.previousBalanceCents, 4000);
  await assert.rejects(summary.dashboard(today, '2027-03-20'), /futuro/);
});

test('C32 sem ciclo ou saldo inicial mantém valores desconhecidos, não confunde zero com ausência', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const today = '2027-02-05';
  const repo = new FinancialSummaryRepository(session);
  assert.equal(await repo.dashboard(today), null);
  await new CycleRuleRepository(session).initialize(20);
  const unknown = await repo.dashboard(today);
  assert.equal(unknown.current.budget.availableCashCents, null);
  assert.equal(unknown.current.budget.purchasingCapacityCents, null);
  assert.deepEqual(unknown.categories, []);
  await new IncomeRepository(session).saveOpening({ startDate: today, amountCents: 0 }, today);
  const known = await repo.dashboard(today);
  assert.equal(known.current.budget.availableCashCents, 0);
  assert.equal(known.current.budget.purchasingCapacityCents, 0);
  assert.equal(known.current.salary.plannedCents, null);
});

test('C32 categorias arquivadas conservam consumo, metas usam alocações e não alteram caixa', async (t) => {
  const { session, today, aporte, a, set } = await allocationFixture(t);
  const summary = new FinancialSummaryRepository(session);
  const expenses = new ExpenseRepository(session);
  const categories = new CategoryRepository(session);
  const second = await categories.create('Categoria C32');
  await expenses.create(
    { ...sampleExpense, date: today, categoryId: second.id, amountCents: 500 },
    today,
  );
  await expenses.create({ ...sampleExpense, date: today, amountCents: 1000 }, today);
  await categories.setArchived(second.id, true);
  const before = await summary.dashboard(today);
  assert.deepEqual(
    before.categories.map((item) => item.amountCents),
    [1000, 500],
  );
  assert.equal(before.categories[1].id, second.id);
  assert.equal(before.flows.consumptionCents, 1500);
  await set(aporte.id, [allocationEntry(a, 40000)]);
  const after = await summary.dashboard(today);
  assert.equal(
    after.current.investments.goals.find((item) => item.goal.id === a.id).allocatedCents,
    40000,
  );
  assert.equal(after.current.budget.cashCents, before.current.budget.cashCents);
  assert.equal(after.current.netWorthCents, before.current.netWorthCents);
  assert.deepEqual(after.categories, before.categories);
});

test('C33 relatório atual e Home concordam; previsão fica separada e leitura não executa automações', async (t) => {
  const { session, db, income, repo, settings, fixed, card, account } = await occurrenceFixture(t);
  const today = '2027-02-05';
  const reports = new FinancialReportRepository(session);
  await income.saveOpening({ startDate: '2027-01-19', amountCents: 50000 }, today);
  await settings.saveSalary(
    { amountCents: 300000, receiptDay: 10, autoGenerate: false },
    '2027-01-01',
  );
  await income.create(
    {
      date: '2027-01-21',
      kind: 'salary',
      amountCents: 300000,
      description: 'Salário',
      accountId: null,
    },
    today,
  );
  await income.create(
    {
      date: '2027-01-22',
      kind: 'extra',
      amountCents: 20000,
      description: 'Extra',
      accountId: null,
    },
    today,
  );
  await repo.create(
    {
      ...sampleExpense,
      date: '2027-01-23',
      paymentMethod: 'pix',
      accountId: account.id,
      amountCents: 30000,
    },
    today,
  );
  await repo.create(
    { ...sampleExpense, date: today, paymentMethod: 'credit', cardId: card.id, amountCents: 20000 },
    today,
  );
  await new InvestmentRepository(session).contribute(contributionInput, today);
  await fixed.create(monthly, '2027-01-20');
  const before = await reports.forCycle(today, today);
  assert.equal(before.forecast.fixed.plannedCents, 0);
  assert.equal(await count(db, 'fixed_expense_occurrences'), 0);
  await getAutomationService(session).reconcile(today);
  const dashboard = await new FinancialSummaryRepository(session).dashboard(today);
  // SQLite itself refuses writes during the report, even if a reader regresses.
  await db.execAsync('PRAGMA query_only=ON');
  const report = await reports.forCycle(today, today);
  assert.deepEqual(await reports.forCycle(today, today), report);
  await db.execAsync('PRAGMA query_only=OFF');
  assert.deepEqual(report.categories, dashboard.categories);
  assert.deepEqual(report.flows, dashboard.flows);
  assert.equal(report.period.requestedThrough, '2027-02-19');
  assert.equal(report.period.through, today);
  assert.equal(report.period.truncated, true);
  assert.equal(report.cash.openingCents, 50000);
  assert.equal(report.cash.closingCents, 240000);
  assert.equal(report.cash.trackedChangeCents, 190000);
  assert.equal(dashboard.current.budget.availableCashCents, 230000);
  assert.equal(report.forecast.salary.plannedCents, 300000);
  assert.equal(report.forecast.fixed.reservedCents, 10000);
  assert.equal(report.flows.incomeCents, 320000);
  assert.equal(report.flows.consumptionCents, 50000);
  assert.equal(report.flows.contributionCents, 100000);
  assert.equal(report.series.length, 17);
  assert.equal(report.series.at(-1).cash.closingCents, 240000);
  assert.equal(
    report.series.reduce((total, item) => total + item.flows.consumptionCents, 0),
    50000,
  );
  assert.equal(report.paymentMethods.find((item) => item.method === 'pix').consumptionCents, 30000);
  assert.equal(
    report.paymentMethods.find((item) => item.method === 'credit').consumptionCents,
    20000,
  );
  assert.equal(
    report.paymentMethods.find((item) => item.method === 'cash').contributionCents,
    100000,
  );
  assert.equal(await count(db, 'income'), 2);
});

test('C33 compra e aporte no crédito pertencem à compra, quitação pertence à baixa; correção e estorno propagam', async (t) => {
  const { session, income, repo, card, account, payments } = await occurrenceFixture(t);
  const today = '2027-03-03';
  const reports = new FinancialReportRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 100000 }, today);
  const purchase = await repo.create(
    {
      ...sampleExpense,
      date: '2027-02-02',
      paymentMethod: 'credit',
      cardId: card.id,
      amountCents: 20000,
    },
    today,
  );
  const investments = new InvestmentRepository(session);
  const aporte = await investments.contribute(
    {
      ...contributionInput,
      date: '2027-02-03',
      paymentMethod: 'credit',
      cardId: card.id,
      amountCents: 30000,
    },
    today,
  );
  assert.equal(aporte.invoiceId, purchase.invoiceId);
  const paymentInput = {
    invoiceId: purchase.invoiceId,
    accountId: account.id,
    effectiveOn: '2027-02-25',
    expectedCents: 50000,
    previousId: null,
  };
  const payment = await payments.pay(paymentInput, today);
  const old = await reports.forCycle('2027-02-19', today);
  const current = await reports.forCycle(today, today);
  assert.equal(old.forecast, null);
  assert.equal(old.cash.closingCents, 100000);
  assert.equal(old.flows.creditConsumptionCents, 20000);
  assert.equal(old.flows.creditContributionCents, 30000);
  assert.equal(old.flows.invoicePaymentCents, 0);
  assert.equal(old.paymentMethods.find((row) => row.method === 'credit').contributionCents, 30000);
  assert.equal(current.flows.consumptionCents, 0);
  assert.equal(current.flows.contributionCents, 0);
  assert.equal(current.flows.invoicePaymentCents, 50000);
  assert.equal(current.cash.closingCents, 50000);
  const corrected = await payments.correct(
    { ...paymentInput, effectiveOn: '2027-02-19', previousId: payment.id },
    today,
  );
  assert.equal((await reports.forCycle('2027-02-19', today)).cash.closingCents, 50000);
  assert.equal((await reports.forCycle(today, today)).cash.openingCents, 50000);
  assert.equal((await reports.forCycle(today, today)).flows.invoicePaymentCents, 0);
  await payments.undo(purchase.invoiceId, corrected.id);
  assert.equal((await reports.forCycle(today, today)).cash.closingCents, 100000);
  assert.deepEqual((await reports.forCycle('2027-02-19', today)).categories, old.categories);
});

test('C33 agrupamento respeita transição de ciclo, bordas do intervalo e saldo negativo', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const today = '2027-03-03';
  await new CycleRuleRepository(session).scheduleChange(25, '2027-02-10');
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 10000 }, today);
  const a = await repo.create({ ...sampleExpense, date: '2027-02-19', amountCents: 10000 }, today);
  await repo.create({ ...sampleExpense, date: '2027-02-20', amountCents: 20000 }, today);
  await repo.create({ ...sampleExpense, date: '2027-02-25', amountCents: 30000 }, today);
  const reports = new FinancialReportRepository(session);
  const result = await reports.forPeriod('2027-02-19', '2027-03-01', today, 'cycle');
  assert.deepEqual(
    result.series.map((item) => [
      item.from,
      item.through,
      item.cash.openingCents,
      item.cash.closingCents,
    ]),
    [
      ['2027-02-19', '2027-02-19', 10000, 0],
      ['2027-02-20', '2027-02-24', 0, -20000],
      ['2027-02-25', '2027-03-01', -20000, -50000],
    ],
  );
  assert.equal(result.forecast, null);
  assert.equal(result.flows.consumptionCents, 60000);
  await repo.edit(a.id, { ...sampleExpense, date: '2027-02-18', amountCents: 5000 }, today);
  const corrected = await reports.forPeriod('2027-02-19', '2027-03-01', today, 'cycle');
  assert.equal(corrected.cash.openingCents, 5000);
  assert.equal(corrected.cash.closingCents, -45000);
  assert.equal(corrected.flows.consumptionCents, 50000);
  await repo.cancel(a.id);
  assert.equal(
    (await reports.forPeriod('2027-02-19', '2027-03-01', today, 'cycle')).cash.openingCents,
    10000,
  );
});

test('C33 saldo desconhecido, abertura no meio do intervalo, retroativos e dias vazios', async (t) => {
  const { session, income, repo } = await occurrenceFixture(t);
  const today = '2027-02-01';
  const reports = new FinancialReportRepository(session);
  await repo.create({ ...sampleExpense, date: '2027-01-24', amountCents: 20000 }, today);
  await repo.create({ ...sampleExpense, date: '2027-01-26', amountCents: 1000 }, today);
  const unknown = await reports.forPeriod('2027-01-24', '2027-01-27', today, 'day');
  assert.equal(unknown.cash.closingCents, null);
  assert.equal(unknown.cash.trackedChangeCents, null);
  assert.equal(unknown.flows.outflowsCents, 21000);
  assert.ok(unknown.series.every((item) => item.cash.closingCents === null));
  await income.saveOpening({ startDate: '2027-01-25', amountCents: 0 }, today);
  const result = await reports.forPeriod('2027-01-24', '2027-01-27', today, 'day');
  assert.equal(result.cash.openingCents, null);
  assert.equal(result.cash.trackedFrom, '2027-01-25');
  assert.equal(result.cash.trackedOpeningCents, 0);
  assert.equal(result.cash.trackedOutflowsCents, 1000);
  assert.equal(result.cash.closingCents, -1000);
  assert.equal(result.flows.outflowsCents, 21000);
  assert.deepEqual(
    result.series.map((item) => item.cash.closingCents),
    [null, 0, -1000, -1000],
  );
  const month = await reports.forPeriod('2027-01-24', '2027-01-27', today, 'month');
  assert.deepEqual(month.series[0].cash, result.cash);
  assert.deepEqual(month.series[0].flows, result.flows);
  const old = await reports.forPeriod('2027-01-20', '2027-01-24', today);
  assert.equal(old.cash.closingCents, null);
  const empty = await reports.forPeriod('2027-01-28', '2027-02-01', today, 'day');
  assert.equal(empty.cash.openingCents, -1000);
  assert.equal(empty.cash.closingCents, -1000);
  assert.equal(empty.categories.length, 0);
  assert.equal(empty.paymentMethods.length, 5);
  assert.ok(
    empty.series.every(
      (row) => row.flows.consumptionCents === 0 && row.cash.closingCents === -1000,
    ),
  );
});

test('C33 aportes, resgates, categorias arquivadas e cancelamentos mantêm agregações separadas', async (t) => {
  const { session, income, repo, account } = await occurrenceFixture(t);
  const today = '2027-02-20';
  const reports = new FinancialReportRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 200000 }, today);
  const categories = new CategoryRepository(session);
  const archived = await categories.create('Categoria C33');
  await repo.create(
    {
      ...sampleExpense,
      date: '2027-02-02',
      categoryId: archived.id,
      amountCents: 5000,
      paymentMethod: 'boleto',
      accountId: account.id,
    },
    today,
  );
  const gone = await repo.create(
    { ...sampleExpense, date: '2027-02-03', amountCents: 1000 },
    today,
  );
  await repo.cancel(gone.id);
  await categories.setArchived(archived.id, true);
  const investments = new InvestmentRepository(session);
  const aporte = await investments.contribute(contributionInput, today);
  const redemption = await investments.redeem(redemptionInput(aporte, 25000), today);
  const result = await reports.forPeriod('2027-02-01', '2027-02-10', today, 'day');
  assert.equal(result.categories.length, 1);
  assert.equal(result.categories[0].id, archived.id);
  assert.equal(result.categories[0].amountCents, 5000);
  assert.equal(result.flows.consumptionCents, 5000);
  assert.equal(result.flows.incomeCents, 0);
  assert.equal(result.flows.contributionCents, 100000);
  assert.equal(result.flows.redemptionCents, 25000);
  assert.equal(result.cash.closingCents, 120000);
  assert.equal(
    result.paymentMethods.find((item) => item.method === 'boleto').consumptionCents,
    5000,
  );
  assert.equal(
    result.paymentMethods.find((item) => item.method === 'cash').contributionCents,
    100000,
  );
  assert.equal(
    result.series.find((item) => item.from === '2027-02-05').flows.redemptionCents,
    25000,
  );
  await investments.cancelRedemption(redemption.id, redemption.version);
  const corrected = await reports.forPeriod('2027-02-01', '2027-02-10', today);
  assert.equal(corrected.flows.redemptionCents, 0);
  assert.equal(corrected.cash.closingCents, 95000);
  assert.deepEqual(corrected.categories, result.categories);
});

test('C33 período civil sem ciclo configurado, validação de futuro e clipe sem criar lançamentos', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const today = '2027-02-05';
  const reports = new FinancialReportRepository(session);
  assert.equal(await reports.forCycle(today, today), null);
  await assert.rejects(reports.forPeriod('2027-02-01', today, today, 'cycle'), /Configure/);
  await assert.rejects(reports.forPeriod('2027-02-06', '2027-02-10', today), /futuro/);
  await assert.rejects(reports.forPeriod('2027-02-02', '2027-02-01', today), /inicial/);
  const clipped = await reports.forPeriod('2027-02-04', '2027-03-01', today, 'day');
  assert.equal(clipped.period.truncated, true);
  assert.deepEqual(
    clipped.series.map((item) => item.from),
    ['2027-02-04', '2027-02-05'],
  );
  assert.equal(clipped.cash.closingCents, null);
  assert.equal(clipped.forecast, null);
  await new CycleRuleRepository(session).initialize(20);
  await assert.rejects(reports.forCycle('2027-02-20', today), /futuro/);
  assert.equal(await count(db, 'income'), 0);
  assert.equal(await count(db, 'expenses'), 0);
});

test('C35 exporta banco inicializado completo, inclusive tabelas vazias, sem gravar', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await db.execAsync('PRAGMA query_only=ON');
  const backup = await new BackupRepository(session).create(
    '0.1.0',
    new Date('2027-02-10T15:00:00Z'),
  );
  assert.equal(backup.format, 'financeiro-backup');
  assert.equal(backup.formatVersion, 1);
  assert.equal(backup.schemaVersion, 18);
  assert.equal(backup.exportedAt, '2027-02-10T15:00:00.000Z');
  assert.equal(backup.currency, 'BRL');
  assert.equal(Object.keys(backup.tables).length, 18);
  assert.equal(backup.tables.categories.length, 5);
  assert.deepEqual(backup.tables.expenses, []);
  assert.deepEqual(backup.sequences, { investment_allocations: null });
  assert.equal('schema_migrations' in backup.tables, false);
  assert.equal('active_invoice_payments' in backup.tables, false);
  assert.deepEqual(JSON.parse(serializeBackup(backup)), backup);
  assert.equal(await count(db, 'schema_migrations'), 18);
});

async function populatedBackupFixture(t) {
  const {
    db,
    session,
    income,
    settings,
    repo,
    account,
    card,
    fixed,
    occurrences,
    payments,
    purchase,
    options,
  } = await occurrenceFixture(t);
  const today = '2027-02-10';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 400000 }, today);
  await options(true, false, false);
  await settings.saveSalary(
    { amountCents: 300000, receiptDay: 5, autoGenerate: false, accountId: account.id },
    '2027-01-20',
  );
  await new CycleRuleRepository(session).scheduleChange(25, today);
  const entry = await income.create(
    {
      date: '2027-02-01',
      kind: 'extra',
      description: 'Ação çã 📚',
      amountCents: 12345,
      accountId: null,
    },
    today,
  );
  await income.cancel(entry.id);
  await new ExpenseTemplateRepository(session).create(fixedTemplate);
  await fixed.create(monthly, '2027-01-20');
  await occurrences.reconcile(today);
  const expense = await repo.create(
    { ...sampleExpense, name: 'Compra teste', date: today, amountCents: 9876 },
    today,
  );
  await repo.cancel(expense.id);
  const charged = await repo.create(purchase, today);
  const paid = await payments.pay(
    {
      invoiceId: charged.invoiceId,
      accountId: account.id,
      effectiveOn: '2027-01-25',
      expectedCents: purchase.amountCents,
      previousId: null,
    },
    today,
  );
  await payments.undo(charged.invoiceId, paid.id);
  const investments = new InvestmentRepository(session);
  const aporte = await investments.contribute(contributionInput, today);
  const goals = new GoalRepository(session);
  const goal = await goals.create(goalInput);
  const allocations = new AllocationRepository(session);
  const editor = await allocations.editor(aporte.id, today);
  await allocations.replace(aporte.id, today, editor.token, [allocationEntry(goal, 20000)]);
  await investments.redeem(redemptionInput(aporte, 10000), today);
  await new CategoryRepository(session).setArchived(sampleExpense.categoryId, true);
  return { db, session, card, entry, expense, occurrences, payments, account, charged, purchase };
}

test('C35 copia todos os registros, campos, vínculos, históricos e sequência sem alterar o banco', async (t) => {
  const { db, session, card, entry, expense } = await populatedBackupFixture(t);
  const snapshot = async () => {
    const result = {};
    for (const table of BACKUP_TABLES) {
      result[table] = (
        await db.getAllAsync(
          `SELECT * FROM "${table}" ORDER BY "${table === 'settings' ? 'key' : 'id'}"`,
        )
      ).map((row) => ({ ...row }));
    }
    return result;
  };
  const before = await snapshot();
  assert.ok(Object.values(before).every((rows) => rows.length > 0));
  // Include a sequence greater than the largest persisted identifier.
  await db.runAsync("UPDATE sqlite_sequence SET seq=75 WHERE name='investment_allocations'");
  await db.execAsync('PRAGMA query_only=ON');
  const document = await new BackupRepository(session).create('0.1.0');
  assert.deepEqual(document.tables, before);
  assert.deepEqual(document.sequences, { investment_allocations: 75 });
  const parsed = JSON.parse(serializeBackup(document));
  assert.deepEqual(parsed, document);
  assert.equal(parsed.tables.income.find((row) => row.id === entry.id).description, 'Ação çã 📚');
  assert.equal(parsed.tables.income.find((row) => row.id === entry.id).cancelled, 1);
  assert.equal(parsed.tables.expenses.find((row) => row.id === expense.id).cancelled, 1);
  assert.equal(parsed.tables.invoice_payments.length, 2);
  assert.equal(parsed.tables.credit_cards.find((row) => row.id === card.id).color, null);
  assert.deepEqual(await snapshot(), before);
  assert.equal(
    (await db.getFirstAsync("SELECT seq FROM sqlite_sequence WHERE name='investment_allocations'"))
      .seq,
    75,
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
  const actualTables = (
    await db.getAllAsync(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name<>'schema_migrations' ORDER BY name",
    )
  ).map((row) => row.name);
  assert.deepEqual([...BACKUP_TABLES].sort(), actualTables);
  for (const table of BACKUP_TABLES) {
    const columns = (await db.getAllAsync(`PRAGMA table_info("${table}")`)).map((row) => row.name);
    assert.deepEqual(Object.keys(BACKUP_SCHEMA[table]), columns);
  }
});

test('C35 snapshot de leitura permanece consistente durante escrita de outra conexão e libera a fila', async (t) => {
  const connect = fixture(t);
  const first = connect();
  await initializeDatabase(first);
  const session = new DatabaseSession(first);
  const second = connect();
  await initializeDatabase(second);
  await put(first, 'antes', '1');
  let continueRead;
  let started;
  const entered = new Promise((resolve) => {
    started = resolve;
  });
  const resume = new Promise((resolve) => {
    continueRead = resolve;
  });
  const reading = session.readSnapshot(async (db) => {
    assert.equal(await count(db, 'settings'), 1);
    started();
    await resume;
    return count(db, 'settings');
  });
  await entered;
  await put(second, 'depois', '2');
  const queued = session.transaction((db) => put(db, 'fila', '3'));
  continueRead();
  assert.equal(await reading, 1);
  await queued;
  assert.equal(await count(first, 'settings'), 3);
  await assert.rejects(
    session.readSnapshot(async () => {
      throw new Error('falha de leitura');
    }),
    /falha de leitura/,
  );
  assert.equal(await session.read((db) => count(db, 'settings')), 3);
});

test('C35 recusa mudança de esquema mesmo em tabela vazia e recupera leitura após a falha', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const backup = new BackupRepository(session);
  await db.execAsync('CREATE TABLE unknown_data (id INTEGER PRIMARY KEY)');
  await assert.rejects(backup.create('0.1.0'), /Tabelas do banco incompatíveis/);
  await db.execAsync('DROP TABLE unknown_data');
  await db.execAsync('ALTER TABLE accounts ADD COLUMN extra TEXT');
  await assert.rejects(backup.create('0.1.0'), /Colunas do banco incompatíveis/);
  assert.equal(await session.read((db) => count(db, 'accounts')), 0);
});

test('C35 recusa histórico de migração incompatível ou valor inteiro sem precisão', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const backup = new BackupRepository(session);
  await db.runAsync("UPDATE schema_migrations SET name='incompatível' WHERE version=18");
  await assert.rejects(backup.create('0.1.0'), /Histórico de migrações incompatível/);
  await db.runAsync("UPDATE schema_migrations SET name='investment_allocations' WHERE version=18");
  await db.execAsync(
    'INSERT INTO financial_cycle_rules (id,start_day) VALUES (9007199254740992,20)',
  );
  await assert.rejects(backup.create('0.1.0'));
  assert.equal(await session.read((db) => count(db, 'financial_cycle_rules')), 1);
});

const prepareText = (text) => prepareRestore(text, async () => open(':memory:'));
const contents = ({ tables, sequences }) => ({ tables, sequences });

test('C36 restaura todos os dados e sequências, com cópia prévia e proteções originais', async (t) => {
  const source = await populatedBackupFixture(t);
  await source.db.runAsync("UPDATE sqlite_sequence SET seq=75 WHERE name='investment_allocations'");
  const document = await new BackupRepository(source.session).create('0.1.0');
  const prepared = await prepareText(serializeBackup(document));
  assert.equal(prepared.summary.total, Object.values(document.tables).flat().length);
  const db = fixture(t)();
  await initializeDatabase(db);
  await put(db, 'original', 'dados que serão substituídos');
  const session = new DatabaseSession(db);
  const backup = new BackupRepository(session);
  const before = await backup.create('0.1.0');
  const triggers = await db.getAllAsync(
    "SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name",
  );
  let saved;
  await new RestoreRepository(session).restore(prepared, '0.1.0', async (snapshot) => {
    saved = snapshot;
    assert.equal(await count(db, 'expenses'), 0);
  });
  assert.deepEqual(contents(saved), contents(before));
  assert.deepEqual(contents(await backup.create('0.1.0')), contents(document));
  assert.deepEqual(
    await db.getAllAsync("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name"),
    triggers,
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
  assert.equal(await count(db, 'schema_migrations'), 18);
  await assert.rejects(db.execAsync('DELETE FROM invoice_payments'));
});

test('C36 falha ao salvar segurança ou inserir um registro sem substituir dados', async (t) => {
  const source = await populatedBackupFixture(t);
  const prepared = await prepareText(
    serializeBackup(await new BackupRepository(source.session).create('0.1.0')),
  );
  const db = fixture(t)();
  await initializeDatabase(db);
  await put(db, 'original', '1');
  let inject = false;
  const session = new DatabaseSession({
    ...db,
    async runAsync(sql, ...params) {
      if (inject && sql.startsWith('INSERT INTO "expenses"')) throw new Error('falha de escrita');
      return db.runAsync(sql, ...params);
    },
  });
  const backup = new BackupRepository(session);
  const repository = new RestoreRepository(session);
  const before = await backup.create('0.1.0');
  const triggers = await db.getAllAsync(
    "SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name",
  );
  await assert.rejects(
    repository.restore(prepared, '0.1.0', async () => {
      throw new Error('falha no arquivo');
    }),
    /falha no arquivo/,
  );
  assert.deepEqual(contents(await backup.create('0.1.0')), contents(before));
  let saved;
  inject = true;
  await assert.rejects(
    repository.restore(prepared, '0.1.0', async (snapshot) => {
      saved = snapshot;
    }),
    /falha de escrita/,
  );
  inject = false;
  assert.deepEqual(contents(saved), contents(before));
  assert.deepEqual(contents(await backup.create('0.1.0')), contents(before));
  assert.deepEqual(
    await db.getAllAsync("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name"),
    triggers,
  );
  await repository.restore(prepared, '0.1.0', async () => {});
  assert.deepEqual(contents(await backup.create('0.1.0')), contents(prepared.document));
});

test('C36 valida vínculos, restrições, históricos e valores no SQLite isolado', async (t) => {
  const source = await populatedBackupFixture(t);
  const original = await new BackupRepository(source.session).create('0.1.0');
  const mutations = [
    (doc) => {
      doc.tables.expenses[0].category_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    },
    (doc) => {
      doc.tables.expenses[0].amount_cents = -1;
    },
    (doc) => {
      doc.tables.invoice_payments.find((row) => row.action === 'undo').amount_cents += 1;
    },
    (doc) => {
      doc.tables.investment_allocations[0].amount_cents = 999999999;
    },
    (doc) => {
      doc.sequences.investment_allocations = 0;
    },
    (doc) => {
      doc.tables.credit_cards[0].name_key = 'inconsistente';
    },
  ];
  for (const mutate of mutations) {
    const copy = JSON.parse(serializeBackup(original));
    mutate(copy);
    await assert.rejects(prepareText(JSON.stringify(copy)), { name: 'BackupValidationError' });
  }
  assert.deepEqual(
    contents(await new BackupRepository(source.session).create('0.1.0')),
    contents(original),
  );
});

test('C36 aceita backups com pagamentos ativos e cobrança fixa quitada', async (t) => {
  const source = await populatedBackupFixture(t);
  const today = '2027-02-10';
  await new CategoryRepository(source.session).setArchived(sampleExpense.categoryId, false);
  const item = (await source.occurrences.listForCycle(today, today)).items[0];
  assert.ok(item);
  await source.occurrences.pay(item, today, today);
  await source.payments.pay(
    {
      invoiceId: source.charged.invoiceId,
      accountId: source.account.id,
      effectiveOn: '2027-01-25',
      expectedCents: source.purchase.amountCents,
      previousId: (await source.payments.history(source.charged.invoiceId))[0].id,
    },
    today,
  );
  const doc = await new BackupRepository(source.session).create('0.1.0');
  const prepared = await prepareText(serializeBackup(doc));
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  await new RestoreRepository(session).restore(prepared, '0.1.0', async () => {});
  assert.deepEqual(contents(await new BackupRepository(session).create('0.1.0')), contents(doc));
});

test('C36 restaura banco sem movimentações e limpa a sequência quando não inicializada', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const document = await new BackupRepository(new DatabaseSession(db)).create('0.1.0');
  const source = await populatedBackupFixture(t);
  await new RestoreRepository(source.session).restore(
    await prepareText(serializeBackup(document)),
    '0.1.0',
    async () => {},
  );
  assert.deepEqual(
    contents(await new BackupRepository(source.session).create('0.1.0')),
    contents(document),
  );
});

test('C38 primeiro acesso não grava dados financeiros, conclui uma vez e persiste após reabrir', async (t) => {
  const connect = fixture(t);
  const db = connect();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const first = new FirstAccessRepository(session);
  assert.equal(await first.needsWelcome(), true);
  const before = await new BackupRepository(session).create('0.1.0');
  await Promise.all([first.complete(), first.complete()]);
  const after = await new BackupRepository(session).create('0.1.0');
  assert.equal(after.tables.settings.length, 1);
  assert.equal(after.tables.settings[0].key, 'first_access_completed');
  assert.equal(after.tables.settings[0].value, '1');
  for (const table of BACKUP_TABLES)
    if (table !== 'settings') assert.deepEqual(after.tables[table], before.tables[table]);
  await session.close();
  const reopened = connect();
  await initializeDatabase(reopened);
  assert.equal(
    await new FirstAccessRepository(new DatabaseSession(reopened)).needsWelcome(),
    false,
  );
});

test('C38 preserva usuários anteriores, inclusive somente categoria personalizada ou ciclo', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const first = new FirstAccessRepository(session);
  await new CycleRuleRepository(session).initialize(20);
  assert.equal(await first.needsWelcome(), false);
  const before = await new BackupRepository(session).create('0.1.0');
  await first.complete();
  assert.deepEqual(contents(await new BackupRepository(session).create('0.1.0')), contents(before));
  const other = fixture(t)();
  await initializeDatabase(other);
  const otherSession = new DatabaseSession(other);
  await new CategoryRepository(otherSession).setArchived(sampleExpense.categoryId, true);
  assert.equal(await new FirstAccessRepository(otherSession).needsWelcome(), false);
  const third = fixture(t)();
  await initializeDatabase(third);
  const thirdSession = new DatabaseSession(third);
  await put(third, 'preferencia', '1');
  assert.equal(await new FirstAccessRepository(thirdSession).needsWelcome(), false);
});

test('C38 retorno após restauração distingue backup configurado e backup inicial', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const first = new FirstAccessRepository(session);
  const backup = new BackupRepository(session);
  const empty = await backup.create('0.1.0');
  await first.complete();
  const completed = await backup.create('0.1.0');
  await new RestoreRepository(session).restore(
    await prepareText(serializeBackup(empty)),
    '0.1.0',
    async () => {},
  );
  assert.equal(await first.needsWelcome(), true);
  await new RestoreRepository(session).restore(
    await prepareText(serializeBackup(completed)),
    '0.1.0',
    async () => {},
  );
  assert.equal(await first.needsWelcome(), false);
});

test('C39 navegação pula meses vazios, ignora cancelados e inclui abertura em relatórios', async (t) => {
  const { session, repo } = await expenseFixture(t);
  const today = '2027-09-25';
  const income = new IncomeRepository(session);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 0 }, today);
  await repo.create({ ...sampleExpense, date: '2027-03-21' }, today);
  const cancelled = await repo.create({ ...sampleExpense, date: '2027-07-22' }, today);
  await repo.cancel(cancelled.id);
  await repo.create({ ...sampleExpense, date: today }, today);
  const cycle = (await repo.listForCycle('2027-03-21')).cycle;
  const nav = await cycleNeighbors(session, 'report', cycle, today);
  assert.deepEqual({ ...nav }, { previous: '2027-01-20', next: today, present: 1 });
  assert.equal((await cycleNeighbors(session, 'expenses', cycle, today)).previous, null);
  const report = await new FinancialReportRepository(session).forPeriod(
    '2027-01-20',
    today,
    today,
    'cycle',
  );
  assert.deepEqual(
    report.series.map((s) => s.from),
    ['2027-01-20', '2027-03-20', '2027-09-20'],
  );
  assert.equal(report.series.at(-1).cash.closingCents, report.cash.closingCents);
});
test('C39 previsão salta até o primeiro vencimento e não cria cobranças', async (t) => {
  const { session, repo, fixed, db } = await occurrenceFixture(t);
  const today = '2027-02-20';
  const cycle = (await repo.listForCycle(today)).cycle;
  const rec = await fixed.create(
    { ...monthly, startDate: '2027-08-22', endDate: '2027-09-06' },
    today,
  );
  assert.equal((await cycleNeighbors(session, 'fixed', cycle, today, [rec])).next, '2027-09-05');
  assert.equal(await count(db, 'fixed_expense_occurrences'), 0);
});
test('C39 aporte simplificado cria categoria na mesma transação e lança uma única saída', async (t) => {
  const { session, db } = await expenseFixture(t);
  const investments = new InvestmentRepository(session);
  const draft = {
    name: 'Aplicação',
    date: '21/03/2027',
    amount: '88,90',
    accountId: null,
    paymentMethod: null,
    categoryId: null,
    description: '',
  };
  const today = '2027-04-01';
  const before = await count(db, 'categories');
  await assert.rejects(investments.contributeCash({ ...draft, amount: '0' }, today));
  assert.equal(await count(db, 'categories'), before);
  const first = await investments.contributeCash(draft, today);
  assert.equal(first.paymentMethod, 'cash');
  assert.equal(first.amountCents, 8890);
  assert.equal(first.kind, 'investment');
  assert.equal(await count(db, 'expenses'), 1);
  const second = await investments.contributeCash(draft, today);
  assert.equal(first.categoryId, second.categoryId);
});
test('C39 ativar faturas em configurações inclui cartões antigos sem duplicação', async (t) => {
  const { session, payments } = await paymentFixture(t, false);
  const settings = new FinancialSettingsRepository(session);
  const prefs = (await settings.load()).automations;
  assert.equal(prefs.autoPayInvoices, false);
  await settings.saveAutomations({ ...prefs, autoPayInvoices: true });
  assert.equal(await payments.reconcile('2027-01-25'), 1);
  assert.equal(await payments.reconcile('2027-01-25'), 0);
});
test('C39 fixo automático não paga meses vencidos antes do cadastro', async (t) => {
  const { fixed, occurrences } = await occurrenceFixture(t);
  await fixed.create({ ...monthly, autoPay: true }, '2027-02-09');
  assert.equal((await occurrences.reconcile('2027-03-05')).posted, 1);
  assert.equal(
    (await occurrences.listForCycle('2027-02-05', '2027-03-05')).items[0].state,
    'pending',
  );
});

test('C40 total comprometido inclui fixos pendentes e pagos sem duplicar faturas', async (t) => {
  const { session, income, fixed, occurrences, repo, card, account, payments, options } =
    await occurrenceFixture(t);
  const today = '2027-02-05';
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 300000 }, today);
  await options(true, false);
  await fixed.create(monthly, '2027-01-20');
  await fixed.create(
    { ...monthly, name: 'Internet', billingDay: 10, amountCents: 5000 },
    '2027-01-20',
  );
  await fixed.create(
    { ...monthly, name: 'Assinatura', paymentMethod: 'credit', cardId: card.id, amountCents: 2000 },
    '2027-01-20',
  );
  await occurrences.reconcile(today);
  await repo.create({ ...sampleExpense, date: today, amountCents: 3000 }, today);
  const ordinary = await repo.create(
    { ...sampleExpense, date: today, amountCents: 4000, paymentMethod: 'credit', cardId: card.id },
    today,
  );
  const dashboard = new FinancialSummaryRepository(session);
  const reportRepo = new FinancialReportRepository(session);
  const before = await dashboard.dashboard(today);
  assert.deepEqual(before.spending, { totalSpentCents: 20000, fixedCents: 17000 });
  assert.equal(before.current.budget.availableCashCents, 282000);
  const items = (await occurrences.listForCycle(today, today)).items;
  await occurrences.pay(
    items.find((i) => i.name === 'Academia'),
    today,
    today,
  );
  await occurrences.pay(
    items.find((i) => i.name === 'Assinatura'),
    today,
    today,
  );
  const after = await dashboard.dashboard(today);
  assert.deepEqual(after.spending, before.spending);
  assert.equal(after.current.budget.availableCashCents, 282000);
  const report = await reportRepo.forCycle(today, today);
  assert.deepEqual(report.spending, after.spending);
  assert.equal(report.availableCents, after.current.budget.availableCashCents);
  assert.equal(report.upcomingFixedCents, 5000);
  assert.equal(
    report.series.reduce((s, p) => s + p.totalSpentCents, 0),
    15000,
  );
  assert.equal(report.series.at(-1).availableCents, 282000);
  await payments.pay(
    {
      invoiceId: ordinary.invoiceId,
      accountId: account.id,
      effectiveOn: '2027-02-25',
      expectedCents: 6000,
      previousId: null,
    },
    '2027-02-25',
  );
  const later = await reportRepo.forPeriod('2027-01-20', '2027-02-25', '2027-02-25', 'day');
  assert.deepEqual(later.spending, { totalSpentCents: 24000, fixedCents: 17000 });
  assert.equal(later.series.at(-1).totalSpentCents, 4000);
});

test('C40 salário legado manual passa a ser automático sem fabricar competências antigas', async (t) => {
  const { db, income, settings } = await occurrenceFixture(t);
  await income.saveOpening({ startDate: '2027-01-20', amountCents: 0 }, '2027-02-06');
  await settings.saveSalary(
    { amountCents: 200000, receiptDay: 5, autoGenerate: false },
    '2027-01-20',
  );
  assert.equal(await income.reconcileSalary('2027-02-06'), 0);
  assert.equal(
    (
      await db.getFirstAsync(
        "SELECT auto_generate FROM salary_settings WHERE effective_from='2027-02-06'",
      )
    ).auto_generate,
    1,
  );
  assert.equal(await income.reconcileSalary('2027-03-05'), 1);
  assert.equal(await income.reconcileSalary('2027-03-05'), 0);
  assert.equal(await count(db, 'income'), 1);
});

test('C40 verificações sem alterações não notificam; alteração de reserva e mudança de dia notificam', async (t) => {
  const { session, fixed, options } = await occurrenceFixture(t);
  const today = '2027-02-05';
  await options(true, false);
  await fixed.create(monthly, '2027-01-20');
  const service = getAutomationService(session);
  const reports = [];
  const unsubscribe = service.subscribe((report) => reports.push(report));
  await service.reconcile(today);
  await service.reconcile(today);
  assert.equal(reports.length, 1);
  await options(false, false);
  const changed = await service.reconcile(today);
  assert.equal(changed.status, 'success');
  assert.ok(changed.updated > 0);
  assert.equal(reports.length, 2);
  await service.reconcile(today);
  assert.equal(reports.length, 2);
  await service.reconcile('2027-02-06');
  assert.equal(reports.length, 3);
  unsubscribe();
});

test('C44 restaura backup completo 0.1.0 na 1.0.0 e mantém esquema, vínculos e sequências', async (t) => {
  const source = await populatedBackupFixture(t);
  await source.db.runAsync("UPDATE sqlite_sequence SET seq=75 WHERE name='investment_allocations'");
  const legacy = await new BackupRepository(source.session).create('0.1.0');
  assert.equal(legacy.schemaVersion, 18);
  assert.equal(legacy.formatVersion, 1);
  const db = fixture(t)();
  await initializeDatabase(db);
  const session = new DatabaseSession(db);
  const backup = new BackupRepository(session);
  const before = await backup.create('1.0.0');
  let safety;
  const prepared = await prepareText(serializeBackup(legacy));
  await new RestoreRepository(session).restore(prepared, '1.0.0', async (snapshot) => {
    safety = snapshot;
  });
  assert.equal(safety.appVersion, '1.0.0');
  assert.deepEqual(contents(safety), contents(before));
  const after = await backup.create('1.0.0');
  assert.equal(after.appVersion, '1.0.0');
  assert.equal(after.schemaVersion, 18);
  assert.deepEqual(contents(after), contents(legacy));
  assert.equal(await new FirstAccessRepository(session).needsWelcome(), false);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
  assert.equal(await count(db, 'schema_migrations'), 18);
});
