import { IncomeRepository } from '../../src/features/income/infrastructure/income-repository';
import { FirstAccessRepository } from '../../src/features/first-access/infrastructure/first-access-repository';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import type { DatabaseSession } from '../../src/core/database/database';
import { getAutomationService } from '../../src/features/automations/infrastructure/financial-automation-service';
import { Alert, Linking } from 'react-native';

import RootLayout from '../../src/app/_layout';
import BackupRoute from '../../src/app/backup';
import RestoreRoute from '../../src/app/restaurar-backup';
import { pickAndPrepareRestore } from '../../src/features/backups/infrastructure/restore-files';
import { RestoreRepository } from '../../src/features/backups/infrastructure/restore-repository';
import { createBackupDocument, type BackupTables } from '../../src/features/backups/domain/backup';
import { BACKUP_TABLES } from '../../src/features/backups/domain/backup-schema';
import { BackupValidationError, summarizeBackup } from '../../src/features/backups/domain/restore';
import type { Directory } from 'expo-file-system';
import {
  pickBackupFolder,
  writeBackupToFolder,
  saveBackupToFolder,
  shareBackupFile,
} from '../../src/features/backups/infrastructure/backup-files';
import TabLayout from '../../src/app/(tabs)/_layout';
import HomeRoute from '../../src/app/(tabs)/index';
import ExpensesRoute from '../../src/app/(tabs)/gastos';
import FixedExpensesRoute from '../../src/app/(tabs)/gastos-fixos';
import FixedEditorRoute from '../../src/app/fixo-formulario';
import FixedOccurrenceRoute from '../../src/app/fixo-cobranca';
import { FixedExpenseRepository } from '../../src/features/fixed-expenses/infrastructure/fixed-expense-repository';
import { FixedOccurrenceRepository } from '../../src/features/fixed-expenses/infrastructure/fixed-occurrence-repository';
import { type FixedExpenseRevision } from '../../src/features/fixed-expenses/domain/fixed-expense';
import {
  summarizeOccurrences,
  type FixedOccurrence,
} from '../../src/features/fixed-expenses/domain/fixed-occurrence';
import CreditRoute from '../../src/app/(tabs)/credito';
import InvestmentsRoute from '../../src/app/(tabs)/investimentos';
import RedemptionRoute from '../../src/app/resgate-formulario';
import GoalEditorRoute from '../../src/app/meta-formulario';
import AllocationRoute from '../../src/app/alocacao-formulario';
import { AllocationRepository } from '../../src/features/investments/infrastructure/allocation-repository';
import type {
  AllocationEditorData,
  InvestmentAllocation,
} from '../../src/features/investments/domain/investment-allocation';
import { GoalRepository } from '../../src/features/investments/infrastructure/goal-repository';
import type { InvestmentGoal } from '../../src/features/investments/domain/investment-goal';
import { InvestmentRepository } from '../../src/features/investments/infrastructure/investment-repository';
import type { Redemption } from '../../src/features/investments/domain/investment';
import SettingsRoute from '../../src/app/configuracoes';
import CategoriesRoute from '../../src/app/categorias';
import AccountsRoute from '../../src/app/contas';
import IncomeRoute from '../../src/app/entradas';
import ReportsRoute from '../../src/app/relatorios';
import {
  FinancialReportRepository,
  type FinancialReport,
} from '../../src/features/reports/infrastructure/financial-report-repository';
import {
  reportPeriod,
  reportBuckets,
  type ReportGrouping,
  type ReportCash,
} from '../../src/features/reports/domain/financial-report';
import { PAYMENT_METHODS } from '../../src/features/expenses/domain/expense';
import * as dates from '../../src/core/dates/dates';
import ExpenseDetailsRoute from '../../src/app/gasto-detalhes';
import ExpenseEditorRoute from '../../src/app/gasto-formulario';
import TemplatesRoute from '../../src/app/gastos-rapidos';
import TemplateEditorRoute from '../../src/app/gasto-modelo-formulario';
import InvoiceRoute from '../../src/app/fatura';
import CardsRoute from '../../src/app/cartoes';
import CardEditorRoute from '../../src/app/cartao-formulario';
import { CreditInvoiceRepository } from '../../src/features/credit-invoices/infrastructure/credit-invoice-repository';
import { resolveCreditCycle } from '../../src/features/credit-invoices/domain/credit-cycle';
import type { CreditCard } from '../../src/features/credit-cards/domain/credit-card';
import { CreditLimitRepository } from '../../src/features/credit-cards/infrastructure/credit-limit-repository';
import { creditLimit } from '../../src/features/credit-cards/domain/credit-limit';
import { CreditCardRepository } from '../../src/features/credit-cards/infrastructure/credit-card-repository';
import QuickExpenseRoute from '../../src/app/gasto-rapido';
import { ExpenseTemplateRepository } from '../../src/features/expense-templates/infrastructure/expense-template-repository';
import type { ExpenseTemplate } from '../../src/features/expense-templates/domain/expense-template';
import { ExpenseRepository } from '../../src/features/expenses/infrastructure/expense-repository';
import { CycleRuleRepository } from '../../src/features/financial-cycles/infrastructure/cycle-rule-repository';
import { CategoryRepository } from '../../src/features/categories/infrastructure/category-repository';
import { AccountRepository } from '../../src/features/accounts/infrastructure/account-repository';
import { formatBRL } from '../../src/core/money/money';
import type { Expense } from '../../src/features/expenses/domain/expense';
import appConfig from '../../app.json';
import { FinancialSettingsRepository } from '../../src/features/settings/infrastructure/financial-settings-repository';
import { resolveFinancialCycle } from '../../src/features/financial-cycles/domain/financial-cycle';
import { addDays, todayLocal } from '../../src/core/dates/dates';

import {
  FinancialSummaryRepository,
  type DashboardSnapshot,
} from '../../src/features/financial-summary/infrastructure/financial-summary-repository';
import { calculateFinancialSummary } from '../../src/features/financial-summary/domain/financial-summary';
import { calculateCycleCarryover } from '../../src/core/money/cycle-carryover';
import { summarizeMovements } from '../../src/core/money/financial-movements';
import { summarizeInvestments } from '../../src/features/investments/domain/investment';
jest.mock('../../src/features/financial-cycles/infrastructure/cycle-navigation', () => ({
  cycleNeighbors: async (
    _db: unknown,
    scope: string,
    cycle: { start: string; endExclusive: string },
    today: string,
  ) => ({
    previous: jest.requireActual('../../src/core/dates/dates').addDays(cycle.start, -1),
    next: scope === 'fixed' || cycle.endExclusive <= today ? cycle.endExclusive : null,
    present: 1,
  }),
}));

jest.mock(
  '../../src/features/financial-summary/infrastructure/financial-summary-repository',
  () => ({
    FinancialSummaryRepository: class {
      async dashboard(): Promise<DashboardSnapshot | null> {
        return null;
      }
    },
  }),
);

jest.mock('../../src/features/reports/infrastructure/financial-report-repository', () => ({
  FinancialReportRepository: class {
    async forCycle(): Promise<FinancialReport | null> {
      return null;
    }
    async forPeriod(): Promise<FinancialReport> {
      throw new Error('Relatório não configurado.');
    }
  },
}));

// Navigation is tested independently from the native SQLite bridge.
// Actual SQL is tested separately by scripts/test-database.mjs.
jest.mock('../../src/features/first-access/infrastructure/first-access-repository', () => ({
  FirstAccessRepository: class {
    async needsWelcome() {
      return false;
    }
    async complete() {}
  },
}));
jest.mock('../../src/core/database/DatabaseProvider', () => ({
  DatabaseProvider: ({ children }: { children: ReactNode }) => children,
  useDatabase: () => null,
  useRestoreRefresh: () => jest.fn(),
}));

jest.mock('../../src/features/automations/infrastructure/financial-automation-service', () => {
  const service = {
    latest: null,
    subscribe: jest.fn(() => () => undefined),
    reconcile: jest.fn(async () => ({
      status: 'success',
      today: '2027-02-05',
      salariesCreated: 0,
      created: 0,
      posted: 0,
      invoicesPaid: 0,
      warnings: [],
    })),
  };
  return {
    getAutomationService: () => service,
    automationFailure: (report: { status?: string } | null) =>
      report?.status === 'error'
        ? 'Não foi possível conferir as automações financeiras. Tente novamente.'
        : '',
  };
});

jest.mock('../../src/features/settings/infrastructure/financial-settings-repository', () => ({
  FinancialSettingsRepository: class {
    async load() {
      return {
        cycleRules: [],
        salaryRules: [],
        automations: {
          autoPayInvoices: true,
          reserveFixedExpenses: true,
          autoPayFixedExpenses: false,
        },
      };
    }
    async saveCycle(day: number) {
      return [{ startDay: day, effectiveFrom: null }];
    }
    async saveAutomations(input: unknown) {
      return input;
    }
  },
}));

jest.mock('../../src/features/categories/infrastructure/category-repository', () => ({
  CategoryRepository: class {
    async list() {
      return [{ id: '1', name: 'Alimentação', archived: false }];
    }
    async create(name: string) {
      return { id: '2', name, archived: false };
    }
    async rename(id: string, name: string) {
      return { id, name, archived: false };
    }
    async setArchived(id: string, archived: boolean) {
      return { id, name: 'Alimentação', archived };
    }
  },
}));

jest.mock('../../src/features/accounts/infrastructure/account-repository', () => ({
  AccountRepository: class {
    async list() {
      return [];
    }
    async create(name: string) {
      return { id: 'account-1', name, archived: false };
    }
  },
}));

jest.mock('../../src/features/credit-cards/infrastructure/credit-card-repository', () => ({
  CreditCardRepository: class {
    async list() {
      return [];
    }
    async get() {
      throw new Error('Mock de cartão não configurado.');
    }
    async create() {
      throw new Error('Mock de criação não configurado.');
    }
    async edit() {
      throw new Error('Mock de edição não configurado.');
    }
    async setArchived() {
      throw new Error('Mock de arquivamento não configurado.');
    }
  },
}));
jest.mock('../../src/features/credit-cards/infrastructure/credit-limit-repository', () => ({
  CreditLimitRepository: class {
    async list() {
      return [];
    }
  },
}));
jest.mock('../../src/features/credit-invoices/infrastructure/invoice-payment-repository', () => ({
  InvoicePaymentRepository: class {
    subscribe() {
      return () => undefined;
    }
    async history() {
      return [];
    }
    async reconcile() {
      return 0;
    }
    async reconcileScheduled() {
      return { created: 0, posted: 0, warnings: [], invoicesPaid: 0 };
    }
    async cashAfterPayments() {
      return null;
    }
  },
}));
jest.mock('../../src/features/credit-invoices/infrastructure/credit-invoice-repository', () => ({
  CreditInvoiceRepository: class {
    async summaries() {
      return [];
    }
    async details() {
      throw new Error('Fatura não configurada.');
    }
    async list() {
      return [];
    }
    async get() {
      throw new Error('Mock de fatura não configurado.');
    }
  },
}));
jest.mock('../../src/features/income/infrastructure/income-repository', () => ({
  IncomeRepository: class {
    async reconcileSalary() {
      return 0;
    }
    async list() {
      return [];
    }
    async opening() {
      return null;
    }
  },
}));
jest.mock('../../src/features/financial-cycles/infrastructure/cycle-rule-repository', () => ({
  CycleRuleRepository: class {
    async list() {
      return [];
    }
  },
}));

jest.mock(
  '../../src/features/expense-templates/infrastructure/expense-template-repository',
  () => ({
    ExpenseTemplateRepository: class {
      async list() {
        return [];
      }
      async get() {
        throw new Error('Mock de modelo não configurado.');
      }
      async create() {
        throw new Error('Mock de criação não configurado.');
      }
      async edit() {
        throw new Error('Mock de edição não configurado.');
      }
      async remove() {
        throw new Error('Mock de exclusão não configurado.');
      }
      async duplicate() {
        throw new Error('Mock de duplicação não configurado.');
      }
      async move() {
        throw new Error('Mock de ordenação não configurado.');
      }
      async setFavorite() {
        throw new Error('Mock de favorito não configurado.');
      }
    },
  }),
);
jest.mock('../../src/features/expenses/infrastructure/expense-repository', () => ({
  ExpenseRepository: class {
    async listForCycle() {
      throw new Error('Mock de ciclo não configurado.');
    }
    async create() {
      throw new Error('Mock de criação não configurado.');
    }
    async createFromTemplate() {
      throw new Error('Mock de gasto rápido não configurado.');
    }
    async get() {
      throw new Error('Mock de detalhes não configurado.');
    }
    async cycleFor() {
      throw new Error('Mock de ciclo não configurado.');
    }
    async edit() {
      throw new Error('Mock de edição não configurado.');
    }
    async cancel() {
      throw new Error('Mock de exclusão não configurado.');
    }
  },
}));

jest.mock('../../src/features/backups/infrastructure/backup-files', () => ({
  pickBackupFolder: jest.fn(async () => ({})),
  writeBackupToFolder: jest.fn(async () => 'backup.txt'),
  saveBackupToFolder: jest.fn(async () => ({
    status: 'saved',
    fileName: 'financeiro_backup_test.txt',
  })),
  shareBackupFile: jest.fn(async () => ({
    status: 'shared',
    fileName: 'financeiro_backup_test.txt',
  })),
  IncompleteBackupError: class extends Error {},
}));

jest.mock('../../src/features/backups/infrastructure/restore-files', () => ({
  pickAndPrepareRestore: jest.fn(),
}));
jest.mock('../../src/features/backups/infrastructure/restore-repository', () => ({
  RestoreRepository: class {
    async restore() {
      throw new Error('Restauração não configurada.');
    }
  },
}));

const routes = {
  _layout: RootLayout,
  '(tabs)/_layout': TabLayout,
  '(tabs)/index': HomeRoute,
  '(tabs)/gastos': ExpensesRoute,
  '(tabs)/gastos-fixos': FixedExpensesRoute,
  '(tabs)/credito': CreditRoute,
  '(tabs)/investimentos': InvestmentsRoute,
  configuracoes: SettingsRoute,
  backup: BackupRoute,
  'restaurar-backup': RestoreRoute,
  categorias: CategoriesRoute,
  contas: AccountsRoute,
  cartoes: CardsRoute,
  fatura: InvoiceRoute,
  'cartao-formulario': CardEditorRoute,
  entradas: IncomeRoute,
  relatorios: ReportsRoute,
  'gasto-detalhes': ExpenseDetailsRoute,
  'fixo-formulario': FixedEditorRoute,
  'fixo-cobranca': FixedOccurrenceRoute,
  'resgate-formulario': RedemptionRoute,
  'meta-formulario': GoalEditorRoute,
  'alocacao-formulario': AllocationRoute,
  'gasto-formulario': ExpenseEditorRoute,
  'gastos-rapidos': TemplatesRoute,
  'gasto-modelo-formulario': TemplateEditorRoute,
  'gasto-rapido': QuickExpenseRoute,
};

describe('Navegação principal', () => {
  it('deve iniciar o aplicativo na Home', async () => {
    await renderRouter(routes);
    expect(screen).toHavePathname('/');
    expect(screen.getByText('Financeiro')).toBeOnTheScreen();
    expect(screen.getByText('Visão geral')).toBeOnTheScreen();
  });

  it('deve apresentar as cinco abas principais', async () => {
    await renderRouter(routes);
    expect(screen.getByTestId('tab-home')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-gastos')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-gastos-fixos')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-credito')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-investimentos')).toBeOnTheScreen();
  });

  it.each([
    ['tab-gastos', '/gastos'],
    ['tab-gastos-fixos', '/gastos-fixos'],
    ['tab-credito', '/credito'],
    ['tab-investimentos', '/investimentos'],
  ])('deve navegar corretamente pela aba %s', async (tabId, pathname) => {
    await renderRouter(routes);
    await fireEvent.press(screen.getByTestId(tabId));
    await waitFor(() => {
      expect(screen).toHavePathname(pathname);
    });
  });

  it('deve abrir as configurações e retornar à Home', async () => {
    await renderRouter(routes);
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir configurações' }));
    await waitFor(() => {
      expect(screen).toHavePathname('/configuracoes');
    });
    expect(screen.getByText('Feito por Wendel Costa')).toBeOnTheScreen();
    expect(screen.getByText('Financeiro © 2026')).toBeOnTheScreen();
    expect(screen.getByText(`Versão ${appConfig.expo.version}`)).toBeOnTheScreen();
    await testRouter.back();
    expect(screen).toHavePathname('/');
    expect(screen.getByText('Visão geral')).toBeOnTheScreen();
  });
});

describe('Configurações financeiras', () => {
  it('permite salvar o primeiro ciclo e exibe confirmação', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const input = await screen.findByLabelText('Dia de início do ciclo');
    await fireEvent.changeText(input, '15');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar ciclo' }));
    expect(await screen.findByText('Ciclo financeiro salvo.')).toBeOnTheScreen();
    expect(screen.getByText(/^Ciclo atual:/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salvar ciclo' })).toBeNull();
  });

  it('permite editar uma alteração de ciclo ainda pendente', async () => {
    const initial = [{ startDay: 20, effectiveFrom: null }];
    const boundary = resolveFinancialCycle(todayLocal(), initial).endExclusive;
    const rules = [...initial, { startDay: 5, effectiveFrom: boundary }];
    jest.spyOn(FinancialSettingsRepository.prototype, 'load').mockResolvedValueOnce({
      cycleRules: rules,
      salaryRules: [],
      automations: {
        autoPayInvoices: true,
        reserveFixedExpenses: true,
        autoPayFixedExpenses: false,
      },
    });
    const save = jest
      .spyOn(FinancialSettingsRepository.prototype, 'saveCycle')
      .mockResolvedValueOnce([...initial, { startDay: 10, effectiveFrom: boundary }]);
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const input = await screen.findByLabelText('Dia de início do ciclo');
    expect(input).toBeEnabled();
    await fireEvent.changeText(input, '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar ciclo' }));
    expect(await screen.findByText('Ciclo financeiro salvo.')).toBeOnTheScreen();
    expect(save).toHaveBeenCalledWith(10, todayLocal());
    expect(screen.getByText(/Mudança para o dia 10 programada/)).toBeOnTheScreen();
  });

  it('rejeita dia inválido antes de salvar', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const input = await screen.findByLabelText('Dia de início do ciclo');
    await fireEvent.changeText(input, '32');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar ciclo' }));
    expect(
      await screen.findByText('O dia de início do ciclo deve ser um inteiro de 1 a 31.'),
    ).toBeOnTheScreen();
  });
});

describe('Gerenciamento de categorias', () => {
  it('abre categorias a partir das configurações', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    await fireEvent.press(screen.getByRole('button', { name: 'Gerenciar categorias' }));
    await waitFor(() => expect(screen).toHavePathname('/categorias'));
    expect(await screen.findByText('Alimentação')).toBeOnTheScreen();
  });

  it('cria categoria e atualiza a lista', async () => {
    await renderRouter(routes, { initialUrl: '/categorias' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Nova categoria' }));
    const input = await screen.findByLabelText('Nome da categoria');
    await fireEvent.changeText(input, 'Faculdade');
    await fireEvent.press(screen.getByRole('button', { name: 'Criar categoria' }));
    expect(await screen.findByText('Categoria criada.')).toBeOnTheScreen();
    expect(screen.getByText('Faculdade')).toBeOnTheScreen();
  });

  it('arquiva categoria e disponibiliza reativação', async () => {
    await renderRouter(routes, { initialUrl: '/categorias' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Arquivar Alimentação' }));
    expect(await screen.findByText('Categoria arquivada.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Reativar Alimentação' })).toBeOnTheScreen();
  });
});

describe('Interface compacta', () => {
  it('exibe o formulário de criação somente após solicitação e fecha ao cancelar', async () => {
    await renderRouter(routes, { initialUrl: '/categorias' });
    const create = await screen.findByRole('button', { name: 'Nova categoria' });
    expect(screen.queryByLabelText('Nome da categoria')).toBeNull();
    await fireEvent.press(create);
    expect(screen.getByLabelText('Nome da categoria')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Nome da categoria')).toBeNull();
  });

  it('substitui a linha da categoria pelo editor e salva o novo nome', async () => {
    await renderRouter(routes, { initialUrl: '/categorias' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar Alimentação' }));
    expect(screen.queryByText('Alimentação')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Nome da categoria'), 'Mercado');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Mercado')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Nome da categoria')).toBeNull();
  });

  it('oculta os botões de salvar sem alterações e ao desfazer uma mudança', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const input = await screen.findByLabelText('Dia de início do ciclo');
    expect(screen.queryByRole('button', { name: 'Salvar ciclo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar salário' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar automações' })).toBeNull();
    await fireEvent.changeText(input, '20');
    expect(screen.getByRole('button', { name: 'Salvar ciclo' })).toBeOnTheScreen();
    await fireEvent.changeText(input, '');
    expect(screen.queryByRole('button', { name: 'Salvar ciclo' })).toBeNull();
  });

  it('exibe salvar automações somente enquanto houver alterações', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const toggle = await screen.findByLabelText('Considerar gastos fixos na virada do ciclo');
    await fireEvent(toggle, 'valueChange', false);
    expect(screen.getByRole('button', { name: 'Salvar automações' })).toBeOnTheScreen();
    await fireEvent(toggle, 'valueChange', true);
    expect(screen.queryByRole('button', { name: 'Salvar automações' })).toBeNull();
    await fireEvent(toggle, 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar automações' }));
    expect(await screen.findByText('Automações salvas.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salvar automações' })).toBeNull();
  });

  it('abre contas vazias e cria uma conta sob demanda', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    await fireEvent.press(screen.getByRole('button', { name: 'Contas e bancos' }));
    await waitFor(() => expect(screen).toHavePathname('/contas'));
    expect(await screen.findByText('Ativas (0)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Nova conta' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da conta'), 'Banco exemplo');
    await fireEvent.press(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Banco exemplo')).toBeOnTheScreen();
  });
});

describe('Entradas', () => {
  it('abre entradas pela Home e mantém histórico inicialmente vazio', async () => {
    await renderRouter(routes);
    await fireEvent.press(screen.getByRole('button', { name: '+ Registrar entrada' }));
    await waitFor(() => expect(screen).toHavePathname('/entradas'));
    expect(await screen.findByText('Nenhuma entrada.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '+ Nova entrada' }));
    expect(screen.getByLabelText('Valor (R$)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Valor (R$)')).toBeNull();
  });
});

const expenseCategory = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Alimentação',
  archived: false,
};
const expenseAccount = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Banco exemplo',
  archived: false,
};
const expenseRules = [{ startDay: 20, effectiveFrom: null }];
const exampleExpense = (): Expense => ({
  id: 'expense-1',
  date: todayLocal(),
  name: 'Mercado',
  categoryId: expenseCategory.id,
  accountId: null,
  paymentMethod: 'cash',
  amountCents: 1250,
  description: 'Compras da semana',
  kind: 'expense',
  origin: 'manual',
  cancelled: false,
  createdAt: '2026-01-01T12:00:00Z',
  updatedAt: '2026-01-01T12:00:00Z',
});
function mockExpenseCycle(expenses: Expense[] = []) {
  const cycle = resolveFinancialCycle(todayLocal(), expenseRules);
  jest.spyOn(CycleRuleRepository.prototype, 'list').mockResolvedValue(expenseRules);
  jest.spyOn(CategoryRepository.prototype, 'list').mockResolvedValue([expenseCategory]);
  jest.spyOn(AccountRepository.prototype, 'list').mockResolvedValue([]);
  const list = jest.spyOn(ExpenseRepository.prototype, 'listForCycle').mockResolvedValue({
    cycle,
    expenses,
    totalCents: expenses.reduce((total, e) => total + e.amountCents, 0),
  });
  return { cycle, list };
}
describe('Cadastro e listagem de gastos', () => {
  it('orienta configurar o ciclo se ainda não existe regra', async () => {
    await renderRouter(routes, { initialUrl: '/gastos' });
    expect(await screen.findByRole('button', { name: 'Configurar ciclo' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+ Novo gasto' })).toBeNull();
  });
  it('abre e cancela o cadastro sem registrar gasto', async () => {
    mockExpenseCycle();
    const create = jest.spyOn(ExpenseRepository.prototype, 'create');
    await renderRouter(routes, { initialUrl: '/gastos' });
    expect(await screen.findByText('Nenhum gasto neste ciclo.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '+ Novo gasto' }));
    expect(await screen.findByLabelText('Nome do gasto')).toBeOnTheScreen();
    expect(screen).toHavePathname('/gasto-formulario');
    expect(screen.queryByText('Total do ciclo')).toBeNull();
    for (const name of ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto']) {
      expect(screen.getByRole('button', { name, selected: false })).toBeOnTheScreen();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen).toHavePathname('/gastos'));
    expect(screen.queryByLabelText('Nome do gasto')).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
  it('salva gasto em dinheiro sem conta e atualiza o total', async () => {
    const { cycle, list } = mockExpenseCycle();
    const expense = exampleExpense();
    const create = jest
      .spyOn(ExpenseRepository.prototype, 'create')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [expense], totalCents: expense.amountCents });
        return expense;
      });
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo gasto' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome do gasto'), 'Mercado');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '12,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Categoria' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Alimentação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dinheiro' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('button', { name: 'Detalhes de Mercado' })).toBeOnTheScreen();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Mercado',
        amountCents: 1250,
        paymentMethod: 'cash',
        accountId: null,
      }),
      todayLocal(),
    );
    expect(screen.getAllByText(formatBRL(1250)).length).toBe(2);
  });
  it('cria categoria e conta no formulário e seleciona os itens novos', async () => {
    mockExpenseCycle();
    const category = {
      ...expenseCategory,
      id: '00000000-0000-4000-8000-000000000003',
      name: 'Faculdade',
    };
    jest.spyOn(CategoryRepository.prototype, 'create').mockResolvedValue(category);
    jest.spyOn(AccountRepository.prototype, 'create').mockResolvedValue(expenseAccount);
    const create = jest.spyOn(ExpenseRepository.prototype, 'create').mockResolvedValue({
      ...exampleExpense(),
      categoryId: category.id,
      accountId: expenseAccount.id,
      paymentMethod: 'pix',
    });
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo gasto' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome do gasto'), 'Mercado');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '12,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Categoria' }));
    await fireEvent.press(screen.getByRole('button', { name: '+ Nova categoria' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da categoria'), 'Faculdade');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar categoria' }));
    expect(await screen.findByText('Faculdade')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Pix' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Conta' }));
    await fireEvent.press(screen.getByRole('button', { name: '+ Nova conta' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da conta'), 'Banco exemplo');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar conta' }));
    expect(await screen.findByText('Banco exemplo')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryId: category.id,
          accountId: expenseAccount.id,
          paymentMethod: 'pix',
        }),
        todayLocal(),
      ),
    );
  });
  it('navega para detalhes e recupera a descrição e a origem', async () => {
    const expense = exampleExpense();
    const { cycle } = mockExpenseCycle([expense]);
    jest.spyOn(ExpenseRepository.prototype, 'get').mockResolvedValue(expense);
    jest.spyOn(ExpenseRepository.prototype, 'cycleFor').mockResolvedValue(cycle);
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Detalhes de Mercado' }));
    await waitFor(() => expect(screen).toHavePathname('/gasto-detalhes'));
    expect(await screen.findByText('Compras da semana')).toBeOnTheScreen();
    expect(screen.getByText('Manual')).toBeOnTheScreen();
    expect(screen.getByText('Sem conta')).toBeOnTheScreen();
  });
});

describe('Edição, exclusão e filtros de gastos', () => {
  it('protege o cadastro preenchido ao cancelar ou voltar, e permite descartar', async () => {
    mockExpenseCycle();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const create = jest.spyOn(ExpenseRepository.prototype, 'create');
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo gasto' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome do gasto'), 'Rascunho');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Gasto não concluído',
        'Deseja sair sem salvar?',
        expect.any(Array),
        expect.any(Object),
      ),
    );
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Continuar')
        ?.onPress?.();
    });
    expect(screen.getByDisplayValue('Rascunho')).toBeOnTheScreen();
    alert.mockClear();
    await testRouter.back();
    await waitFor(() => expect(alert).toHaveBeenCalled());
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Sair')
        ?.onPress?.();
    });
    await waitFor(() => expect(screen).toHavePathname('/gastos'));
    expect(create).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('edita gasto com formulário preenchido e recarrega os detalhes', async () => {
    const expense = exampleExpense();
    const { cycle, list } = mockExpenseCycle([expense]);
    const get = jest.spyOn(ExpenseRepository.prototype, 'get').mockResolvedValue(expense);
    jest.spyOn(ExpenseRepository.prototype, 'cycleFor').mockResolvedValue(cycle);
    const edit = jest.spyOn(ExpenseRepository.prototype, 'edit').mockImplementation(async () => {
      const updated = { ...expense, name: 'Mercado atualizado', amountCents: 1500 };
      get.mockResolvedValue(updated);
      list.mockResolvedValue({ cycle, expenses: [updated], totalCents: 1500 });
      return updated;
    });
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Detalhes de Mercado' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar' }));
    const input = await screen.findByLabelText('Nome do gasto');
    expect(screen.getByDisplayValue('Mercado')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('12,50')).toBeOnTheScreen();
    await fireEvent.changeText(input, 'Mercado atualizado');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '15,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/gasto-detalhes'));
    expect(await screen.findByText('Mercado atualizado')).toBeOnTheScreen();
    expect(edit).toHaveBeenCalledWith(
      expense.id,
      expect.objectContaining({ name: 'Mercado atualizado', amountCents: 1500 }),
      todayLocal(),
    );
    await testRouter.back();
    expect(
      await screen.findByRole('button', { name: 'Detalhes de Mercado atualizado' }),
    ).toBeOnTheScreen();
  });

  it('exclui somente após confirmar e atualiza o histórico', async () => {
    const expense = exampleExpense();
    const { cycle, list } = mockExpenseCycle([expense]);
    jest.spyOn(ExpenseRepository.prototype, 'get').mockResolvedValue(expense);
    jest.spyOn(ExpenseRepository.prototype, 'cycleFor').mockResolvedValue(cycle);
    const cancel = jest
      .spyOn(ExpenseRepository.prototype, 'cancel')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [], totalCents: 0 });
      });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Detalhes de Mercado' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Excluir' }));
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Cancelar')
        ?.onPress?.();
    });
    expect(cancel).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir' }));
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Excluir')
        ?.onPress?.();
    });
    expect(await screen.findByText('Nenhum gasto neste ciclo.')).toBeOnTheScreen();
    expect(cancel).toHaveBeenCalledWith(expense.id);
    alert.mockRestore();
  });

  it('busca sem acentos e mantém o total integral do ciclo', async () => {
    mockExpenseCycle([
      exampleExpense(),
      {
        ...exampleExpense(),
        id: 'expense-2',
        name: 'Farmácia',
        categoryId: 'other-category',
        amountCents: 750,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/gastos' });
    expect(await screen.findByRole('button', { name: 'Detalhes de Mercado' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Buscar gastos'), 'farmacia');
    expect(screen.queryByRole('button', { name: 'Detalhes de Mercado' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Detalhes de Farmácia' })).toBeOnTheScreen();
    expect(screen.getByText('1 de 2 gastos')).toBeOnTheScreen();
    expect(screen.getByText(formatBRL(2000))).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByRole('button', { name: 'Detalhes de Mercado' })).toBeOnTheScreen();
  });
  it('aplica filtros de categoria e pagamento no mesmo ciclo', async () => {
    mockExpenseCycle([
      exampleExpense(),
      {
        ...exampleExpense(),
        id: 'expense-2',
        name: 'Transporte',
        paymentMethod: 'pix',
        accountId: expenseAccount.id,
        categoryId: 'other-category',
        amountCents: 750,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Filtros' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Filtrar categoria' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Alimentação' }));
    expect(screen.getByRole('button', { name: 'Detalhes de Mercado' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Detalhes de Transporte' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Filtrar pagamento' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Pix' }));
    expect(screen.getByText('Nenhum gasto encontrado.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByRole('button', { name: 'Detalhes de Transporte' })).toBeOnTheScreen();
  });
});

const quickModel: ExpenseTemplate = {
  id: 'template-1',
  name: 'Almoço',
  amount: { mode: 'fixed', value: 2000 },
  category: { mode: 'fixed', value: expenseCategory.id },
  payment: { mode: 'fixed', value: 'cash' },
  account: { mode: 'fixed', value: null },
  description: { mode: 'fixed', value: '' },
  dateMode: 'today',
  favorite: true,
  card: { mode: 'variable', value: null },
  position: 0,
  createdAt: '',
  updatedAt: '',
};
describe('Gastos rápidos', () => {
  it('mantém favoritos em rolagem horizontal e não inclui modelos desfavoritados', async () => {
    mockExpenseCycle();
    const favorites = Array.from({ length: 6 }, (_, i) => ({
      ...quickModel,
      id: 'favorite-' + i,
      name: 'Atalho ' + i,
      position: i,
    }));
    jest
      .spyOn(ExpenseTemplateRepository.prototype, 'list')
      .mockResolvedValue([
        ...favorites,
        { ...quickModel, id: 'hidden', name: 'Oculto', favorite: false },
      ]);
    await renderRouter(routes, { initialUrl: '/gastos' });
    const scroll = await screen.findByTestId('quick-favorites-scroll');
    expect(scroll).toHaveProp('horizontal', true);
    expect(screen.getByRole('button', { name: 'Registrar Atalho 5' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Registrar Oculto' })).toBeNull();
  });
  it('registra em um toque, impede toque repetido e oferece desfazer', async () => {
    const { cycle, list } = mockExpenseCycle();
    jest.spyOn(ExpenseTemplateRepository.prototype, 'list').mockResolvedValue([quickModel]);
    const expense = {
      ...exampleExpense(),
      id: 'quick-1',
      name: 'Almoço',
      origin: 'template' as const,
      amountCents: 2000,
    };
    const create = jest
      .spyOn(ExpenseRepository.prototype, 'createFromTemplate')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [expense], totalCents: 2000 });
        return expense;
      });
    const cancel = jest
      .spyOn(ExpenseRepository.prototype, 'cancel')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [], totalCents: 0 });
      });
    await renderRouter(routes, { initialUrl: '/gastos' });
    const first = await screen.findByRole('button', { name: 'Registrar Almoço' });
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    await fireEvent.press(first);
    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar Almoço' }));
    expect(create).toHaveBeenCalledTimes(1);
    clock.mockRestore();
    expect(screen).toHavePathname('/gastos');
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('quick-1'));
    expect(await screen.findByText('Nenhum gasto neste ciclo.')).toBeOnTheScreen();
  });
  it('abre apenas valor variável e registra ao salvar', async () => {
    const { cycle, list } = mockExpenseCycle();
    const model: ExpenseTemplate = { ...quickModel, amount: { mode: 'variable', value: null } };
    jest.spyOn(ExpenseTemplateRepository.prototype, 'list').mockResolvedValue([model]);
    jest.spyOn(ExpenseTemplateRepository.prototype, 'get').mockResolvedValue(model);
    const expense = {
      ...exampleExpense(),
      name: 'Almoço',
      origin: 'template' as const,
      amountCents: 750,
    };
    const create = jest
      .spyOn(ExpenseRepository.prototype, 'createFromTemplate')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [expense], totalCents: 750 });
        return expense;
      });
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar Almoço' }));
    const amount = await screen.findByLabelText('Valor (R$)');
    expect(screen).toHavePathname('/gasto-rapido');
    expect(screen.queryByLabelText('Nome do gasto')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Categoria' })).toBeNull();
    expect(create).not.toHaveBeenCalled();
    await fireEvent.changeText(amount, '7,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/gastos');
    expect(create).toHaveBeenCalledWith(
      model.id,
      expect.objectContaining({ amount: '7,50' }),
      todayLocal(),
    );
  });
  it('abre gerenciamento e cria modelo a partir de gasto existente', async () => {
    const expense = exampleExpense();
    const { cycle } = mockExpenseCycle([expense]);
    jest.spyOn(ExpenseRepository.prototype, 'get').mockResolvedValue(expense);
    jest.spyOn(ExpenseRepository.prototype, 'cycleFor').mockResolvedValue(cycle);
    const create = jest
      .spyOn(ExpenseTemplateRepository.prototype, 'create')
      .mockResolvedValue(quickModel);
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Detalhes de Mercado' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Criar modelo' }));
    expect(await screen.findByLabelText('Nome do gasto')).toBeOnTheScreen();
    expect(screen.getAllByDisplayValue('Mercado').length).toBe(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Mercado',
          amount: { mode: 'fixed', value: 1250 },
          favorite: false,
        }),
      ),
    );
    await waitFor(() => expect(screen).toHavePathname('/gasto-detalhes'));
    await testRouter.back();
    await fireEvent.press(await screen.findByRole('button', { name: 'Modelos de gastos rápidos' }));
    expect(await screen.findByRole('button', { name: '+ Novo modelo' })).toBeOnTheScreen();
  });
  it('exibe retorno ao ciclo atual somente quando está em outro ciclo', async () => {
    const { cycle, list } = mockExpenseCycle();
    const previousDate = addDays(cycle.start, -1);
    const previous = resolveFinancialCycle(previousDate, expenseRules);
    list.mockImplementation(async (date) => ({
      cycle: date === previousDate ? previous : cycle,
      expenses: [],
      totalCents: 0,
    }));
    await renderRouter(routes, { initialUrl: '/gastos' });
    await screen.findByText('Total do ciclo');
    expect(screen.queryByRole('button', { name: 'Voltar ao ciclo atual' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ciclo anterior' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Voltar ao ciclo atual' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(todayLocal()));
    expect(screen.queryByRole('button', { name: 'Voltar ao ciclo atual' })).toBeNull();
  });
});

describe('Cartões de crédito', () => {
  it('abre o cadastro a partir da aba Crédito e salva cartão com contas vinculadas', async () => {
    const account = {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Banco Teste',
      archived: false,
    };
    jest.spyOn(AccountRepository.prototype, 'list').mockResolvedValue([account]);
    const create = jest
      .spyOn(CreditCardRepository.prototype, 'create')
      .mockImplementation(async (input) => ({
        ...input,
        id: 'card-1',
        archived: false,
        createdAt: '',
        updatedAt: '',
      }));
    await renderRouter(routes, { initialUrl: '/credito' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo cartão' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome do cartão'), 'Meu cartão');
    await fireEvent.changeText(screen.getByLabelText('Limite total (R$)'), '1.250,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Conta vinculada' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Banco Teste' }));
    await fireEvent.changeText(screen.getByLabelText('Fechamento'), '20');
    await fireEvent.changeText(screen.getByLabelText('Vencimento'), '28');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Meu cartão',
          limitCents: 125000,
          accountId: account.id,
          paymentAccountId: account.id,
          closingDay: 20,
          dueDay: 28,
        }),
      ),
    );
    await waitFor(() => expect(screen).toHavePathname('/credito'));
  });
});

describe('Ordenação dos gastos rápidos', () => {
  it('mostra setas apenas no modelo tocado, permite reordenar e recolher', async () => {
    const second = { ...quickModel, id: 'template-2', name: 'Café', position: 1, favorite: false };
    const list = jest
      .spyOn(ExpenseTemplateRepository.prototype, 'list')
      .mockResolvedValue([quickModel, second]);
    const move = jest
      .spyOn(ExpenseTemplateRepository.prototype, 'move')
      .mockImplementation(async () => {
        list.mockResolvedValue([second, quickModel]);
      });
    await renderRouter(routes, { initialUrl: '/gastos-rapidos' });
    const first = await screen.findByRole('button', { name: 'Ordenar Almoço' });
    expect(screen.queryByRole('button', { name: 'Subir Almoço' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Descer Café' })).toBeNull();
    await fireEvent(first, 'longPress');
    expect(screen.getByRole('button', { name: 'Subir Almoço' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Descer Almoço' }));
    await waitFor(() => expect(move).toHaveBeenCalledWith(quickModel.id, 1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Descer Almoço' })).toBeDisabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ordenar Café' }));
    expect(screen.queryByRole('button', { name: 'Descer Almoço' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Descer Café' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ordenar Café' }));
    expect(screen.queryByRole('button', { name: 'Descer Café' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ordenar Café' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ocultar ordenação de Café' }));
    expect(screen.queryByRole('button', { name: 'Descer Café' })).toBeNull();
  });
});

const testCard: CreditCard = {
  id: '00000000-0000-4000-8000-000000000050',
  name: 'Cartão Teste',
  accountId: expenseAccount.id,
  paymentAccountId: expenseAccount.id,
  limitCents: 100000,
  closingDay: 20,
  dueDay: 25,
  closingInclusive: true,
  autoPay: false,
  color: null,
  archived: false,
  createdAt: '',
  updatedAt: '',
};

describe('Compras e faturas de crédito', () => {
  it('seleciona cartão em vez de conta e registra compra com referência ao cartão', async () => {
    const { cycle, list } = mockExpenseCycle();
    jest.spyOn(CreditCardRepository.prototype, 'list').mockResolvedValue([testCard]);
    const expense = {
      ...exampleExpense(),
      paymentMethod: 'credit' as const,
      cardId: testCard.id,
      invoiceId: 'invoice-1',
      accountId: testCard.accountId,
    };
    const create = jest
      .spyOn(ExpenseRepository.prototype, 'create')
      .mockImplementation(async () => {
        list.mockResolvedValue({ cycle, expenses: [], totalCents: 0 });
        return expense;
      });
    await renderRouter(routes, { initialUrl: '/gastos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo gasto' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome do gasto'), 'Mercado');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '12,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Categoria' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Alimentação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Crédito' }));
    expect(screen.queryByRole('button', { name: 'Conta' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cartão' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cartão Teste' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ paymentMethod: 'credit', cardId: testCard.id, accountId: null }),
        todayLocal(),
      ),
    );
    expect(await screen.findByText('Nenhum gasto neste ciclo.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Detalhes de Mercado' })).toBeNull();
    expect(await screen.findByText(/registrado em Crédito/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar confirmação' }));
  });
  it('abre a fatura, exibe uma única compra e volta para a aba Crédito', async () => {
    jest.spyOn(CreditCardRepository.prototype, 'list').mockResolvedValue([testCard]);
    jest
      .spyOn(CreditLimitRepository.prototype, 'list')
      .mockResolvedValue([creditLimit(testCard.id, 100000, 2500)]);
    const cycle = resolveCreditCycle('2027-01-10', testCard);
    const detail = {
      ...cycle,
      id: 'invoice-1',
      cardId: testCard.id,
      paidOn: null,
      totalCents: 1250,
      purchases: [
        {
          id: 'expense-1',
          name: 'Mercado',
          date: '2027-01-10',
          categoryId: expenseCategory.id,
          amountCents: 1250,
        },
      ],
    };
    jest.spyOn(CreditCardRepository.prototype, 'get').mockResolvedValue(testCard);
    jest.spyOn(CreditInvoiceRepository.prototype, 'summaries').mockResolvedValue([detail]);
    jest.spyOn(CreditInvoiceRepository.prototype, 'details').mockResolvedValue(detail);
    await renderRouter(routes, { initialUrl: '/credito' });
    const invoice = await screen.findByRole('button', { name: 'Fatura Cartão Teste 20/01/2027' });
    expect(screen.getByText('R$ 12,50')).toBeOnTheScreen();
    expect(screen.getByText('R$ 25,00')).toBeOnTheScreen();
    expect(screen.getByText('R$ 975,00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Detalhes de Mercado' })).toBeNull();
    await fireEvent.press(invoice);
    expect(await screen.findByRole('button', { name: 'Detalhes de Mercado' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/fatura');
    expect(await screen.findByRole('button', { name: 'Registrar pagamento' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Detalhes de Mercado' })).toHaveLength(1);
    await testRouter.back();
    await waitFor(() => expect(screen).toHavePathname('/credito'));
    expect(
      await screen.findByRole('button', { name: 'Fatura Cartão Teste 20/01/2027' }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Detalhes de Mercado' })).toBeNull();
  });
  it('C31 reconciliação sem alterações preserva formulário aberto de pagamento', async () => {
    const cycle = resolveCreditCycle('2027-01-10', testCard);
    const detail = {
      ...cycle,
      id: 'invoice-1',
      cardId: testCard.id,
      paidOn: null,
      totalCents: 1250,
      purchases: [],
    };
    jest.spyOn(CreditCardRepository.prototype, 'get').mockResolvedValue(testCard);
    const read = jest.spyOn(CreditInvoiceRepository.prototype, 'details').mockResolvedValue(detail);
    const service = getAutomationService(null as unknown as DatabaseSession);
    await renderRouter(routes, { initialUrl: '/fatura?id=invoice-1' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar pagamento' }));
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeOnTheScreen();
    const listener = jest.mocked(service.subscribe).mock.calls.at(-1)?.[0];
    expect(listener).toBeDefined();
    await act(async () => {
      listener?.({
        status: 'success',
        today: todayLocal(),
        salariesCreated: 0,
        created: 0,
        posted: 0,
        invoicesPaid: 0,
        warnings: [],
      });
    });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeOnTheScreen();
  });
  it('C31 falha nas automações não oculta fatura e permite nova tentativa', async () => {
    const cycle = resolveCreditCycle('2027-01-10', testCard);
    jest.spyOn(CreditCardRepository.prototype, 'get').mockResolvedValue(testCard);
    jest.spyOn(CreditInvoiceRepository.prototype, 'details').mockResolvedValue({
      ...cycle,
      id: 'invoice-1',
      cardId: testCard.id,
      paidOn: null,
      totalCents: 1250,
      purchases: [],
    });
    const service = getAutomationService(null as unknown as DatabaseSession);
    jest.mocked(service.reconcile).mockResolvedValueOnce({ status: 'error', today: todayLocal() });
    await renderRouter(routes, { initialUrl: '/fatura?id=invoice-1' });
    expect(
      await screen.findByText(/Não foi possível conferir as automações financeiras/),
    ).toBeOnTheScreen();
    expect(screen.getByText('R$ 12,50')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() =>
      expect(screen.queryByText(/Não foi possível conferir as automações financeiras/)).toBeNull(),
    );
    expect(screen.getByText('R$ 12,50')).toBeOnTheScreen();
  });
});

describe('Visão consolidada do crédito', () => {
  const second = { ...testCard, id: 'card-b', name: 'Cartão B', limitCents: 200000 };
  function setup() {
    jest.spyOn(CreditCardRepository.prototype, 'list').mockResolvedValue([testCard, second]);
    jest
      .spyOn(CreditLimitRepository.prototype, 'list')
      .mockResolvedValue([
        creditLimit(testCard.id, 100000, 2000),
        creditLimit(second.id, 200000, 5000),
      ]);
    jest.spyOn(CycleRuleRepository.prototype, 'list').mockResolvedValue(expenseRules);
    const today = todayLocal();
    const old = {
      ...resolveCreditCycle(addDays(today, -90), testCard),
      cardId: testCard.id,
      id: 'old',
      totalCents: 2000,
      paidOn: null,
    };
    const open = {
      ...resolveCreditCycle(today, second),
      cardId: second.id,
      id: 'open',
      totalCents: 5000,
      paidOn: null,
    };
    const paid = {
      ...resolveCreditCycle(addDays(today, -140), second),
      cardId: second.id,
      id: 'paid',
      totalCents: 8500,
      paidOn: addDays(today, -100),
    };
    const list = jest
      .spyOn(CreditInvoiceRepository.prototype, 'summaries')
      .mockResolvedValue([old, open, paid]);
    return { list, paid };
  }
  it('alterna o limite, a previsão e a situação sem trazer compras de outros cartões', async () => {
    setup();
    await renderRouter(routes, { initialUrl: '/credito' });
    expect(await screen.findByText('R$ 2.930,00')).toBeOnTheScreen();
    expect(screen.getByText('R$ 3.000,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Faturas por ciclo' }));
    expect(screen.getByText('Total futuro')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Faturas por ciclo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por situação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Vencidas' }));
    expect(screen.getByText('Vencida')).toBeOnTheScreen();
    expect(screen.queryByText('Aberta')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cartão B' }));
    expect(screen.getByText('R$ 1.950,00')).toBeOnTheScreen();
    expect(screen.getByText('Aberta')).toBeOnTheScreen();
    expect(screen.queryByText('Vencida')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Pagas' }));
    expect(screen.getByText('R$ 85,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cartão Teste' }));
    expect(screen.getByText('Nenhuma fatura paga.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Todos' }));
    expect(screen.getByText('R$ 2.930,00')).toBeOnTheScreen();
  });
  it('preserva o cartão e a seleção de pagas ao voltar dos detalhes', async () => {
    const { paid } = setup();
    jest
      .spyOn(CreditInvoiceRepository.prototype, 'details')
      .mockResolvedValue({ ...paid, purchases: [] });
    jest.spyOn(CreditCardRepository.prototype, 'get').mockResolvedValue(second);
    await renderRouter(routes, { initialUrl: '/credito' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Cartão B' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Pagas' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Fatura Cartão B / }));
    expect(await screen.findByText(/Ciclo do pagamento/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Registrar pagamento' })).toBeNull();
    await testRouter.back();
    expect(
      await screen.findByRole('button', { name: 'Cartão B', selected: true }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Pagas', selected: true })).toBeOnTheScreen();
    expect(screen.getByText('R$ 85,00')).toBeOnTheScreen();
  });
  it('permite repetir a consulta depois de um erro e abrir o gerenciamento', async () => {
    const { list } = setup();
    list.mockRejectedValueOnce(new Error('Erro ao consultar faturas.'));
    await renderRouter(routes, { initialUrl: '/credito' });
    expect(await screen.findByText('Erro ao consultar faturas.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Gerenciar cartões' }));
    expect(await screen.findByRole('button', { name: 'Arquivar Cartão B' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/cartoes');
  });
});

const fixedId = '00000000-0000-4000-8000-000000000011';
function fixedExample(): FixedExpenseRevision {
  return {
    id: fixedId,
    revisionId: 1,
    effectiveFrom: todayLocal(),
    createdAt: '',
    recordedAt: '',
    state: 'active',
    name: 'Internet',
    amountCents: 10000,
    categoryId: expenseCategory.id,
    paymentMethod: 'cash',
    accountId: null,
    cardId: null,
    billingDay: 5,
    startDate: todayLocal(),
    endDate: null,
    notes: '',
    autoPay: false,
  };
}
function occurrenceExample(): FixedOccurrence {
  const today = todayLocal();
  const cycle = resolveFinancialCycle(today, [{ startDay: 20, effectiveFrom: null }]);
  return {
    id: 1,
    version: 2,
    fixedExpenseId: fixedId,
    revisionId: 1,
    month: today.slice(0, 7),
    dueDate: today,
    cycleStart: cycle.start,
    amountCents: 10000,
    reservedCents: 10000,
    name: 'Internet',
    categoryId: expenseCategory.id,
    paymentMethod: 'cash',
    accountId: null,
    cardId: null,
    notes: '',
    state: 'pending',
    autoPay: false,
    manualOnly: false,
    adjusted: false,
    reserveEnabled: true,
    expenseId: null,
    invoiceId: null,
    action: null,
    paidOn: null,
    warning: null,
  };
}
function mockFixedCycle(items: FixedOccurrence[] = [], recurring: FixedExpenseRevision[] = []) {
  const rules = [{ startDay: 20, effectiveFrom: null }];
  jest.spyOn(FinancialSettingsRepository.prototype, 'load').mockResolvedValue({
    cycleRules: rules,
    salaryRules: [],
    automations: { autoPayInvoices: true, reserveFixedExpenses: true, autoPayFixedExpenses: false },
  });
  jest.spyOn(CycleRuleRepository.prototype, 'list').mockResolvedValue(rules);
  jest.spyOn(CategoryRepository.prototype, 'list').mockResolvedValue([expenseCategory]);
  jest.spyOn(FixedExpenseRepository.prototype, 'list').mockResolvedValue(recurring);
  return jest
    .spyOn(FixedOccurrenceRepository.prototype, 'listForCycle')
    .mockImplementation(async (date, today) => ({
      cycle: resolveFinancialCycle(date, rules),
      items,
      ...summarizeOccurrences(items, today),
    }));
}
describe('C24 Gastos Fixos', () => {
  it('orienta configurar ciclo e não permite cadastro sem configuração', async () => {
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    expect(await screen.findByRole('button', { name: 'Configurar ciclo' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+ Novo fixo' })).toBeNull();
  });
  it('consulta previsão futura e retorna ao ciclo atual sem gravar previsão', async () => {
    const list = mockFixedCycle();
    const preview = jest
      .spyOn(FixedOccurrenceRepository.prototype, 'previewForCycle')
      .mockImplementation(async (date) => ({
        cycle: resolveFinancialCycle(date, [{ startDay: 20, effectiveFrom: null }]),
        charges: [],
        plannedCents: 0,
      }));
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    expect(await screen.findByText('Salário não configurado')).toBeOnTheScreen();
    expect(screen.getByText('Nenhuma cobrança neste filtro.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Próximo ciclo' }));
    expect(await screen.findByText('Previsão do ciclo (sem reservas)')).toBeOnTheScreen();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao ciclo atual' }));
    expect(await screen.findByText('Previsto no ciclo')).toBeOnTheScreen();
  });
  it('cria recorrência em tela própria com forma de pagamento escolhida', async () => {
    mockFixedCycle();
    const create = jest
      .spyOn(FixedExpenseRepository.prototype, 'create')
      .mockResolvedValue(fixedExample());
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo fixo' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Internet');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '100,00');
    await fireEvent.changeText(screen.getByLabelText('Dia de cobrança (1–31)'), '5');
    await fireEvent.press(screen.getByRole('button', { name: 'Categoria' }));
    await fireEvent.press(screen.getByRole('button', { name: expenseCategory.name }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Selecione uma forma de pagamento.')).toBeOnTheScreen();
    expect(create).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Forma de pagamento' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dinheiro' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Internet',
        amountCents: 10000,
        autoPay: false,
        paymentMethod: 'cash',
      }),
      todayLocal(),
      'active',
    );
  });
  it('protege descarte do formulário alterado', async () => {
    mockFixedCycle();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Novo fixo' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Internet');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alert).toHaveBeenCalledWith(
      'Alterações não salvas',
      expect.any(String),
      expect.any(Array),
      expect.any(Object),
    );
    expect(screen).toHavePathname('/fixo-formulario');
  });
  it('edita cadastro sem alterar a cobrança diretamente', async () => {
    const fixed = fixedExample();
    mockFixedCycle([], [fixed]);
    jest.spyOn(FixedExpenseRepository.prototype, 'get').mockResolvedValue(fixed);
    const edit = jest.spyOn(FixedExpenseRepository.prototype, 'edit').mockResolvedValue(fixed);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Recorrência de Internet' }));
    expect(await screen.findByLabelText('Nome')).toHaveProp('value', 'Internet');
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '125,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
    expect(edit).toHaveBeenCalledWith(
      fixed.id,
      expect.objectContaining({ amountCents: 12500 }),
      todayLocal(),
      fixed.revisionId,
      'active',
    );
  });
  it('confirma pagamento com versão e data e retorna à lista', async () => {
    const item = occurrenceExample();
    mockFixedCycle([item], [fixedExample()]);
    jest.spyOn(FixedOccurrenceRepository.prototype, 'get').mockResolvedValue(item);
    const pay = jest
      .spyOn(FixedOccurrenceRepository.prototype, 'pay')
      .mockResolvedValue({ ...item, state: 'paid', paidOn: todayLocal() });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Cobrança de Internet' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar pagamento' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(pay).not.toHaveBeenCalled();
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Confirmar')
        ?.onPress?.();
    });
    await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
    expect(pay).toHaveBeenCalledWith({ id: 1, version: 2 }, todayLocal(), todayLocal());
  });
});

describe('C24 ações da cobrança', () => {
  it.each(['Ajustar cobrança', 'Corrigir registro'] as const)(
    'valida confirmação de %s e encaminha valor em centavos e versão',
    async (action) => {
      const pending = occurrenceExample();
      const item: FixedOccurrence =
        action === 'Corrigir registro'
          ? { ...pending, state: 'paid', paidOn: todayLocal(), reservedCents: 0 }
          : pending;
      mockFixedCycle([item]);
      jest.spyOn(FixedOccurrenceRepository.prototype, 'get').mockResolvedValue(item);
      const adjust = jest
        .spyOn(FixedOccurrenceRepository.prototype, 'adjust')
        .mockResolvedValue(item);
      const correct = jest
        .spyOn(FixedOccurrenceRepository.prototype, 'correct')
        .mockResolvedValue(item);
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderRouter(routes, { initialUrl: '/gastos-fixos' });
      await fireEvent.press(await screen.findByRole('button', { name: 'Cobrança de Internet' }));
      await fireEvent.press(await screen.findByRole('button', { name: action }));
      await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '120,50');
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await act(async () => {
        alert.mock.calls
          .at(-1)?.[2]
          ?.find((button) => button.text === 'Confirmar')
          ?.onPress?.();
      });
      await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
      if (action === 'Ajustar cobrança') {
        expect(adjust).toHaveBeenCalledWith(
          { id: 1, version: 2 },
          12050,
          todayLocal(),
          todayLocal(),
        );
        expect(correct).not.toHaveBeenCalled();
      } else {
        expect(correct).toHaveBeenCalledWith(
          { id: 1, version: 2 },
          todayLocal(),
          12050,
          todayLocal(),
        );
        expect(adjust).not.toHaveBeenCalled();
      }
    },
  );
  it.each(['Cancelar cobrança', 'Desfazer registro'] as const)(
    'exige confirmação para %s',
    async (action) => {
      const pending = occurrenceExample();
      const item: FixedOccurrence =
        action === 'Desfazer registro'
          ? { ...pending, state: 'paid', paidOn: todayLocal(), reservedCents: 0 }
          : pending;
      mockFixedCycle([item]);
      jest.spyOn(FixedOccurrenceRepository.prototype, 'get').mockResolvedValue(item);
      const cancel = jest
        .spyOn(FixedOccurrenceRepository.prototype, 'cancel')
        .mockResolvedValue(item);
      const undo = jest.spyOn(FixedOccurrenceRepository.prototype, 'undo').mockResolvedValue(item);
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await renderRouter(routes, { initialUrl: '/gastos-fixos' });
      await fireEvent.press(await screen.findByRole('button', { name: 'Cobrança de Internet' }));
      await fireEvent.press(await screen.findByRole('button', { name: action }));
      expect(cancel).not.toHaveBeenCalled();
      expect(undo).not.toHaveBeenCalled();
      await act(async () => {
        alert.mock.calls
          .at(-1)?.[2]
          ?.find((button) => button.text === 'Confirmar')
          ?.onPress?.();
      });
      await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
      expect(action === 'Cancelar cobrança' ? cancel : undo).toHaveBeenCalledWith({
        id: 1,
        version: 2,
      });
    },
  );
  it('exibe erro de versão desatualizada e permite recarregar', async () => {
    const item = occurrenceExample();
    mockFixedCycle([item]);
    const get = jest.spyOn(FixedOccurrenceRepository.prototype, 'get').mockResolvedValue(item);
    jest
      .spyOn(FixedOccurrenceRepository.prototype, 'pay')
      .mockRejectedValue(new Error('A cobrança foi alterada. Atualize os dados.'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Cobrança de Internet' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar pagamento' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Confirmar')
        ?.onPress?.();
    });
    expect(
      await screen.findByText('A cobrança foi alterada. Atualize os dados.'),
    ).toBeOnTheScreen();
    get.mockResolvedValue({
      ...item,
      state: 'paid',
      paidOn: todayLocal(),
      version: 3,
      reservedCents: 0,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar dados' }));
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Atualizar')
        ?.onPress?.();
    });
    expect(await screen.findByRole('button', { name: 'Desfazer registro' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Registrar pagamento' })).toBeNull();
  });
});

describe('C24 proteções e situação da recorrência', () => {
  it('não apresenta correção ou reversão de compra de fatura quitada', async () => {
    const pending = occurrenceExample();
    const item: FixedOccurrence = {
      ...pending,
      state: 'paid',
      paymentMethod: 'credit',
      cardId: 'cartao',
      invoiceId: 'fatura',
      paidOn: todayLocal(),
      reservedCents: 0,
    };
    mockFixedCycle([item]);
    jest.spyOn(FixedOccurrenceRepository.prototype, 'get').mockResolvedValue(item);
    const invoiceCycle = resolveCreditCycle(todayLocal(), {
      closingDay: 10,
      dueDay: 15,
      closingInclusive: true,
    });
    jest.spyOn(CreditInvoiceRepository.prototype, 'get').mockResolvedValue({
      ...invoiceCycle,
      id: 'fatura',
      cardId: 'cartao',
      paidOn: invoiceCycle.closingDate,
    });
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Cobrança de Internet' }));
    expect(
      await screen.findByText(
        'Fatura quitada. Corrija ou reverta a quitação pela aba Crédito antes de editar esta compra.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Corrigir registro' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desfazer registro' })).toBeNull();
  });
  it('arquiva com confirmação e versão esperada', async () => {
    const item = fixedExample();
    mockFixedCycle([], [item]);
    jest.spyOn(FixedExpenseRepository.prototype, 'get').mockResolvedValue(item);
    const edit = jest
      .spyOn(FixedExpenseRepository.prototype, 'edit')
      .mockResolvedValue({ ...item, state: 'archived' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Recorrência de Internet' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Situação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Arquivada' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(edit).not.toHaveBeenCalled();
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Confirmar')
        ?.onPress?.();
    });
    await waitFor(() => expect(screen).toHavePathname('/gastos-fixos'));
    expect(edit).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ name: 'Internet' }),
      todayLocal(),
      item.revisionId,
      'archived',
    );
  });
});

function investmentExample(): Expense {
  return {
    ...exampleExpense(),
    id: '00000000-0000-4000-8000-000000000021',
    name: 'Aporte teste',
    kind: 'investment',
    amountCents: 100000,
  };
}
function redemptionExample(): Redemption {
  return {
    id: '00000000-0000-4000-8000-000000000022',
    contributionId: investmentExample().id,
    date: todayLocal(),
    amountCents: 25000,
    accountId: null,
    notes: '',
    version: 1,
    cancelled: false,
    createdAt: '',
    updatedAt: '',
  };
}
function investmentSnapshot(include = true, redeemed = false) {
  const item = investmentExample();
  const resgate = redemptionExample();
  return {
    contributions: include
      ? [
          {
            expense: item,
            remainingCents: redeemed ? 75000 : 100000,
            redeemedCents: redeemed ? 25000 : 0,
          },
        ]
      : [],
    redemptions: include && redeemed ? [resgate] : [],
    allocations: [] as InvestmentAllocation[],
    contributedCents: include ? 100000 : 0,
    redeemedCents: include && redeemed ? 25000 : 0,
    netCapitalCents: include ? (redeemed ? 75000 : 100000) : 0,
    cashCents: null,
    debtCents: 0,
    netWorthCents: null,
  };
}
function mockInvestments(include = true, redeemed = false) {
  mockExpenseCycle(include ? [investmentExample()] : []);
  return jest
    .spyOn(InvestmentRepository.prototype, 'overview')
    .mockResolvedValue(investmentSnapshot(include, redeemed));
}
describe('C25 — aporte e resgate pela interface', () => {
  it('orienta configurar ciclo antes de aportes', async () => {
    await renderRouter(routes, { initialUrl: '/investimentos' });
    expect(await screen.findByRole('button', { name: 'Configurar ciclo' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+ Aporte' })).toBeNull();
  });
  it.each(['/gastos', '/investimentos'])(
    'cadastro de aporte por %s usa o mesmo serviço e respeita o retorno',
    async (path) => {
      mockInvestments(false);
      const aporte = investmentExample();
      const contribute = jest
        .spyOn(InvestmentRepository.prototype, 'contributeCash')
        .mockResolvedValue(aporte);
      const regular = jest.spyOn(ExpenseRepository.prototype, 'create');
      await renderRouter(routes, { initialUrl: path });
      await fireEvent.press(await screen.findByRole('button', { name: '+ Aporte' }));
      expect(screen).toHavePathname('/gasto-formulario');
      await fireEvent.changeText(await screen.findByLabelText('Nome do aporte'), aporte.name);
      await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '1000,00');
      expect(screen.queryByRole('button', { name: 'Categoria' })).toBeNull();
      expect(screen.queryByText('Forma de pagamento')).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(screen).toHavePathname(path));
      expect(contribute).toHaveBeenCalledWith(
        expect.objectContaining({
          name: aporte.name,
          amount: '1000,00',
        }),
        todayLocal(),
      );
      expect(regular).not.toHaveBeenCalled();
    },
  );
  it('distingue consumo e aporte na lista de gastos', async () => {
    mockExpenseCycle([exampleExpense(), investmentExample()]);
    await renderRouter(routes, { initialUrl: '/gastos' });
    expect(await screen.findByText('Consumo: R$ 12,50')).toBeOnTheScreen();
    expect(screen.getByText('Aportes: R$ 1.000,00')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Detalhes de Aporte teste' })).toBeOnTheScreen();
  });
  it('resgate seleciona aporte, não usa repositório de entradas e retorna à lista', async () => {
    mockInvestments();
    const redemption = redemptionExample();
    const redeem = jest
      .spyOn(InvestmentRepository.prototype, 'redeem')
      .mockResolvedValue(redemption);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Resgate' }));
    expect(screen).toHavePathname('/resgate-formulario');
    await fireEvent.press(await screen.findByRole('button', { name: 'Aporte de origem' }));
    const option = screen.getByRole('button', { name: new RegExp('Aporte teste ·') });
    await fireEvent.press(option);
    expect(await screen.findByText('Capital disponível: R$ 1.000,00')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '250,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(redeem).toHaveBeenCalledWith(
      expect.objectContaining({
        contributionId: redemption.contributionId,
        amountCents: 25000,
        date: todayLocal(),
        accountId: null,
      }),
      todayLocal(),
    );
  });
  it('exibe falha de resgate e protege descarte das alterações', async () => {
    mockInvestments();
    jest
      .spyOn(InvestmentRepository.prototype, 'redeem')
      .mockRejectedValue(new Error('Resgate excede o capital disponível.'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: '+ Resgate' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Aporte de origem' }));
    await fireEvent.press(screen.getByRole('button', { name: /Aporte teste ·/ }));
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '1500,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Resgate excede o capital disponível.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alert).toHaveBeenCalledWith(
      'Alterações não salvas',
      expect.any(String),
      expect.any(Array),
      expect.any(Object),
    );
    expect(screen).toHavePathname('/resgate-formulario');
  });
  it('edita aporte por seus detalhes sem transformar em gasto comum', async () => {
    mockInvestments();
    const aporte = investmentExample();
    jest.spyOn(ExpenseRepository.prototype, 'get').mockResolvedValue(aporte);
    jest
      .spyOn(ExpenseRepository.prototype, 'cycleFor')
      .mockResolvedValue(resolveFinancialCycle(todayLocal(), expenseRules));
    const edit = jest
      .spyOn(InvestmentRepository.prototype, 'editContribution')
      .mockResolvedValue(aporte);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Aporte de Aporte teste' }));
    expect(await screen.findByText('Aporte')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Criar modelo' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Editar' }));
    await fireEvent.changeText(await screen.findByLabelText('Valor (R$)'), '1200,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/gasto-detalhes'));
    expect(edit).toHaveBeenCalledWith(
      aporte.id,
      expect.objectContaining({ kind: 'investment', amountCents: 120000 }),
      todayLocal(),
      aporte.updatedAt,
    );
  });
  it('exclui resgate somente depois da confirmação', async () => {
    mockInvestments(true, true);
    const item = redemptionExample();
    jest.spyOn(InvestmentRepository.prototype, 'getRedemption').mockResolvedValue(item);
    const cancel = jest
      .spyOn(InvestmentRepository.prototype, 'cancelRedemption')
      .mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Resgate de Aporte teste' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Excluir resgate' }));
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Excluir')
        ?.onPress?.();
    });
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(cancel).toHaveBeenCalledWith(item.id, item.version);
  });
});

describe('C26 — carteira e histórico de investimentos', () => {
  it('separa saldo atual de movimentos por ciclo e mantém os totais ao filtrar', async () => {
    const repo = mockInvestments(true, true);
    const snapshot = investmentSnapshot(true, true);
    const previousDate = addDays(resolveFinancialCycle(todayLocal(), expenseRules).start, -1);
    repo.mockResolvedValue({
      ...snapshot,
      contributions: snapshot.contributions.map((item) => ({
        ...item,
        expense: { ...item.expense, date: previousDate, paymentMethod: 'credit' },
      })),
    });
    await renderRouter(routes, { initialUrl: '/investimentos' });
    expect(await screen.findByLabelText('Variação do capital: -R$ 250,00')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Próximo ciclo' })).toBeDisabled();
    expect(screen.getByLabelText('Capital líquido atual: R$ 750,00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Aporte de Aporte teste' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Resgate de Aporte teste' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Aportes' }));
    expect(screen.getByText('Nenhuma movimentação neste filtro.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Variação do capital: -R$ 250,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ciclo anterior' }));
    expect(screen.getByRole('button', { name: 'Aporte de Aporte teste' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Aportes no período: R$ 1.000,00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Resgates no período: R$ 0,00')).toBeOnTheScreen();
    expect(screen.getByText(/Aporte · Crédito/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Capital líquido atual: R$ 750,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao ciclo atual' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Todas' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Todo o histórico' }));
    expect(screen.getByRole('button', { name: 'Resgate de Aporte teste' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Aporte de Aporte teste' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Próximo ciclo' })).toBeNull();
    expect(screen.getByLabelText('Variação do capital: R$ 750,00')).toBeOnTheScreen();
  });

  it('inicia resgate pela carteira com origem explícita e retorna à mesma visão', async () => {
    mockInvestments(true, true);
    const redeem = jest
      .spyOn(InvestmentRepository.prototype, 'redeem')
      .mockResolvedValue(redemptionExample());
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Carteira' }));
    expect(screen.getByLabelText('Saldo do aporte: R$ 750,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Resgatar de Aporte teste' }));
    expect(await screen.findByText('Capital disponível: R$ 750,00')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '100,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(
      await screen.findByRole('button', { name: 'Resgatar de Aporte teste' }),
    ).toBeOnTheScreen();
    expect(redeem).toHaveBeenCalledWith(
      expect.objectContaining({
        contributionId: investmentExample().id,
        amountCents: 10000,
      }),
      todayLocal(),
    );
  });

  it('mantém aportes totalmente resgatados consultáveis e bloqueia novo resgate', async () => {
    const overview = mockInvestments(true, true);
    const snapshot = investmentSnapshot(true, true);
    overview.mockResolvedValue({
      ...snapshot,
      contributions: snapshot.contributions.map((item) => ({
        ...item,
        redeemedCents: 100000,
        remainingCents: 0,
      })),
      redemptions: snapshot.redemptions.map((item) => ({ ...item, amountCents: 100000 })),
      redeemedCents: 100000,
      netCapitalCents: 0,
    });
    await renderRouter(routes, { initialUrl: '/investimentos' });
    expect(await screen.findByRole('button', { name: '+ Resgate' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Carteira' }));
    expect(screen.getByText('Nenhum aporte com saldo.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Resgatados' }));
    expect(screen.getByRole('button', { name: 'Aporte de Aporte teste' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Saldo do aporte: R$ 0,00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Resgatar de Aporte teste' })).toBeNull();
  });

  it('mostra estado vazio e permite recuperar falha de carregamento', async () => {
    mockInvestments(false).mockRejectedValueOnce(new Error('Falha de leitura'));
    await renderRouter(routes, { initialUrl: '/investimentos' });
    expect(await screen.findByText('Falha de leitura')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+ Aporte' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Nenhuma movimentação no período.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '+ Resgate' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ciclo anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '+ Aporte' })).toBeEnabled();
  });

  it('revalida a origem contextual quando o formulário abre', async () => {
    const overview = mockInvestments();
    const snapshot = investmentSnapshot();
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Carteira' }));
    overview.mockResolvedValue({
      ...snapshot,
      contributions: [],
      netCapitalCents: 0,
      contributedCents: 0,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Resgatar de Aporte teste' }));
    expect(
      await screen.findByText('O aporte selecionado não tem capital disponível.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
  });
  it('mostra mais movimentos sem mudar os totais do período', async () => {
    const snapshot = investmentSnapshot();
    const contributions = Array.from({ length: 31 }, (_, i) => ({
      expense: { ...investmentExample(), id: String(i).padStart(2, '0'), name: 'Aporte ' + i },
      remainingCents: 100000,
      redeemedCents: 0,
    }));
    mockInvestments().mockResolvedValue({
      ...snapshot,
      contributions,
      contributedCents: 3100000,
      netCapitalCents: 3100000,
    });
    await renderRouter(routes, { initialUrl: '/investimentos' });
    expect(await screen.findByLabelText('Aportes no período: R$ 31.000,00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Aporte de Aporte 30' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar mais movimentações' }));
    expect(screen.getByRole('button', { name: 'Aporte de Aporte 30' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Aportes no período: R$ 31.000,00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Mostrar mais movimentações' })).toBeNull();
  });
});

function goalExample(): InvestmentGoal {
  return {
    id: '00000000-0000-4000-8000-000000000041',
    name: 'Reserva teste',
    targetCents: 500000,
    dueDate: null,
    notes: '',
    state: 'active',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
}
function mockGoals(initial: InvestmentGoal[] = []) {
  let items = initial;
  const list = jest
    .spyOn(GoalRepository.prototype, 'list')
    .mockImplementation(async () => items.filter((item) => item.state !== 'deleted'));
  jest.spyOn(GoalRepository.prototype, 'get').mockImplementation(async (id) => {
    const item = items.find((goal) => goal.id === id && goal.state !== 'deleted');
    if (!item) throw new Error('Meta não encontrada.');
    return item;
  });
  const create = jest
    .spyOn(GoalRepository.prototype, 'create')
    .mockImplementation(async (input) => {
      const item: InvestmentGoal = { ...goalExample(), ...input };
      items = [...items, item];
      return item;
    });
  const edit = jest
    .spyOn(GoalRepository.prototype, 'edit')
    .mockImplementation(async (id, version, input) => {
      const old = items.find((item) => item.id === id);
      if (!old || old.version !== version) throw new Error('A meta foi alterada.');
      const item = { ...old, ...input, version: old.version + 1 };
      items = items.map((old) => (old.id === id ? item : old));
      return item;
    });
  const setState = jest
    .spyOn(GoalRepository.prototype, 'setState')
    .mockImplementation(async (id, version, state) => {
      const old = items.find((item) => item.id === id);
      if (!old || old.version !== version) throw new Error('A meta foi alterada.');
      const item = { ...old, state, version: old.version + 1 };
      items = items.map((old) => (old.id === id ? item : old));
      return item;
    });
  return { list, create, edit, setState };
}
describe('C27 — metas dentro de Investimentos', () => {
  it('cadastra valor-alvo e prazo futuro sem produzir aportes ou resgates', async () => {
    mockInvestments();
    const { create } = mockGoals();
    const contribute = jest.spyOn(InvestmentRepository.prototype, 'contribute');
    const redeem = jest.spyOn(InvestmentRepository.prototype, 'redeem');
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    expect(await screen.findByText('Nenhuma meta ativa.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '+ Meta' }));
    expect(screen).toHavePathname('/meta-formulario');
    await fireEvent.changeText(await screen.findByLabelText('Nome da meta'), '  Viagem teste  ');
    await fireEvent.changeText(screen.getByLabelText('Valor-alvo (R$)'), '0,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O valor deve ser maior que zero.')).toBeOnTheScreen();
    expect(create).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Valor-alvo (R$)'), '2500,50');
    await fireEvent.changeText(
      screen.getByLabelText('Prazo (opcional) (DD/MM/AAAA)'),
      '31/12/2099',
    );
    await fireEvent.changeText(screen.getByLabelText('Observações (opcional)'), 'Planejamento');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(await screen.findByRole('button', { name: 'Meta Viagem teste' })).toBeOnTheScreen();
    expect(create).toHaveBeenCalledWith({
      name: 'Viagem teste',
      targetCents: 250050,
      dueDate: '2099-12-31',
      notes: 'Planejamento',
    });
    expect(contribute).not.toHaveBeenCalled();
    expect(redeem).not.toHaveBeenCalled();
  });

  it('permite selecionar data futura no calendário da meta', async () => {
    mockInvestments();
    mockGoals();
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    await fireEvent.press(await screen.findByRole('button', { name: '+ Meta' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Abrir calendário' }));
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Próximo mês' }));
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() + 1);
    const future = todayLocal(date);
    const formatted = future.slice(8) + '/' + future.slice(5, 7) + '/' + future.slice(0, 4);
    expect(screen.getByRole('button', { name: formatted })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: formatted }));
    expect(screen.getByLabelText('Prazo (opcional) (DD/MM/AAAA)')).toHaveDisplayValue(formatted);
    await fireEvent.press(screen.getByRole('button', { name: 'Limpar prazo' }));
    expect(screen.getByLabelText('Prazo (opcional) (DD/MM/AAAA)')).toHaveDisplayValue('');
  });

  it('edita valor e prazo, protege descarte e volta à visão Metas', async () => {
    mockInvestments();
    const item = { ...goalExample(), dueDate: '2099-01-01' };
    const { edit } = mockGoals([item]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Meta Reserva teste' }));
    expect(await screen.findByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Valor-alvo (R$)'), '6000,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Limpar prazo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alert).toHaveBeenCalledWith(
      'Alterações não salvas',
      expect.any(String),
      expect.any(Array),
      expect.any(Object),
    );
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Continuar')
        ?.onPress?.();
    });
    expect(screen).toHavePathname('/meta-formulario');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(await screen.findByRole('button', { name: 'Meta Reserva teste' })).toBeOnTheScreen();
    expect(edit).toHaveBeenCalledWith(item.id, item.version, {
      name: item.name,
      targetCents: 600000,
      dueDate: null,
      notes: '',
    });
  });

  it('arquiva, reativa e exclui com confirmação e versão esperada', async () => {
    mockInvestments();
    const item = goalExample();
    const { setState } = mockGoals([item]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Meta Reserva teste' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Arquivar meta' }));
    expect(setState).not.toHaveBeenCalled();
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Arquivar')
        ?.onPress?.();
    });
    expect(await screen.findByText('Nenhuma meta ativa.')).toBeOnTheScreen();
    expect(setState).toHaveBeenCalledWith(item.id, 1, 'archived');
    await fireEvent.press(screen.getByRole('button', { name: 'Arquivadas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Meta Reserva teste' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Reativar meta' }));
    expect(await screen.findByText('Nenhuma meta arquivada.')).toBeOnTheScreen();
    expect(setState).toHaveBeenCalledWith(item.id, 2, 'active');
    await fireEvent.press(screen.getByRole('button', { name: 'Ativas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Meta Reserva teste' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Excluir meta' }));
    expect(setState).toHaveBeenCalledTimes(2);
    await act(async () => {
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Excluir')
        ?.onPress?.();
    });
    expect(await screen.findByText('Nenhuma meta ativa.')).toBeOnTheScreen();
    expect(setState).toHaveBeenCalledWith(item.id, 3, 'deleted');
  });

  it('recupera falha da lista e não bloqueia carteira ou histórico', async () => {
    mockInvestments();
    const { list } = mockGoals([goalExample()]);
    list.mockRejectedValueOnce(new Error('Falha ao ler metas'));
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    expect(await screen.findByText('Falha ao ler metas')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+ Meta' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('button', { name: 'Meta Reserva teste' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Carteira' }));
    expect(await screen.findByRole('button', { name: 'Aporte de Aporte teste' })).toBeOnTheScreen();
  });

  it('mantém o formulário aberto se uma edição concorrente for rejeitada', async () => {
    mockInvestments();
    const { edit } = mockGoals([goalExample()]);
    edit.mockRejectedValueOnce(
      new Error('A meta foi alterada. Atualize os dados antes de continuar.'),
    );
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Meta Reserva teste' }));
    await fireEvent.changeText(await screen.findByLabelText('Nome da meta'), 'Outro nome');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText('A meta foi alterada. Atualize os dados antes de continuar.'),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/meta-formulario');
    expect(screen.getByLabelText('Nome da meta')).toHaveDisplayValue('Outro nome');
    expect(screen.getByRole('button', { name: 'Atualizar dados' })).toBeOnTheScreen();
  });
});

function allocationGoalExamples(): InvestmentGoal[] {
  return [
    { ...goalExample(), name: 'Reserva teste', targetCents: 60000 },
    {
      ...goalExample(),
      id: '00000000-0000-4000-8000-000000000042',
      name: 'Viagem teste',
      targetCents: 50000,
    },
  ];
}
function allocationEditorExample(
  goals = allocationGoalExamples(),
  links: InvestmentAllocation[] = [],
): AllocationEditorData {
  return {
    contributionId: investmentExample().id,
    name: investmentExample().name,
    date: todayLocal(),
    capacityCents: 100000,
    goals,
    allocations: links,
    token: 'token-inicial',
  };
}
describe('C28 — alocação de capital nas metas', () => {
  it('distribui parte de um aporte entre metas, bloqueia excesso e atualiza carteira e progresso', async () => {
    const overview = mockInvestments();
    const goals = allocationGoalExamples();
    mockGoals(goals);
    const data = allocationEditorExample(goals);
    const editor = jest.spyOn(AllocationRepository.prototype, 'editor').mockResolvedValue(data);
    const replace = jest
      .spyOn(AllocationRepository.prototype, 'replace')
      .mockImplementation(async (id, _today, _token, entries) => {
        const links = entries
          .filter((entry) => entry.amountCents > 0)
          .map((entry, i) => ({ ...entry, id: i + 1, contributionId: id, version: 1 }));
        overview.mockResolvedValue({ ...investmentSnapshot(), allocations: links });
        const after = { ...data, allocations: links, token: 'token-novo' };
        editor.mockResolvedValue(after);
        return after;
      });
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Carteira' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Alocar Aporte teste' }));
    expect(screen).toHavePathname('/alocacao-formulario');
    await fireEvent.changeText(
      await screen.findByLabelText('Alocação para Reserva teste'),
      '700,00',
    );
    await fireEvent.changeText(screen.getByLabelText('Alocação para Viagem teste'), '400,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Alocação excede o capital disponível.')).toBeOnTheScreen();
    expect(replace).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Alocação para Reserva teste'), '600,00');
    await fireEvent.changeText(screen.getByLabelText('Alocação para Viagem teste'), '300,00');
    expect(screen.getByText('Sem vínculo: R$ 100,00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(await screen.findByLabelText('Capital líquido atual: R$ 1.000,00')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Vinculado a metas: R$ 900,00')).toBeNull();
    expect(screen.queryByLabelText('Sem vínculo no aporte: R$ 100,00')).toBeNull();
    expect(replace).toHaveBeenCalledWith(data.contributionId, todayLocal(), data.token, [
      { goalId: goals[0]!.id, amountCents: 60000 },
      { goalId: goals[1]!.id, amountCents: 30000 },
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Metas' }));
    expect(await screen.findByLabelText('Vinculado a metas: R$ 900,00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Sem vínculo: R$ 100,00')).toBeOnTheScreen();
    expect(await screen.findByText('100% · Concluída')).toBeOnTheScreen();
    expect(screen.getByText('60% · Em andamento')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Gerenciar vínculo de Aporte teste com Reserva teste' }),
    );
    expect(await screen.findByLabelText('Alocação para Reserva teste')).toHaveDisplayValue(
      '600,00',
    );
    expect(screen.getByLabelText('Alocação para Viagem teste')).toHaveDisplayValue('300,00');
  });

  it('atualiza progresso após resgate sem gerar nova meta, gasto ou alocação manual', async () => {
    const goals = allocationGoalExamples();
    mockGoals(goals);
    const link: InvestmentAllocation = {
      id: 1,
      contributionId: investmentExample().id,
      goalId: goals[0]!.id,
      amountCents: 100000,
      version: 1,
    };
    const overview = mockInvestments().mockResolvedValue({
      ...investmentSnapshot(),
      allocations: [link],
    });
    const redeem = jest
      .spyOn(InvestmentRepository.prototype, 'redeem')
      .mockImplementation(async (input) => {
        const redemption = { ...redemptionExample(), amountCents: input.amountCents };
        const snapshot = investmentSnapshot(true, true);
        overview.mockResolvedValue({
          ...snapshot,
          contributions: [
            { expense: investmentExample(), remainingCents: 40000, redeemedCents: 60000 },
          ],
          redemptions: [redemption],
          redeemedCents: 60000,
          netCapitalCents: 40000,
          allocations: [{ ...link, amountCents: 40000, version: 2 }],
        });
        return redemption;
      });
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Metas' }));
    expect(await screen.findByText('100% · Concluída')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '+ Resgate' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Aporte de origem' }));
    await fireEvent.press(screen.getByRole('button', { name: /Aporte teste ·/ }));
    await fireEvent.changeText(screen.getByLabelText('Valor (R$)'), '600,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen).toHavePathname('/investimentos'));
    expect(await screen.findByText('66% · Em andamento')).toBeOnTheScreen();
    expect(screen.getByLabelText('Vinculado a metas: R$ 400,00')).toBeOnTheScreen();
    expect(redeem).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 60000 }),
      todayLocal(),
    );
  });

  it('libera vínculo com valor vazio, preserva rascunho em conflito e pede confirmação para descarte', async () => {
    mockInvestments();
    const goals = allocationGoalExamples();
    const link: InvestmentAllocation = {
      id: 1,
      contributionId: investmentExample().id,
      goalId: goals[0]!.id,
      amountCents: 50000,
      version: 1,
    };
    const data = allocationEditorExample(goals, [link]);
    jest.spyOn(AllocationRepository.prototype, 'editor').mockResolvedValue(data);
    const replace = jest
      .spyOn(AllocationRepository.prototype, 'replace')
      .mockRejectedValueOnce(
        new Error('As alocações ou o capital foram alterados. Atualize os dados.'),
      );
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Carteira' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Alocar Aporte teste' }));
    await fireEvent.changeText(await screen.findByLabelText('Alocação para Reserva teste'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText('As alocações ou o capital foram alterados. Atualize os dados.'),
    ).toBeOnTheScreen();
    expect(replace).toHaveBeenCalledWith(data.contributionId, todayLocal(), data.token, [
      { goalId: goals[0]!.id, amountCents: 0 },
      { goalId: goals[1]!.id, amountCents: 0 },
    ]);
    expect(screen.getByLabelText('Alocação para Reserva teste')).toHaveDisplayValue('');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alert).toHaveBeenCalledWith(
      'Alterações não salvas',
      expect.any(String),
      expect.any(Array),
      expect.any(Object),
    );
    expect(screen).toHavePathname('/alocacao-formulario');
  });

  it('oferece nova tentativa de carregamento e orienta quando não há metas ativas', async () => {
    mockInvestments();
    const editor = jest
      .spyOn(AllocationRepository.prototype, 'editor')
      .mockRejectedValueOnce(new Error('Falha de leitura'))
      .mockResolvedValue(allocationEditorExample([]));
    await renderRouter(routes, { initialUrl: '/investimentos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Carteira' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Alocar Aporte teste' }));
    expect(await screen.findByText('Falha de leitura')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(
      await screen.findByText('Nenhuma meta ativa. Crie ou reative uma meta em Investimentos.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(editor).toHaveBeenCalledTimes(2);
  });
});

function homeFixture(
  selectedDate: string | null = null,
  opening: number | null = 50000,
): DashboardSnapshot {
  const today = todayLocal();
  const rules = [{ startDay: 20, effectiveFrom: null }];
  const cycle = resolveFinancialCycle(selectedDate ?? today, rules);
  const active = resolveFinancialCycle(today, rules);
  const closed = cycle.id !== active.id;
  const flows = summarizeMovements([]);
  const carryover = calculateCycleCarryover(
    opening === null ? { kind: 'unknown' } : { kind: 'opening', amountCents: opening },
    0,
    0,
  );
  const cash = {
    opening: opening === null ? null : { startDate: cycle.start, amountCents: opening },
    cashCents: opening,
    carryover,
    outflowsCents: 0,
    cycleFlows: flows,
  };
  const current = closed
    ? null
    : calculateFinancialSummary({
        today,
        cycle,
        cash,
        fixedOccurrences: [],
        cards: [],
        limits: [],
        portfolio: summarizeInvestments([], []),
        allocations: [],
        goals: [],
        salaryRules: [],
        occupiedSalaryMonths: [],
      });
  return {
    today,
    cycle,
    currentCycleStart: active.start,
    closed,
    through: closed ? cycle.endInclusive : today,
    flows,
    spending: { totalSpentCents: 0, fixedCents: 0 },
    carryover,
    categories: [],
    current,
    invoices: closed ? null : { pending: [], overdueCents: 0, currentCents: 0 },
  };
}

describe('C32 Home consolidada', () => {
  it('distingue saldo desconhecido de zero e oferece configuração', async () => {
    const load = jest
      .spyOn(FinancialSummaryRepository.prototype, 'dashboard')
      .mockResolvedValue(homeFixture(null, null));
    await renderRouter(routes);
    expect(await screen.findByText('Disponível em dinheiro')).toBeOnTheScreen();
    expect(screen.getByText('Sem saldo inicial efetivo neste período.')).toBeOnTheScreen();
    expect(screen.getByText('Nenhum consumo neste ciclo.')).toBeOnTheScreen();
    load.mockResolvedValue(homeFixture(null, 0));
    await fireEvent.press(screen.getByRole('button', { name: 'Consultar saldo inicial' }));
    await waitFor(() => expect(screen).toHavePathname('/entradas'));
    await testRouter.back();
    await waitFor(() =>
      expect(screen.queryByText('Sem saldo inicial efetivo neste período.')).toBeNull(),
    );
    expect(await screen.findByText('Disponível em dinheiro')).toBeOnTheScreen();
    expect(screen.getAllByText(formatBRL(0)).length).toBeGreaterThan(0);
  });

  it('C39 exibe somente o ciclo atual e soma saídas sem duplicar compras a crédito', async () => {
    const data = homeFixture();
    const day = todayLocal();
    const flows = summarizeMovements([
      { kind: 'cashConsumption', day, amountCents: 2000 },
      { kind: 'creditConsumption', day, amountCents: 8000 },
      { kind: 'invoicePayment', day, amountCents: 1500 },
      { kind: 'cashContribution', day, amountCents: 800 },
      { kind: 'salary', day, amountCents: 125000 },
    ]);
    const load = jest
      .spyOn(FinancialSummaryRepository.prototype, 'dashboard')
      .mockResolvedValue({ ...data, flows, spending: { totalSpentCents: 6500, fixedCents: 3000 } });
    await renderRouter(routes);
    expect(await screen.findByText('Total gasto')).toBeOnTheScreen();
    expect(screen.getByText(formatBRL(6500))).toBeOnTheScreen();
    expect(screen.getByText(formatBRL(800))).toBeOnTheScreen();
    expect(screen.getByText(formatBRL(125000))).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Ciclo anterior' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Próximo ciclo' })).toBeNull();
    expect(screen.queryByText('Patrimônio acompanhado')).toBeNull();
    expect(load).toHaveBeenLastCalledWith(todayLocal(), null);
  });
  it('recarrega após relatório de automação e oferece nova tentativa após falha', async () => {
    const load = jest
      .spyOn(FinancialSummaryRepository.prototype, 'dashboard')
      .mockRejectedValueOnce(new Error('falha'))
      .mockResolvedValue(homeFixture());
    await renderRouter(routes);
    expect(await screen.findByText('Não foi possível carregar a visão geral.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Disponível em dinheiro')).toBeOnTheScreen();
    const service = getAutomationService(null as unknown as DatabaseSession);
    const listener = jest.mocked(service.subscribe).mock.calls.at(-1)?.[0];
    expect(listener).toBeDefined();
    load.mockResolvedValue(homeFixture(null, -10000));
    await act(async () => {
      listener?.({ status: 'error', today: todayLocal() });
    });
    expect(await screen.findByText(/Os valores podem estar desatualizados/)).toBeOnTheScreen();
    expect(screen.getAllByText(formatBRL(-10000)).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Reconciliar novamente' }));
    await waitFor(() =>
      expect(screen.queryByText(/Os valores podem estar desatualizados/)).toBeNull(),
    );
  });

  it('mostra categorias compactas e abre novo gasto pelos atalhos', async () => {
    const data = homeFixture();
    data.categories = [1, 2, 3, 4].map((n) => ({
      id: String(n),
      name: `Categoria teste ${n}`,
      amountCents: 100 * n,
    }));
    jest.spyOn(FinancialSummaryRepository.prototype, 'dashboard').mockResolvedValue(data);
    await renderRouter(routes);
    expect(await screen.findByText('Categoria teste 1')).toBeOnTheScreen();
    expect(screen.queryByText('Categoria teste 4')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver todas as categorias' }));
    expect(screen.getByText('Categoria teste 4')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar menos' }));
    expect(screen.queryByText('Categoria teste 4')).toBeNull();
    expect(screen.queryByText('Movimentos do ciclo')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '+ Novo gasto' }));
    await waitFor(() => expect(screen).toHavePathname('/gasto-formulario'));
  });
  it('registra favorito na Home, atualiza a consulta e permite desfazer', async () => {
    const load = jest
      .spyOn(FinancialSummaryRepository.prototype, 'dashboard')
      .mockResolvedValue(homeFixture());
    jest.spyOn(ExpenseTemplateRepository.prototype, 'list').mockResolvedValue([quickModel]);
    const expense = {
      ...exampleExpense(),
      id: 'home-quick',
      name: 'Almoço',
      origin: 'template' as const,
      amountCents: 2000,
    };
    const create = jest
      .spyOn(ExpenseRepository.prototype, 'createFromTemplate')
      .mockImplementation(async () => {
        load.mockResolvedValue(homeFixture(null, 48000));
        return expense;
      });
    const cancel = jest
      .spyOn(ExpenseRepository.prototype, 'cancel')
      .mockImplementation(async () => {
        load.mockResolvedValue(homeFixture());
      });
    await renderRouter(routes);
    await fireEvent.press(await screen.findByRole('button', { name: 'Registrar Almoço' }));
    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeOnTheScreen();
    expect(create).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByText(formatBRL(48000)).length).toBeGreaterThan(0));
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('home-quick'));
    await waitFor(() => expect(screen.getAllByText(formatBRL(50000)).length).toBeGreaterThan(0));
    expect(screen).toHavePathname('/');
  });
});

const REPORT_TODAY = '2027-02-12';
const REPORT_RULES = [{ startDay: 1, effectiveFrom: null }] as const;
function reportFixture(
  grouping: ReportGrouping,
  anchor: string | null = REPORT_TODAY,
  from = '2027-01-01',
  through = '2027-02-28',
): FinancialReport {
  const cycle = anchor ? resolveFinancialCycle(anchor, REPORT_RULES) : null;
  const period = reportPeriod(
    cycle?.start ?? from,
    cycle?.endInclusive ?? through,
    REPORT_TODAY,
    cycle,
  );
  const flows = summarizeMovements([
    { day: period.from, kind: 'salary', amountCents: 50000 },
    { day: period.from, kind: 'creditConsumption', amountCents: 6000 },
    { day: period.from, kind: 'cashContribution', amountCents: 2000 },
    { day: period.from, kind: 'invoicePayment', amountCents: 1000 },
  ]);
  const unknown: ReportCash = {
    openingCents: null,
    closingCents: null,
    trackedFrom: null,
    trackedOpeningCents: null,
    trackedInflowsCents: null,
    trackedOutflowsCents: null,
    trackedChangeCents: null,
  };
  const cash: ReportCash = {
    ...unknown,
    closingCents: -12345,
    trackedFrom: period.through,
    trackedOpeningCents: -12345,
    trackedInflowsCents: 0,
    trackedOutflowsCents: 0,
    trackedChangeCents: 0,
  };
  const buckets = reportBuckets(period, grouping, REPORT_RULES);
  return {
    period,
    grouping,
    flows,
    cash,
    spending: { totalSpentCents: 2000, fixedCents: 1000 },
    availableCents: -12545,
    creditFreeCents: 5000,
    upcomingFixedCents: 0,
    series: buckets.map((bucket, index) => ({
      ...bucket,
      flows: index ? summarizeMovements([]) : flows,
      cash: index === buckets.length - 1 ? cash : unknown,
      availableCents: index === buckets.length - 1 ? -12545 : null,
      totalSpentCents: index ? 0 : 2000,
      fixedCents: index ? 0 : 1000,
    })),
    categories: Array.from({ length: 6 }, (_, index) => ({
      id: String(index),
      name: `Categoria de relatório ${index + 1}`,
      amountCents: 1000,
    })),
    paymentMethods: PAYMENT_METHODS.map((method) => ({
      method,
      consumptionCents: method === 'credit' ? 6000 : 0,
      contributionCents: method === 'pix' ? 2000 : 0,
    })),
    forecast:
      cycle && cycle.endExclusive > REPORT_TODAY
        ? {
            asOf: period.today,
            cycle,
            salary: { plannedCents: 60000, pendingCents: 10000, schedule: [] },
            fixed: {
              plannedCents: 1000,
              pendingCents: 1000,
              paidCents: 0,
              overdueCents: 0,
              reservedCents: 200,
              pendingCreditCents: 0,
            },
          }
        : null,
  };
}

describe('Relatórios financeiros — C34', () => {
  beforeEach(() => {
    jest.spyOn(dates, 'todayLocal').mockReturnValue(dates.parseFinancialDate(REPORT_TODAY));
  });

  it('abre relatórios pela Home e volta às cinco abas', async () => {
    await renderRouter(routes);
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir relatórios' }));
    await waitFor(() => expect(screen).toHavePathname('/relatorios'));
    expect(await screen.findByText(/Configure o ciclo financeiro ou consulte/)).toBeOnTheScreen();
    await testRouter.back();
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('tab-home')).toBeOnTheScreen();
  });

  it('exibe valores reais, recorte, previsão separada, categorias e páginas da série', async () => {
    const load = jest
      .spyOn(FinancialReportRepository.prototype, 'forCycle')
      .mockResolvedValue(reportFixture('day'));
    await renderRouter(routes, { initialUrl: '/relatorios' });
    expect(await screen.findByText('Dinheiro no fim do período')).toBeOnTheScreen();
    expect(load).toHaveBeenCalledWith(REPORT_TODAY, REPORT_TODAY, 'day');
    expect(screen.getByText('Realizado: 01/02/2027 – 12/02/2027')).toBeOnTheScreen();
    expect(screen.queryByText(/Valores realizados somente até hoje/)).toBeNull();
    expect(screen.queryByText('Previsões do ciclo atual')).toBeNull();
    expect(screen.getAllByText(formatBRL(-12545)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Não informado').length).toBeGreaterThan(0);
    expect(screen.getByText('Compras por forma de pagamento')).toBeOnTheScreen();
    expect(screen.getByText('1–7 de 12')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Próximos pontos' }));
    expect(screen.getByText('8–12 de 12')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Próximos pontos' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Pontos anteriores' }));
    expect(screen.getByText('1–7 de 12')).toBeOnTheScreen();
    expect(screen.queryByText('Categoria de relatório 6')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver todas as categorias' }));
    expect(screen.getByText('Categoria de relatório 6')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar menos categorias' }));
    expect(screen.queryByText('Categoria de relatório 6')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Pizza de categorias' }));
    expect(screen.getByLabelText('Gráfico de pizza')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Colunas de pagamentos' }));
    expect(screen.getByLabelText('Gráfico de colunas de pagamentos')).toBeOnTheScreen();
    expect(screen.queryByText('Dinheiro')).toBeNull();
    expect(screen.getByLabelText('Evolução do total gasto em colunas')).toBeOnTheScreen();
    expect(screen.getByLabelText('Evolução do dinheiro disponível')).toBeOnTheScreen();
  });

  it('C41 combina consumo e aportes sem detalhamento na legenda dos três modos', async () => {
    const data = reportFixture('day');
    data.paymentMethods = PAYMENT_METHODS.map((method) => ({
      method,
      consumptionCents: method === 'pix' ? 6000 : 0,
      contributionCents: method === 'pix' ? 2000 : 0,
    }));
    jest.spyOn(FinancialReportRepository.prototype, 'forCycle').mockResolvedValue(data);
    await renderRouter(routes, { initialUrl: '/relatorios' });
    await screen.findByText('Compras por forma de pagamento');
    for (const mode of ['Barras', 'Pizza', 'Colunas']) {
      await fireEvent.press(screen.getByRole('button', { name: mode + ' de pagamentos' }));
      expect(screen.getByText(formatBRL(8000))).toBeOnTheScreen();
      expect(screen.queryByText(/· Consumo|· Aportes/)).toBeNull();
      expect(screen.queryByText('Dinheiro')).toBeNull();
    }
  });

  it.each([50000, -50000, 0, null])(
    'C41 representa um único saldo conhecido por coluna ou zero, sem inventar saldo (%s)',
    async (value) => {
      const data = reportFixture('day', null, REPORT_TODAY, REPORT_TODAY);
      data.series = data.series.map((p) => ({ ...p, availableCents: value }));
      data.availableCents = value;
      jest.spyOn(FinancialReportRepository.prototype, 'forCycle').mockResolvedValue(data);
      await renderRouter(routes, { initialUrl: '/relatorios' });
      await screen.findByLabelText('Evolução do dinheiro disponível');
      const column = screen.queryByTestId('saldo-isolado-coluna-' + REPORT_TODAY);
      const zero = screen.queryByTestId('saldo-isolado-zero-' + REPORT_TODAY);
      if (value === null) {
        expect(column).toBeNull();
        expect(zero).toBeNull();
        expect(screen.getAllByText('Não informado').length).toBeGreaterThan(0);
      } else if (value === 0) {
        expect(column).toBeNull();
        expect(zero).toBeOnTheScreen();
      } else {
        expect(column).toBeOnTheScreen();
        expect(zero).toBeNull();
      }
      expect(screen.queryByTestId('saldo-linha')).toBeNull();
    },
  );

  it('C41 mantém linha nos dias consecutivos e coluna no último dia isolado da paginação', async () => {
    const data = reportFixture('day');
    data.series = data.series.slice(0, 8).map((p, i) => ({
      ...p,
      availableCents: 50000 - i * 1000,
    }));
    jest.spyOn(FinancialReportRepository.prototype, 'forCycle').mockResolvedValue(data);
    await renderRouter(routes, { initialUrl: '/relatorios' });
    await screen.findByLabelText('Evolução do dinheiro disponível');
    expect(screen.getByTestId('saldo-linha')).toBeOnTheScreen();
    expect(screen.queryByTestId('saldo-isolado-coluna-2027-02-01')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Próximos pontos' }));
    expect(screen.queryByTestId('saldo-linha')).toBeNull();
    expect(screen.getByTestId('saldo-isolado-coluna-2027-02-08')).toBeOnTheScreen();
  });

  it('navega ciclos anteriores e próximos sem consultar ciclo futuro', async () => {
    const load = jest
      .spyOn(FinancialReportRepository.prototype, 'forCycle')
      .mockImplementation(async (anchor, _today, grouping = 'day') =>
        reportFixture(grouping, anchor),
      );
    await renderRouter(routes, { initialUrl: '/relatorios' });
    expect(await screen.findByText('02/2027 · Atual')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Próximo ciclo' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Ciclo anterior' }));
    expect(await screen.findByText('01/2027 · Encerrado')).toBeOnTheScreen();
    expect(screen.queryByText('Previsões do ciclo atual')).toBeNull();
    expect(load).toHaveBeenLastCalledWith('2027-01-31', REPORT_TODAY, 'day');
    await fireEvent.press(screen.getByRole('button', { name: 'Meses' }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith('2027-01-31', REPORT_TODAY, 'month'));
    await screen.findByText('01/2027 · Encerrado');
    await fireEvent.press(screen.getByRole('button', { name: 'Próximo ciclo' }));
    expect(await screen.findByText('02/2027 · Atual')).toBeOnTheScreen();
    expect(load).toHaveBeenLastCalledWith('2027-02-01', REPORT_TODAY, 'month');
    expect(screen.getByRole('button', { name: 'Próximo ciclo' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Ciclo anterior' }));
    await screen.findByText('01/2027 · Encerrado');
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao ciclo atual' }));
    expect(await screen.findByText('02/2027 · Atual')).toBeOnTheScreen();
    expect(load).toHaveBeenLastCalledWith(REPORT_TODAY, REPORT_TODAY, 'month');
  });

  it('permite período sem ciclo, valida datas e só aplica filtros editados por confirmação', async () => {
    const load = jest
      .spyOn(FinancialReportRepository.prototype, 'forPeriod')
      .mockImplementation(async (from, through, _today, grouping = 'month') =>
        reportFixture(grouping, null, from, through),
      );
    await renderRouter(routes, { initialUrl: '/relatorios' });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Consultar período personalizado' }),
    );
    expect(await screen.findByText('Dinheiro no fim do período')).toBeOnTheScreen();
    expect(load).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(screen.getByLabelText('Data inicial'), '2027-02-30');
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar período' }));
    expect(screen.getByText('Informe datas válidas no formato AAAA-MM-DD.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Data inicial'), '2027-03-01');
    await fireEvent.changeText(screen.getByLabelText('Data final'), '2027-03-02');
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar período' }));
    expect(
      screen.getByText('O período futuro ainda não possui valores realizados.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Data final'), '2027-01-31');
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar período' }));
    expect(
      screen.getByText('A data inicial deve ser anterior ou igual à final.'),
    ).toBeOnTheScreen();
    expect(load).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(screen.getByLabelText('Data inicial'), '2027-01-01');
    await fireEvent.changeText(screen.getByLabelText('Data final'), '2027-02-28');
    await fireEvent.press(screen.getByRole('button', { name: 'Ciclos' }));
    expect(screen.getByText('Alterações ainda não aplicadas.')).toBeOnTheScreen();
    expect(load).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar período' }));
    expect(await screen.findByText('Realizado: 01/01/2027 – 12/02/2027')).toBeOnTheScreen();
    expect(load).toHaveBeenLastCalledWith('2027-01-01', '2027-02-28', REPORT_TODAY, 'cycle');
    expect(screen.queryByText('Previsões do ciclo atual')).toBeNull();
  });

  it('não exibe resposta antiga após troca de filtro e permite recuperar erro de consulta', async () => {
    let complete: ((report: FinancialReport) => void) | undefined;
    const cycleLoad = jest
      .spyOn(FinancialReportRepository.prototype, 'forCycle')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          }),
      );
    const periodLoad = jest
      .spyOn(FinancialReportRepository.prototype, 'forPeriod')
      .mockRejectedValueOnce(new Error('Configure o ciclo financeiro para agrupar por ciclos.'))
      .mockResolvedValue(reportFixture('month', null, '2027-02-01', REPORT_TODAY));
    await renderRouter(routes, { initialUrl: '/relatorios' });
    await waitFor(() => expect(cycleLoad).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Período personalizado' }));
    expect(
      await screen.findByText('Configure o ciclo financeiro para agrupar por ciclos.'),
    ).toBeOnTheScreen();
    await act(async () => {
      complete?.(reportFixture('day'));
    });
    expect(screen.queryByText('Previsões do ciclo atual')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Dinheiro no fim do período')).toBeOnTheScreen();
    expect(periodLoad).toHaveBeenCalledTimes(2);
  });

  it('recarrega após notificação, sem reconciliar ao alterar agrupamento, e permite reconciliar novamente', async () => {
    const service = getAutomationService(null as unknown as DatabaseSession);
    const load = jest
      .spyOn(FinancialReportRepository.prototype, 'forCycle')
      .mockImplementation(async (anchor, _today, grouping = 'day') =>
        reportFixture(grouping, anchor),
      );
    await renderRouter(routes, { initialUrl: '/relatorios' });
    await screen.findByText('Dinheiro no fim do período');
    const initial = jest.mocked(service.reconcile).mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Meses' }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(REPORT_TODAY, REPORT_TODAY, 'month'));
    expect(await screen.findByText('Dinheiro no fim do período')).toBeOnTheScreen();
    expect(service.reconcile).toHaveBeenCalledTimes(initial);
    const listener = jest.mocked(service.subscribe).mock.calls.at(-1)?.[0];
    expect(listener).toBeDefined();
    await fireEvent.press(screen.getByRole('button', { name: 'Pizza de categorias' }));
    const before = load.mock.calls.length;
    await act(async () => listener?.({ status: 'error', today: REPORT_TODAY }));
    expect(screen.getByRole('button', { name: 'Pizza de categorias' })).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(await screen.findByText(/Os valores podem estar desatualizados/)).toBeOnTheScreen();
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(before));
    await fireEvent.press(screen.getByRole('button', { name: 'Reconciliar novamente' }));
    await waitFor(() =>
      expect(screen.queryByText(/Os valores podem estar desatualizados/)).toBeNull(),
    );
    expect(await screen.findByText('Dinheiro no fim do período')).toBeOnTheScreen();
  });
});

describe('Exportação de backup — C35', () => {
  it('abre a exportação pelas configurações, alerta sobre privacidade e volta', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    await fireEvent.press(screen.getByRole('button', { name: 'Exportar backup' }));
    await waitFor(() => expect(screen).toHavePathname('/backup'));
    expect(screen.getByText(/sem senha ou criptografia/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Salvar em uma pasta' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Compartilhar backup' })).toBeOnTheScreen();
    await testRouter.back();
    expect(screen).toHavePathname('/configuracoes');
  });

  it('informa salvamento e não confunde fechamento do compartilhamento com entrega', async () => {
    await renderRouter(routes, { initialUrl: '/backup' });
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar em uma pasta' }));
    expect(await screen.findByText(/Backup TXT salvo na pasta escolhida/)).toBeOnTheScreen();
    expect(saveBackupToFolder).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Compartilhar backup' }));
    expect(await screen.findByText(/Confira se o arquivo foi recebido ou salvo/)).toBeOnTheScreen();
    expect(shareBackupFile).toHaveBeenCalledTimes(1);
  });

  it('trata cancelamento, indisponibilidade e falhas permitindo repetir', async () => {
    jest
      .mocked(saveBackupToFolder)
      .mockResolvedValueOnce({ status: 'cancelled' })
      .mockRejectedValueOnce(new Error('falha'));
    jest.mocked(shareBackupFile).mockResolvedValueOnce({ status: 'unavailable' });
    await renderRouter(routes, { initialUrl: '/backup' });
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar em uma pasta' }));
    expect(await screen.findByText(/Seleção de pasta cancelada/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar em uma pasta' }));
    expect(
      await screen.findByText('Não foi possível exportar o backup. Tente novamente.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Compartilhar backup' }));
    expect(await screen.findByText(/Compartilhamento indisponível/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar em uma pasta' }));
    expect(await screen.findByText(/Backup TXT salvo na pasta escolhida/)).toBeOnTheScreen();
  });

  it('bloqueia as duas ações enquanto uma exportação está em andamento', async () => {
    let finish: (() => void) | undefined;
    jest.mocked(saveBackupToFolder).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ status: 'saved', fileName: 'financeiro_backup_test.txt' });
        }),
    );
    await renderRouter(routes, { initialUrl: '/backup' });
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar em uma pasta' }));
    expect(screen.getByRole('button', { name: 'Salvar em uma pasta' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Compartilhar backup' })).toBeDisabled();
    expect(screen.getByLabelText('Exportando backup')).toBeOnTheScreen();
    await act(async () => finish?.());
    expect(await screen.findByText(/Backup TXT salvo na pasta escolhida/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Compartilhar backup' })).not.toBeDisabled();
  });
});

describe('Restauração de backup — C36', () => {
  const document = createBackupDocument(
    Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupTables,
    null,
    '0.1.0',
    new Date('2027-02-10T15:00:00Z'),
  );
  const prepared = { document, summary: summarizeBackup(document) };
  const choose = async () => {
    jest.mocked(pickAndPrepareRestore).mockResolvedValueOnce(prepared);
    await fireEvent.press(screen.getByRole('button', { name: 'Selecionar backup TXT' }));
    expect(await screen.findByText('Arquivo validado')).toBeOnTheScreen();
  };

  it('abre importação, recusa arquivo inválido e permite descartar a seleção', async () => {
    jest
      .mocked(pickAndPrepareRestore)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new BackupValidationError('Backup inválido.'));
    await renderRouter(routes, { initialUrl: '/backup' });
    await fireEvent.press(screen.getByRole('button', { name: 'Importar backup TXT' }));
    await waitFor(() => expect(screen).toHavePathname('/restaurar-backup'));
    await fireEvent.press(screen.getByRole('button', { name: 'Selecionar backup TXT' }));
    expect(await screen.findByText(/Nenhum arquivo selecionado/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Selecionar backup TXT' }));
    expect(await screen.findByText('Backup inválido.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Restaurar dados deste backup' })).toBeNull();
    await choose();
    expect(screen.getByText('0 registros')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Descartar seleção' }));
    expect(screen.queryByText('Arquivo validado')).toBeNull();
  });

  it('exige confirmação e uma pasta de segurança antes de chamar a restauração', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const restore = jest.spyOn(RestoreRepository.prototype, 'restore');
    jest.mocked(pickBackupFolder).mockResolvedValueOnce(null);
    await renderRouter(routes, { initialUrl: '/restaurar-backup' });
    await choose();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar dados deste backup' }));
    expect(alert).toHaveBeenCalledWith(
      'Substituir todos os dados?',
      expect.any(String),
      expect.any(Array),
      expect.any(Object),
    );
    expect(restore).not.toHaveBeenCalled();
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Cancelar')
        ?.onPress?.(),
    );
    expect(pickBackupFolder).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar dados deste backup' }));
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Restaurar')
        ?.onPress?.(),
    );
    expect(await screen.findByText(/Pasta de segurança não selecionada/)).toBeOnTheScreen();
    expect(restore).not.toHaveBeenCalled();
    expect(screen.getByText('Arquivo validado')).toBeOnTheScreen();
    alert.mockRestore();
  });

  it('C44 volta das boas-vindas para as abas quando restaura um backup configurado', async () => {
    const check = jest
      .spyOn(FirstAccessRepository.prototype, 'needsWelcome')
      .mockResolvedValue(true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest
      .spyOn(RestoreRepository.prototype, 'restore')
      .mockImplementation(async (_source, _version, saveSafety) => {
        await saveSafety(document);
        check.mockResolvedValue(false);
      });
    jest.mocked(pickBackupFolder).mockResolvedValueOnce({} as Directory);
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Bem-vindo ao Financeiro')).toBeOnTheScreen();
    expect(screen.queryByTestId('tab-home')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar backup' }));
    await waitFor(() => expect(screen).toHavePathname('/restaurar-backup'));
    await choose();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar dados deste backup' }));
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Restaurar')
        ?.onPress?.(),
    );
    expect(await screen.findByText('Visão geral')).toBeOnTheScreen();
    expect(screen.getByTestId('tab-home')).toBeOnTheScreen();
    expect(screen.queryByText('Bem-vindo ao Financeiro')).toBeNull();
    alert.mockRestore();
  });

  it('salva segurança antes de informar sucesso e volta à Home', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const restore = jest
      .spyOn(RestoreRepository.prototype, 'restore')
      .mockImplementation(async (_prepared, _appVersion, saveSafety) => {
        await saveSafety(document);
      });
    jest.mocked(pickBackupFolder).mockResolvedValueOnce({} as Directory);
    await renderRouter(routes, { initialUrl: '/backup' });
    await fireEvent.press(screen.getByRole('button', { name: 'Importar backup TXT' }));
    await choose();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar dados deste backup' }));
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((b) => b.text === 'Restaurar')
        ?.onPress?.(),
    );
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith('Backup restaurado', expect.any(String)),
    );
    expect(writeBackupToFolder).toHaveBeenCalledWith(expect.any(Object), document);
    expect(restore).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen).toHavePathname('/'));
    alert.mockRestore();
  });
});

describe('Primeiro acesso e configurações — C38/C44', () => {
  const tabs = ['tab-home', 'tab-gastos', 'tab-gastos-fixos', 'tab-credito', 'tab-investimentos'];
  const expectNoTabs = () => {
    for (const tab of tabs) expect(screen.queryByTestId(tab)).toBeNull();
  };
  const expectTabs = () => {
    for (const tab of tabs) expect(screen.getByTestId(tab)).toBeOnTheScreen();
  };

  it('C44 não monta a navegação enquanto verifica primeiro acesso', async () => {
    let finish: ((value: boolean) => void) | undefined;
    jest.spyOn(FirstAccessRepository.prototype, 'needsWelcome').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByLabelText('Verificando primeiro acesso')).toBeOnTheScreen();
    expectNoTabs();
    await act(async () => finish?.(true));
    expect(await screen.findByText('Bem-vindo ao Financeiro')).toBeOnTheScreen();
    expect(
      screen.getByRole('image', { name: 'Logotipo do Financeiro: duas cédulas e um brilho' }),
    ).toBeOnTheScreen();
    expectNoTabs();
    await fireEvent.press(screen.getByRole('button', { name: 'Explorar sem configurar' }));
    expect(await screen.findByText('Visão geral')).toBeOnTheScreen();
    expectTabs();
  });

  it('C44 oculta todas as abas mesmo durante uma entrada direta em Gastos', async () => {
    jest.spyOn(FirstAccessRepository.prototype, 'needsWelcome').mockResolvedValue(true);
    await renderRouter(routes, { initialUrl: '/gastos' });
    expect(await screen.findByText('Bem-vindo ao Financeiro')).toBeOnTheScreen();
    expectNoTabs();
    expect(screen.queryByRole('button', { name: 'Novo gasto' })).toBeNull();
  });

  it('inicia configuração manual sem criar valores financeiros', async () => {
    jest.spyOn(FirstAccessRepository.prototype, 'needsWelcome').mockResolvedValue(true);
    const complete = jest.spyOn(FirstAccessRepository.prototype, 'complete');
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Bem-vindo ao Financeiro')).toBeOnTheScreen();
    expectNoTabs();
    expect(complete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Configurar manualmente' }));
    await waitFor(() => expect(screen).toHavePathname('/configuracoes'));
    expect(complete).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Entradas de dinheiro' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Entradas de dinheiro' }));
    await waitFor(() => expect(screen).toHavePathname('/entradas'));
  });
  it('permite explorar após a confirmação e recupera falha de gravação', async () => {
    jest.spyOn(FirstAccessRepository.prototype, 'needsWelcome').mockResolvedValue(true);
    const complete = jest
      .spyOn(FirstAccessRepository.prototype, 'complete')
      .mockRejectedValueOnce(new Error('falha'));
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Explorar sem configurar' }));
    expect(
      await screen.findByText(/Não foi possível concluir o primeiro acesso/),
    ).toBeOnTheScreen();
    expectNoTabs();
    await fireEvent.press(screen.getByRole('button', { name: 'Explorar sem configurar' }));
    expect(await screen.findByText('Visão geral')).toBeOnTheScreen();
    expect(complete).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Bem-vindo ao Financeiro')).toBeNull();
    expectTabs();
  });
  it('abre a restauração no primeiro acesso sem marcar conclusão ao cancelar', async () => {
    jest.spyOn(FirstAccessRepository.prototype, 'needsWelcome').mockResolvedValue(true);
    const complete = jest.spyOn(FirstAccessRepository.prototype, 'complete');
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar backup' }));
    await waitFor(() => expect(screen).toHavePathname('/restaurar-backup'));
    await testRouter.back();
    expect(await screen.findByText('Bem-vindo ao Financeiro')).toBeOnTheScreen();
    expectNoTabs();
    expect(complete).not.toHaveBeenCalled();
  });
  it('não mostra boas-vindas a usuários existentes e permite voltar ao dashboard', async () => {
    jest
      .spyOn(FirstAccessRepository.prototype, 'needsWelcome')
      .mockRejectedValueOnce(new Error('falha'))
      .mockResolvedValueOnce(false);
    await renderRouter(routes, { initialUrl: '/' });
    expect(
      await screen.findByText('Não foi possível verificar o armazenamento.'),
    ).toBeOnTheScreen();
    expectNoTabs();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Visão geral')).toBeOnTheScreen();
    expectTabs();
  });
  it('confirma o descarte ao sair das configurações alteradas', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Abrir configurações' }));
    await fireEvent.changeText(await screen.findByLabelText('Dia de início do ciclo'), '10');
    await testRouter.back();
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Alterações não salvas',
        expect.any(String),
        expect.any(Array),
        expect.any(Object),
      ),
    );
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Continuar')
        ?.onPress?.(),
    );
    expect(screen.getByDisplayValue('10')).toBeOnTheScreen();
    await testRouter.back();
    await act(async () =>
      alert.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Sair')
        ?.onPress?.(),
    );
    await waitFor(() => expect(screen).toHavePathname('/'));
    alert.mockRestore();
  });
  it('impede restaurar com edição pendente, descarta e abre a restauração diretamente', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    const field = await screen.findByLabelText('Dia de início do ciclo');
    await fireEvent.changeText(field, '10');
    expect(screen.getByRole('button', { name: 'Restaurar backup' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exportar backup' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Descartar alterações' }));
    expect(screen.queryByRole('button', { name: 'Salvar ciclo' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar backup' }));
    await waitFor(() => expect(screen).toHavePathname('/restaurar-backup'));
  });
});

describe('C39 ajustes de uso', () => {
  it('paga direto na lista com versão e data de hoje, sem confirmação', async () => {
    const item = occurrenceExample();
    mockFixedCycle([item], [fixedExample()]);
    const pay = jest
      .spyOn(FixedOccurrenceRepository.prototype, 'pay')
      .mockResolvedValue({ ...item, state: 'paid', paidOn: todayLocal() });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderRouter(routes, { initialUrl: '/gastos-fixos' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Pagar Internet' }));
    expect(pay).toHaveBeenCalledWith(
      { id: item.id, version: item.version },
      todayLocal(),
      todayLocal(),
    );
    expect(alert).not.toHaveBeenCalled();
    expect(screen).toHavePathname('/gastos-fixos');
  });
  it('permite criar a conta no salário e consultar a ajuda', async () => {
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Conta de recebimento' }));
    await fireEvent.press(screen.getByRole('button', { name: '+ Nova conta' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da conta'), 'Conta salário teste');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar conta' }));
    expect(await screen.findByText('Conta salário teste')).toBeOnTheScreen();
    expect(screen.queryByText('Registro automático de pagamentos de gastos fixos')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Sobre Pagamento automático de faturas' }),
    );
    expect(await screen.findByText(/As opções são independentes/)).toBeOnTheScreen();
  });
  it('oculta o saldo inicial depois do ciclo de abertura', async () => {
    jest
      .spyOn(CycleRuleRepository.prototype, 'list')
      .mockResolvedValue([{ effectiveFrom: null, startDay: 20 }]);
    jest
      .spyOn(IncomeRepository.prototype, 'opening')
      .mockResolvedValue({ startDate: addDays(todayLocal(), -45), amountCents: 9988 });
    await renderRouter(routes, { initialUrl: '/entradas' });
    expect(await screen.findByText('Histórico')).toBeOnTheScreen();
    expect(screen.queryByText('Saldo inicial')).toBeNull();
    expect(screen.queryByText('Editar saldo')).toBeNull();
  });
  it('digita os centavos e permite saldo negativo', async () => {
    await renderRouter(routes, { initialUrl: '/entradas' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Configurar' }));
    const field = screen.getByLabelText('Saldo inicial (R$)');
    await fireEvent.changeText(field, '123456');
    expect(field).toHaveDisplayValue('1.234,56');
    await fireEvent.press(screen.getByRole('button', { name: 'Usar saldo negativo' }));
    expect(field).toHaveDisplayValue('-1.234,56');
  });
});

describe('C40 configurações finais', () => {
  it('remove a opção manual de salário e confirma antes de abrir o GitHub', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter(routes, { initialUrl: '/configuracoes' });
    await screen.findByText('Ciclo financeiro');
    expect(screen.queryByLabelText('Geração automática do salário')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir repositório do Financeiro' }));
    expect(open).not.toHaveBeenCalled();
    const buttons = alert.mock.calls.at(-1)?.[2];
    expect(buttons?.map((b) => b.text)).toEqual(['Cancelar', 'Abrir GitHub']);
    await act(async () => buttons?.[1]?.onPress?.());
    expect(open).toHaveBeenCalledWith('https://github.com/Wendel-Costa/App-Financeiro');
  });
});
