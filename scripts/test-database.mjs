import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { DatabaseSession, initializeDatabase, MIGRATIONS } from '../src/core/database/database.ts';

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

const secondMigration = {
  version: 2,
  name: 'test_only',
  statements: [
    'CREATE TABLE test_parent (id INTEGER PRIMARY KEY)',
    'CREATE TABLE test_child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES test_parent(id))',
  ],
};

test('cria banco vazio, registra versão 1 e habilita WAL e chaves estrangeiras', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  assert.equal(await count(db, 'settings'), 0);
  assert.equal(await count(db, 'schema_migrations'), 1);
  assert.equal((await db.getFirstAsync('SELECT version FROM schema_migrations')).version, 1);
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
  assert.equal(await count(second, 'schema_migrations'), 1);
  assert.equal(
    (await second.getFirstAsync('SELECT value FROM settings WHERE key = ?', 'example')).value,
    'value',
  );
});

test('migração incremental preserva registros existentes e mantém integridade referencial', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db);
  await put(db, 'example', 'value');
  await initializeDatabase(db, [...MIGRATIONS, secondMigration]);
  assert.equal(await count(db, 'schema_migrations'), 2);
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
        version: 2,
        name: 'broken',
        statements: ['CREATE TABLE partial (id INTEGER PRIMARY KEY)', 'INVALID SQL'],
      },
    ]),
  );
  assert.equal(await count(db, 'schema_migrations'), 1);
  assert.equal(await count(db, 'settings'), 1);
  assert.equal(
    await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'partial'"),
    null,
  );
});

test('impede abertura de banco com versão mais nova', async (t) => {
  const db = fixture(t)();
  await initializeDatabase(db, [...MIGRATIONS, secondMigration]);
  await assert.rejects(initializeDatabase(db), /Histórico de migrações incompatível/);
  assert.equal(await count(db, 'schema_migrations'), 2);
});

test('rejeita sequência de migração com lacuna', async (t) => {
  const db = fixture(t)();
  await assert.rejects(
    initializeDatabase(db, [{ ...secondMigration, version: 3 }]),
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
