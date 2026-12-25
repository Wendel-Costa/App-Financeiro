import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { addDays, formatDateBR, todayLocal } from '../../../core/dates/dates';
import { AppCard, AppText, BrandLogo, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { APP_INFO } from '../../../shared/constants/app-info';
import { colors, dimensions, radius, spacing } from '../../../theme';
import {
  automationFailure,
  getAutomationService,
} from '../../automations/infrastructure/financial-automation-service';
import type { ExpenseTemplate } from '../../expense-templates/domain/expense-template';
import { ExpenseTemplateRepository } from '../../expense-templates/infrastructure/expense-template-repository';
import { QuickFavorites } from '../../expense-templates/presentation/QuickFavorites';
import { QuickNotice } from '../../expense-templates/presentation/QuickNotice';
import { useQuickActions } from '../../expense-templates/presentation/useQuickActions';
import { ExpenseRepository } from '../../expenses/infrastructure/expense-repository';
import {
  FinancialSummaryRepository,
  type DashboardSnapshot,
} from '../../financial-summary/infrastructure/financial-summary-repository';
import { InvestmentRepository } from '../../investments/infrastructure/investment-repository';
import { ActivityCard, CategoriesCard, CurrentCards, PositionCard } from './DashboardCards';

export default function HomeScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new FinancialSummaryRepository(session), [session]);
  const automation = useMemo(() => getAutomationService(session), [session]);
  const templates = useMemo(() => new ExpenseTemplateRepository(session), [session]);
  const expenses = useMemo(() => new ExpenseRepository(session), [session]);
  const investments = useMemo(() => new InvestmentRepository(session), [session]);
  const [models, setModels] = useState<ExpenseTemplate[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [loadingState, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [automationError, setAutomationError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const loading = loadingState || loadedRevision !== revision;
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const quick = useQuickActions(expenses, refresh, investments);
  const receiveNotice = quick.receiveNotice;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      let reconciling = true;
      setLoading(true);
      setError('');
      receiveNotice();
      async function load() {
        const request = ++sequence;
        try {
          const [snapshot, favorites] = await Promise.all([
            repo.dashboard(todayLocal(), anchor),
            templates.list(),
          ]);
          if (active && request === sequence) {
            setData(snapshot);
            setModels(favorites);
            setError('');
          }
        } catch {
          if (active && request === sequence) {
            setData(null);
            setError('Não foi possível carregar a visão geral.');
          }
        } finally {
          if (active && request === sequence) {
            setLoadedRevision(revision);
            setLoading(false);
          }
        }
      }
      const unsubscribe = automation.subscribe((report) => {
        if (!active) return;
        setAutomationError(automationFailure(report));
        if (!reconciling) void load();
      });
      void (async () => {
        try {
          const result = await automation.reconcile(todayLocal());
          if (active) setAutomationError(automationFailure(result));
        } catch {
          if (active)
            setAutomationError(
              'Não foi possível conferir as automações financeiras. Tente novamente.',
            );
        } finally {
          reconciling = false;
          if (active) void load();
        }
      })();
      return () => {
        active = false;
        unsubscribe();
      };
    }, [anchor, revision, repo, templates, automation, receiveNotice]),
  );

  function select(date: string | null) {
    setLoading(true);
    setAnchor(date);
  }
  const income = () => router.push('/entradas');
  const busy = quick.busy || loading;
  return (
    <ScreenContainer>
      <View style={styles.header}>
        <BrandLogo size={48} />
        <AppText variant="title" style={styles.name}>
          {APP_INFO.name}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir configurações"
          disabled={quick.busy}
          accessibilityState={{ disabled: quick.busy }}
          onPress={() => router.push('/configuracoes')}
          style={({ pressed }) => [styles.settings, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" color={colors.accent} size={24} />
        </Pressable>
      </View>
      <View style={styles.header}>
        <AppText variant="heading" style={styles.name}>
          Visão geral
        </AppText>
        <CompactAction
          title="Relatórios"
          accessibilityLabel="Abrir relatórios"
          accent
          disabled={quick.busy}
          onPress={() => router.push('/relatorios')}
        />
      </View>
      <QuickNotice
        notice={quick.notice}
        error={quick.error}
        busy={quick.busy}
        onUndo={() => void quick.undo()}
        onDismiss={quick.dismiss}
      />
      {automationError ? (
        <AppCard style={styles.group}>
          <AppText tone="warning" accessibilityLiveRegion="polite">
            {automationError} Os valores podem estar desatualizados.
          </AppText>
          <CompactAction title="Reconciliar novamente" disabled={busy} onPress={refresh} />
        </AppCard>
      ) : null}
      {error ? (
        <AppCard style={styles.group}>
          <AppText tone="error" accessibilityLiveRegion="polite">
            {error}
          </AppText>
          <CompactAction title="Tentar novamente" disabled={busy} onPress={refresh} />
          {anchor !== null ? (
            <CompactAction title="Voltar ao ciclo atual" onPress={() => select(null)} />
          ) : null}
        </AppCard>
      ) : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando visão geral" color={colors.accent} />
      ) : null}
      {!loading && !error && !data ? (
        <AppCard style={styles.group}>
          <AppText>Configure o ciclo financeiro para acompanhar suas finanças.</AppText>
          <CompactAction
            title="Configurar ciclo"
            accent
            onPress={() => router.push('/configuracoes')}
          />
        </AppCard>
      ) : null}
      {!loading && !error && data ? (
        <>
          <AppCard style={styles.group}>
            <View style={styles.header}>
              <CompactAction
                title="‹"
                accessibilityLabel="Ciclo anterior"
                disabled={busy || data.cycle.start === '0001-01-01'}
                onPress={() => select(addDays(data.cycle.start, -1))}
              />
              <View style={styles.name}>
                <AppText variant="label" style={styles.center}>
                  {String(data.cycle.referenceMonth.month).padStart(2, '0')}/
                  {data.cycle.referenceMonth.year} · {data.closed ? 'Encerrado' : 'Atual'}
                </AppText>
                <AppText variant="caption" tone="secondary" style={styles.center}>
                  {formatDateBR(data.cycle.start)} – {formatDateBR(data.cycle.endInclusive)}
                </AppText>
              </View>
              <CompactAction
                title="›"
                accessibilityLabel="Próximo ciclo"
                disabled={busy || !data.closed}
                onPress={() =>
                  select(
                    data.cycle.endExclusive === data.currentCycleStart
                      ? null
                      : data.cycle.endExclusive,
                  )
                }
              />
            </View>
            {data.closed ? (
              <CompactAction
                title="Voltar ao ciclo atual"
                accent
                disabled={busy}
                onPress={() => select(null)}
              />
            ) : null}
          </AppCard>
          <PositionCard data={data} busy={busy} onIncome={income} />
          {data.closed ? (
            <AppText variant="caption" tone="secondary">
              Valores realizados até {formatDateBR(data.through)}, recalculados com as correções
              atuais. Reservas, limites e metas são exibidos somente no ciclo atual.
            </AppText>
          ) : (
            <>
              <View style={styles.actions}>
                <CompactAction
                  title="+ Novo gasto"
                  filled
                  accent
                  disabled={busy}
                  onPress={() => router.push('/gasto-formulario')}
                />
                <CompactAction
                  title="+ Registrar entrada"
                  accent
                  disabled={busy}
                  onPress={income}
                />
                <CompactAction
                  title="+ Aporte"
                  accent
                  disabled={busy}
                  onPress={() =>
                    router.push({
                      pathname: '/gasto-formulario',
                      params: { tipo: 'aporte', origem: 'investimentos' },
                    })
                  }
                />
              </View>
              <QuickFavorites
                models={models}
                busy={busy}
                onActivate={(model) => void quick.activate(model)}
              />
            </>
          )}
          <ActivityCard
            key={`activity-${data.cycle.id}`}
            data={data}
            busy={busy}
            onIncome={income}
          />
          <CategoriesCard key={`categories-${data.cycle.id}`} data={data} />
          <CurrentCards
            data={data}
            busy={busy}
            onFixed={() => router.navigate('/gastos-fixos')}
            onCredit={() => router.navigate('/credito')}
            onInvestments={() => router.navigate('/investimentos')}
            onInvoice={(id) => router.push({ pathname: '/fatura', params: { id } })}
          />
        </>
      ) : (
        <CompactAction title="+ Registrar entrada" accent disabled={quick.busy} onPress={income} />
      )}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
  settings: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.secondary },
  group: { gap: spacing.sm },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
});
