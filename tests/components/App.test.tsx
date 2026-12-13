import { fireEvent, waitFor } from '@testing-library/react-native';
import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import type { ReactNode } from 'react';

import RootLayout from '../../src/app/_layout';
import TabLayout from '../../src/app/(tabs)/_layout';
import HomeRoute from '../../src/app/(tabs)/index';
import ExpensesRoute from '../../src/app/(tabs)/gastos';
import FixedExpensesRoute from '../../src/app/(tabs)/gastos-fixos';
import CreditRoute from '../../src/app/(tabs)/credito';
import InvestmentsRoute from '../../src/app/(tabs)/investimentos';
import SettingsRoute from '../../src/app/configuracoes';
import appConfig from '../../app.json';

// Navigation is tested independently from the native SQLite bridge.
// Actual SQL is tested separately by scripts/test-database.mjs.
jest.mock('../../src/core/database/DatabaseProvider', () => ({
  DatabaseProvider: ({ children }: { children: ReactNode }) => children,
  useDatabase: () => null,
}));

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
