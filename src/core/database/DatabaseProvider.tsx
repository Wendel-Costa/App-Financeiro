import { openDatabaseAsync } from 'expo-sqlite';
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';

import { AppButton } from '../../shared/components/AppButton';
import { AppText } from '../../shared/components/AppText';
import { colors, dimensions, spacing } from '../../theme';
import { todayLocal } from '../dates/dates';
import {
  automationFailure,
  getAutomationService,
  type AutomationReport,
} from '../../features/automations/infrastructure/financial-automation-service';
import { DATABASE_NAME, DatabaseSession, initializeDatabase } from './database';

const DatabaseContext = createContext<DatabaseSession | null>(null);
const RestoreRefreshContext = createContext<() => void>(() => undefined);

export function useRestoreRefresh(): () => void {
  return useContext(RestoreRefreshContext);
}

type DatabaseState =
  { status: 'loading' } | { status: 'ready'; session: DatabaseSession } | { status: 'error' };

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [viewGeneration, setViewGeneration] = useState(0);
  const refreshAfterRestore = useCallback(() => setViewGeneration((value) => value + 1), []);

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
    const service = getAutomationService(state.session);
    let mounted = true;
    let lastWarning = '';
    function onReport(report: AutomationReport) {
      if (!mounted) return;
      const warnings = report.status === 'success' ? report.warnings : [];
      const first = warnings[0];
      const message =
        automationFailure(report) ||
        (first
          ? first.name +
            ' — ' +
            first.message +
            (warnings.length > 1 ? ' Outras pendências: ' + (warnings.length - 1) + '.' : '')
          : '');
      // Repeated retries with the same warning do not interrupt the user every minute.
      if (message === lastWarning) return;
      lastWarning = message;
      if (message) Alert.alert('Automações financeiras', message);
    }
    const unsubscribe = service.subscribe(onReport);
    if (service.latest) onReport(service.latest);
    const reconcile = () => {
      void service.reconcile(todayLocal());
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
      unsubscribe();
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

  return (
    <DatabaseContext.Provider value={state.session}>
      <RestoreRefreshContext.Provider value={refreshAfterRestore}>
        <Fragment key={viewGeneration}>{children}</Fragment>
      </RestoreRefreshContext.Provider>
    </DatabaseContext.Provider>
  );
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
