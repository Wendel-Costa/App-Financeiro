import { openDatabaseAsync } from 'expo-sqlite';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';

import { AppButton } from '../../shared/components/AppButton';
import { AppText } from '../../shared/components/AppText';
import { colors, dimensions, spacing } from '../../theme';
import { todayLocal } from '../dates/dates';
import { InvoicePaymentRepository } from '../../features/credit-invoices/infrastructure/invoice-payment-repository';
import { IncomeRepository } from '../../features/income/infrastructure/income-repository';
import { DATABASE_NAME, DatabaseSession, initializeDatabase } from './database';

const DatabaseContext = createContext<DatabaseSession | null>(null);

type DatabaseState =
  { status: 'loading' } | { status: 'ready'; session: DatabaseSession } | { status: 'error' };

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    let session: DatabaseSession | undefined;

    async function start() {
      try {
        const connection = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
        try {
          await initializeDatabase(connection);
        } catch (error) {
          await connection.closeAsync().catch(() => undefined);
          throw error;
        }
        session = new DatabaseSession(connection);
        if (disposed) {
          await session.close();
          return;
        }
        setState({ status: 'ready', session });
      } catch {
        if (!disposed) {
          setState({ status: 'error' });
        }
      }
    }

    void start();
    return () => {
      disposed = true;
      if (session) {
        void session.close().catch(() => undefined);
      }
    };
  }, [attempt]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    const repo = new IncomeRepository(state.session);
    const payments = new InvoicePaymentRepository(state.session);
    let running = false;
    let mounted = true;
    let lastWarning = '';
    function warn(message: string) {
      if (!mounted || message === lastWarning) return;
      lastWarning = message;
      if (message) Alert.alert('Pagamentos pendentes', message);
    }
    const reconcile = () => {
      if (running) return;
      running = true;
      // The entries screen also reconciles and displays failures. Retry on resume.
      const today = todayLocal();
      void Promise.allSettled([repo.reconcileSalary(today), payments.reconcileScheduled(today)])
        .then(([, result]) => {
          if (result.status === 'rejected') {
            warn('Não foi possível conferir os pagamentos. O aplicativo tentará novamente.');
            return;
          }
          const { warnings } = result.value;
          const first = warnings[0];
          warn(
            first
              ? first.name +
                  ' — ' +
                  first.message +
                  (warnings.length > 1 ? ' Outras pendências: ' + (warnings.length - 1) + '.' : '')
              : '',
          );
        })
        .finally(() => {
          running = false;
        });
    };
    reconcile();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') reconcile();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') reconcile();
    }, 60000);
    return () => {
      mounted = false;
      subscription.remove();
      clearInterval(timer);
    };
  }, [state]);

  if (state.status === 'loading') {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={colors.accent} size="large" accessibilityLabel="Carregando" />
        <AppText tone="secondary">Preparando armazenamento local...</AppText>
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={styles.container}>
        <AppText variant="title" tone="error" style={styles.centered}>
          Não foi possível abrir o armazenamento
        </AppText>
        <AppText tone="secondary" style={styles.centered}>
          Tente novamente. Seus dados não serão apagados automaticamente.
        </AppText>
        <AppButton
          title="Tentar novamente"
          onPress={() => {
            setState({ status: 'loading' });
            setAttempt((previous) => previous + 1);
          }}
        />
      </View>
    );
  }

  return <DatabaseContext.Provider value={state.session}>{children}</DatabaseContext.Provider>;
}

export function useDatabase(): DatabaseSession {
  const session = useContext(DatabaseContext);
  if (!session) {
    throw new Error('useDatabase deve ser utilizado dentro de DatabaseProvider.');
  }
  return session;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: dimensions.screenPadding,
    gap: spacing.lg,
  },
  centered: {
    textAlign: 'center',
  },
});
