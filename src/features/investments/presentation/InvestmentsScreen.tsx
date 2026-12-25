import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { getAutomationService } from '../../automations/infrastructure/financial-automation-service';
import { addDays, formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { PAYMENT_LABELS } from '../../expenses/domain/expense';
import {
  resolveFinancialCycle,
  type FinancialCycleRule,
} from '../../financial-cycles/domain/financial-cycle';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  filterPortfolio,
  investmentMovements,
  summarizeInvestmentPeriod,
  type MovementFilter,
  type PortfolioFilter,
} from '../domain/investment-history';
import { InvestmentRepository } from '../infrastructure/investment-repository';
import type { GoalFilter } from '../domain/investment-goal';
import { GoalsPanel } from './GoalsPanel';
import { allocationTotals } from '../domain/investment-allocation';

type Overview = Awaited<ReturnType<InvestmentRepository['overview']>>;
type Snapshot = { overview: Overview; today: string; rules: readonly FinancialCycleRule[] };
type ViewMode = 'history' | 'portfolio' | 'goals';
const PAGE_SIZE = 30;
const views = [
  { id: 'history', label: 'Histórico' },
  { id: 'portfolio', label: 'Carteira' },
  { id: 'goals', label: 'Metas' },
] as const;
const movementFilters = [
  { id: 'all', label: 'Todas' },
  { id: 'contribution', label: 'Aportes' },
  { id: 'redemption', label: 'Resgates' },
] as const;
const portfolioFilters = [
  { id: 'active', label: 'Com saldo' },
  { id: 'redeemed', label: 'Resgatados' },
  { id: 'all', label: 'Todos' },
] as const;

export default function InvestmentsScreen() {
  const router = useRouter();
  const session = useDatabase();
  const automation = useMemo(() => getAutomationService(session), [session]);
  const repos = useMemo(
    () => ({
      investments: new InvestmentRepository(session),
      cycles: new CycleRuleRepository(session),
    }),
    [session],
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<ViewMode>('history');
  const [goalFilter, setGoalFilter] = useState<GoalFilter>('active');
  const [anchor, setAnchor] = useState<string | null>(null);
  const [allDates, setAllDates] = useState(false);
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');
  const [portfolioFilter, setPortfolioFilter] = useState<PortfolioFilter>('active');
  const [historyLimit, setHistoryLimit] = useState(PAGE_SIZE);
  const [portfolioLimit, setPortfolioLimit] = useState(PAGE_SIZE);
  const refresh = useRef<(() => void) | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      async function load(reconcile = false) {
        const request = ++sequence;
        const today = todayLocal();
        if (reconcile) setLoading(true);
        setError('');
        try {
          if (reconcile) await automation.reconcile(today);
          if (!active || request !== sequence) return;
          const rules = await repos.cycles.list();
          const overview = rules.length ? await repos.investments.overview(today, true) : null;
          if (active && request === sequence)
            setSnapshot(overview ? { overview, today, rules } : null);
        } catch (err) {
          if (active && request === sequence)
            setError(
              err instanceof Error ? err.message : 'Não foi possível carregar os investimentos.',
            );
        } finally {
          if (active && request === sequence) setLoading(false);
        }
      }
      refresh.current = () => {
        void load(true);
      };
      const unsubscribe = automation.subscribe(() => {
        void load();
      });
      void load(true);
      return () => {
        active = false;
        refresh.current = null;
        unsubscribe();
      };
    }, [repos, automation]),
  );
  const data = snapshot?.overview;
  const allocation = useMemo(
    () => allocationTotals(data?.contributions ?? [], data?.allocations ?? []),
    [data],
  );
  const movements = useMemo(
    () => (data ? investmentMovements(data.contributions, data.redemptions) : []),
    [data],
  );
  const cycle = useMemo(
    () =>
      snapshot
        ? resolveFinancialCycle(
            anchor && anchor <= snapshot.today ? anchor : snapshot.today,
            snapshot.rules,
          )
        : null,
    [snapshot, anchor],
  );
  const period = useMemo(
    () => summarizeInvestmentPeriod(movements, allDates ? null : cycle),
    [movements, allDates, cycle],
  );
  const visibleMovements = period.items.filter(
    (item) => movementFilter === 'all' || item.kind === movementFilter,
  );
  const portfolio = useMemo(
    () => filterPortfolio(data?.contributions ?? [], portfolioFilter),
    [data, portfolioFilter],
  );
  function move(target: string | null) {
    setAnchor(target);
    setHistoryLimit(PAGE_SIZE);
  }
  function openContribution(id: string) {
    router.push({ pathname: '/gasto-detalhes', params: { id, origem: 'investimentos' } });
  }
  return (
    <ScreenContainer>
      <AppText variant="title">Investimentos</AppText>
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando investimentos" color={colors.accent} />
      ) : null}
      {error ? (
        <AppCard style={styles.group}>
          <AppText tone="error" accessibilityLiveRegion="polite">
            {error}
          </AppText>
          <CompactAction title="Tentar novamente" onPress={() => refresh.current?.()} />
        </AppCard>
      ) : null}
      {!loading && !error && !snapshot ? (
        <AppCard style={styles.group}>
          <AppText>Configure o ciclo financeiro para registrar investimentos.</AppText>
          <CompactAction
            title="Configurar ciclo"
            accent
            onPress={() => router.push('/configuracoes')}
          />
        </AppCard>
      ) : null}
      {!loading && !error && snapshot && data && cycle ? (
        <>
          <AppCard variant="highlight" style={styles.group}>
            <AppText variant="caption" tone="secondary">
              Capital líquido atual
            </AppText>
            <AppText
              variant="title"
              accessibilityLabel={'Capital líquido atual: ' + formatBRL(data.netCapitalCents)}
            >
              {formatBRL(data.netCapitalCents)}
            </AppText>
            <AppText variant="caption" tone="secondary">
              Capital ao custo, sem rentabilidade estimada.
            </AppText>
            <View style={styles.actions}>
              <CompactAction
                title="+ Aporte"
                filled
                accent
                onPress={() =>
                  router.push({
                    pathname: '/gasto-formulario',
                    params: { tipo: 'aporte', origem: 'investimentos' },
                  })
                }
              />
              <CompactAction
                title="+ Resgate"
                filled
                disabled={data.netCapitalCents === 0}
                onPress={() => router.push('/resgate-formulario')}
              />
            </View>
            <View style={styles.divider} />
            <Metric label="Total aportado" value={data.contributedCents} />
            <Metric label="Total resgatado" value={data.redeemedCents} />
            <Metric label="Vinculado a metas" value={allocation.allocatedCents} />
            <Metric label="Sem vínculo" value={allocation.unallocatedCents} />
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="label">Patrimônio líquido atual (registrado)</AppText>
            <AppText variant="heading">
              {data.netWorthCents === null
                ? 'Saldo inicial não definido'
                : formatBRL(data.netWorthCents)}
            </AppText>
            <AppText variant="caption" tone="secondary">
              Caixa + capital líquido − dívida de cartão.
            </AppText>
          </AppCard>
          <Options options={views} value={view} onChange={setView} />
          {view === 'goals' ? (
            <GoalsPanel
              today={snapshot.today}
              filter={goalFilter}
              onFilter={setGoalFilter}
              allocations={data.allocations}
              contributions={data.contributions}
              byGoal={allocation.byGoal}
              onAllocate={() => {
                setPortfolioFilter('active');
                setView('portfolio');
              }}
            />
          ) : view === 'history' ? (
            <AppCard style={styles.group}>
              <View style={styles.split}>
                <AppText variant="heading" style={styles.grow}>
                  Movimentações
                </AppText>
                <CompactAction
                  title={allDates ? 'Por ciclo' : 'Todo o histórico'}
                  onPress={() => {
                    setAllDates(!allDates);
                    setHistoryLimit(PAGE_SIZE);
                  }}
                />
              </View>
              {!allDates ? (
                <>
                  <View style={styles.split}>
                    <CompactAction
                      title="‹"
                      accessibilityLabel="Ciclo anterior"
                      disabled={!movements.some((item) => item.date < cycle.start)}
                      onPress={() => move(addDays(cycle.start, -1))}
                    />
                    <View style={styles.grow}>
                      <AppText variant="label" style={styles.center}>
                        {String(cycle.referenceMonth.month).padStart(2, '0')}/
                        {cycle.referenceMonth.year}
                      </AppText>
                      <AppText variant="caption" tone="secondary" style={styles.center}>
                        {formatDateBR(cycle.start)} – {formatDateBR(cycle.endInclusive)}
                      </AppText>
                    </View>
                    <CompactAction
                      title="›"
                      accessibilityLabel="Próximo ciclo"
                      disabled={cycle.endExclusive > snapshot.today}
                      onPress={() => move(cycle.endExclusive)}
                    />
                  </View>
                  {cycle.endExclusive <= snapshot.today ? (
                    <CompactAction title="Voltar ao ciclo atual" onPress={() => move(null)} />
                  ) : null}
                </>
              ) : (
                <AppText variant="caption" tone="secondary">
                  Todos os registros até hoje
                </AppText>
              )}
              <Metric label="Aportes no período" value={period.contributedCents} />
              <Metric label="Resgates no período" value={period.redeemedCents} />
              <Metric label="Variação do capital" value={period.netMovementCents} />
              <View style={styles.divider} />
              <Options
                options={movementFilters}
                value={movementFilter}
                onChange={(value) => {
                  setMovementFilter(value);
                  setHistoryLimit(PAGE_SIZE);
                }}
              />
              {!visibleMovements.length ? (
                <AppText tone="secondary">
                  {period.items.length
                    ? 'Nenhuma movimentação neste filtro.'
                    : 'Nenhuma movimentação no período.'}
                </AppText>
              ) : null}
              {visibleMovements.slice(0, historyLimit).map((item) => (
                <Pressable
                  key={item.kind + ':' + item.id}
                  accessibilityRole="button"
                  accessibilityLabel={
                    (item.kind === 'contribution' ? 'Aporte de ' : 'Resgate de ') + item.name
                  }
                  accessibilityValue={{
                    text: formatBRL(item.amountCents) + ' · ' + formatDateBR(item.date),
                  }}
                  style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                  onPress={() => {
                    if (item.kind === 'contribution') openContribution(item.id);
                    else router.push({ pathname: '/resgate-formulario', params: { id: item.id } });
                  }}
                >
                  <View style={styles.split}>
                    <AppText variant="label" style={styles.grow}>
                      {item.name}
                    </AppText>
                    <AppText
                      variant="label"
                      tone={item.kind === 'contribution' ? 'success' : 'primary'}
                      style={styles.amount}
                    >
                      {item.kind === 'contribution' ? '+' : '−'}
                      {formatBRL(item.amountCents)}
                    </AppText>
                    <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                  </View>
                  <AppText variant="caption" tone="secondary">
                    {item.kind === 'contribution'
                      ? 'Aporte · ' + PAYMENT_LABELS[item.paymentMethod]
                      : 'Resgate'}{' '}
                    · {formatDateBR(item.date)}
                  </AppText>
                </Pressable>
              ))}
              {visibleMovements.length > historyLimit ? (
                <CompactAction
                  title="Mostrar mais movimentações"
                  onPress={() => setHistoryLimit((n) => n + PAGE_SIZE)}
                />
              ) : null}
            </AppCard>
          ) : (
            <AppCard style={styles.group}>
              <AppText variant="heading">Aportes registrados</AppText>
              <Options
                options={portfolioFilters}
                value={portfolioFilter}
                onChange={(value) => {
                  setPortfolioFilter(value);
                  setPortfolioLimit(PAGE_SIZE);
                }}
              />
              {!portfolio.length ? (
                <AppText tone="secondary">
                  {!data.contributions.length
                    ? 'Nenhum aporte registrado.'
                    : portfolioFilter === 'active'
                      ? 'Nenhum aporte com saldo.'
                      : 'Nenhum aporte neste filtro.'}
                </AppText>
              ) : null}
              {portfolio.slice(0, portfolioLimit).map((item) => (
                <View key={item.expense.id} style={styles.item}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Aporte de ' + item.expense.name}
                    accessibilityValue={{
                      text:
                        'Saldo ' +
                        formatBRL(item.remainingCents) +
                        ' · ' +
                        formatDateBR(item.expense.date) +
                        ' · Aportado ' +
                        formatBRL(item.expense.amountCents) +
                        ' · Resgatado ' +
                        formatBRL(item.redeemedCents) +
                        ' · Vinculado ' +
                        formatBRL(allocation.byContribution.get(item.expense.id) ?? 0),
                    }}
                    style={({ pressed }) => [styles.portfolioDetails, pressed && styles.pressed]}
                    onPress={() => openContribution(item.expense.id)}
                  >
                    <View style={styles.split}>
                      <AppText variant="label" style={styles.grow}>
                        {item.expense.name}
                      </AppText>
                      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                    </View>
                    <AppText variant="caption" tone="secondary">
                      {formatDateBR(item.expense.date)} ·{' '}
                      {PAYMENT_LABELS[item.expense.paymentMethod]}
                    </AppText>
                    <Metric label="Aportado" value={item.expense.amountCents} />
                    <Metric label="Resgatado" value={item.redeemedCents} />
                    <Metric label="Saldo do aporte" value={item.remainingCents} />
                    <Metric
                      label="Vinculado"
                      value={allocation.byContribution.get(item.expense.id) ?? 0}
                    />
                    <Metric
                      label="Sem vínculo no aporte"
                      value={
                        item.remainingCents - (allocation.byContribution.get(item.expense.id) ?? 0)
                      }
                    />
                  </Pressable>
                  {item.remainingCents > 0 ? (
                    <View style={styles.actions}>
                      <CompactAction
                        title="Alocar"
                        accessibilityLabel={'Alocar ' + item.expense.name}
                        accent
                        filled
                        onPress={() =>
                          router.push({
                            pathname: '/alocacao-formulario',
                            params: { aporteId: item.expense.id },
                          })
                        }
                      />
                      <CompactAction
                        title="Resgatar"
                        accessibilityLabel={'Resgatar de ' + item.expense.name}
                        accent
                        onPress={() =>
                          router.push({
                            pathname: '/resgate-formulario',
                            params: { aporteId: item.expense.id },
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))}
              {portfolio.length > portfolioLimit ? (
                <CompactAction
                  title="Mostrar mais aportes"
                  onPress={() => setPortfolioLimit((n) => n + PAGE_SIZE)}
                />
              ) : null}
            </AppCard>
          )}
        </>
      ) : null}
    </ScreenContainer>
  );
}

function Options<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.actions}>
      {options.map((option) => (
        <Pressable
          key={option.id}
          accessibilityRole="button"
          accessibilityLabel={option.label}
          accessibilityState={{ selected: value === option.id }}
          onPress={() => onChange(option.id)}
          style={({ pressed }) => [
            styles.option,
            value === option.id && styles.selected,
            pressed && styles.pressed,
          ]}
        >
          <AppText variant="label" tone={value === option.id ? 'accent' : 'secondary'}>
            {option.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.split} accessible accessibilityLabel={label + ': ' + formatBRL(value)}>
      <AppText variant="label" tone="secondary" style={styles.grow}>
        {label}
      </AppText>
      <AppText variant="label" style={styles.amount}>
        {formatBRL(value)}
      </AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  split: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  amount: { flexShrink: 1, textAlign: 'right' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  item: {
    minHeight: dimensions.minimumTouchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  portfolioDetails: {
    gap: spacing.xs,
    minHeight: dimensions.minimumTouchTarget,
    borderRadius: radius.sm,
  },
  option: {
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  selected: { backgroundColor: colors.secondary, borderColor: colors.accent },
  pressed: { opacity: 0.75 },
});
