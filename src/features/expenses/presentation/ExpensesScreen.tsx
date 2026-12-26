import {
  cycleNeighbors,
  type Neighbors,
} from '../../financial-cycles/infrastructure/cycle-navigation';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { getAutomationService } from '../../automations/infrastructure/financial-automation-service';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import type { ExpenseTemplate } from '../../expense-templates/domain/expense-template';
import { ExpenseTemplateRepository } from '../../expense-templates/infrastructure/expense-template-repository';
import { QuickFavorites } from '../../expense-templates/presentation/QuickFavorites';
import { QuickNotice } from '../../expense-templates/presentation/QuickNotice';
import { useQuickActions } from '../../expense-templates/presentation/useQuickActions';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { PAYMENT_LABELS, summarizeExpenseAmounts, type Expense } from '../domain/expense';
import {
  DEFAULT_EXPENSE_FILTERS,
  filterExpenses,
  hasExpenseFilters,
  type ExpenseFilters as FilterState,
} from '../domain/expense-filters';
import { ExpenseRepository } from '../infrastructure/expense-repository';
import { InvestmentRepository } from '../../investments/infrastructure/investment-repository';
import { consumeSavedExpenseDate } from './expense-navigation';
import { ExpenseFilters } from './ExpenseFilters';

type Snapshot = {
  neighbors: Neighbors;
  cycle: FinancialCycle;
  expenses: Expense[];
  totalCents: number;
};
export default function ExpensesScreen() {
  const router = useRouter();
  const session = useDatabase();
  const automation = useMemo(() => getAutomationService(session), [session]);
  const repo = useMemo(() => new ExpenseRepository(session), [session]);
  const categoryRepo = useMemo(() => new CategoryRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const templatesRepo = useMemo(() => new ExpenseTemplateRepository(session), [session]);
  const [models, setModels] = useState<ExpenseTemplate[]>([]);
  const cycleRepo = useMemo(() => new CycleRuleRepository(session), [session]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState('');
  const [loadingState, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_EXPENSE_FILTERS });
  const investments = useMemo(() => new InvestmentRepository(session), [session]);
  const quick = useQuickActions(repo, () => setRevision((old) => old + 1), investments);
  const receiveNotice = quick.receiveNotice;
  const loading = loadingState || loadedRevision !== revision;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      receiveNotice();
      const savedDate = consumeSavedExpenseDate();
      if (savedDate !== null) {
        const target = savedDate === todayLocal() ? null : savedDate;
        setFilters({ ...DEFAULT_EXPENSE_FILTERS });
        if (target !== anchor) {
          setAnchor(target);
          return () => {
            active = false;
          };
        }
      }
      let sequence = 0;
      async function load(reconcile = false) {
        const request = ++sequence;
        try {
          if (reconcile) await automation.reconcile(todayLocal());
          if (!active || request !== sequence) return;
          const [rules, cats, accts, templates] = await Promise.all([
            cycleRepo.list(),
            categoryRepo.list(true),
            accountRepo.list(true),
            templatesRepo.list(),
          ]);
          const result = rules.length ? await repo.listForCycle(anchor ?? todayLocal()) : null;
          const neighbors = result
            ? await cycleNeighbors(session, 'expenses', result.cycle, todayLocal())
            : null;
          if (active && request === sequence) {
            setError('');
            if (neighbors && !neighbors.present && (neighbors.previous || neighbors.next)) {
              setAnchor(neighbors.previous ?? neighbors.next);
              return;
            }
            setConfigured(rules.length > 0);
            setSnapshot(result && neighbors ? { ...result, neighbors } : null);
            setCategories(cats);
            setAccounts(accts);
            setModels(templates);
          }
        } catch {
          if (active && request === sequence) {
            setSnapshot(null);
            setError('Não foi possível carregar os gastos.');
          }
        } finally {
          if (active && request === sequence) {
            setLoadedRevision(revision);
            setLoading(false);
          }
        }
      }
      const unsubscribe = automation.subscribe(() => {
        void load();
      });
      void load(true);
      return () => {
        active = false;
        unsubscribe();
      };
    }, [
      repo,
      cycleRepo,
      session,
      categoryRepo,
      accountRepo,
      templatesRepo,
      anchor,
      revision,
      receiveNotice,
      automation,
    ]),
  );

  const visible = useMemo(
    () => filterExpenses(snapshot?.expenses ?? [], filters, categories, accounts),
    [snapshot, filters, categories, accounts],
  );
  const filtered = hasExpenseFilters(filters);
  const amounts = summarizeExpenseAmounts(snapshot?.expenses ?? []);
  const header = (
    <View style={styles.header}>
      <View style={styles.row}>
        <AppText variant="title" style={styles.grow}>
          Gastos
        </AppText>
        {configured && !error && !loading ? (
          <CompactAction
            title="+ Novo gasto"
            disabled={quick.busy}
            filled
            accent
            onPress={() => router.push('/gasto-formulario')}
          />
        ) : null}
      </View>
      <View style={styles.secondaryActions}>
        {configured && !error && !loading ? (
          <CompactAction
            title="+ Aporte"
            disabled={quick.busy}
            accent
            onPress={() =>
              router.push({
                pathname: '/gasto-formulario',
                params: { tipo: 'aporte', origem: 'gastos' },
              })
            }
          />
        ) : null}
        <CompactAction
          title="Modelos de gastos rápidos"
          disabled={quick.busy}
          onPress={() => router.push('/gastos-rapidos')}
        />
      </View>
      <QuickNotice
        notice={quick.notice}
        error={quick.error}
        busy={quick.busy}
        onUndo={() => {
          void quick.undo();
        }}
        onDismiss={quick.dismiss}
      />
      {error ? (
        <>
          <AppText tone="error">{error}</AppText>
          <CompactAction title="Tentar novamente" onPress={() => setRevision((old) => old + 1)} />
        </>
      ) : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando gastos" color={colors.accent} />
      ) : null}
      {!loading && !error && configured === false ? (
        <AppCard style={styles.header}>
          <AppText>Configure o ciclo financeiro para registrar gastos.</AppText>
          <CompactAction
            title="Configurar ciclo"
            accent
            onPress={() => router.push('/configuracoes')}
          />
        </AppCard>
      ) : null}
      {!loading && !error && snapshot ? (
        <>
          <AppCard style={styles.header}>
            <View style={styles.row}>
              <CompactAction
                title="‹"
                accessibilityLabel="Ciclo anterior"
                disabled={quick.busy || !snapshot.neighbors.previous}
                onPress={() => {
                  setLoading(true);
                  setAnchor(snapshot.neighbors.previous);
                }}
              />
              <View style={styles.grow}>
                <AppText variant="label" style={styles.center}>
                  {String(snapshot.cycle.referenceMonth.month).padStart(2, '0')}/
                  {snapshot.cycle.referenceMonth.year}
                </AppText>
                <AppText variant="caption" tone="secondary" style={styles.center}>
                  {formatDateBR(snapshot.cycle.start)} – {formatDateBR(snapshot.cycle.endInclusive)}
                </AppText>
              </View>
              <CompactAction
                title="›"
                accessibilityLabel="Próximo ciclo"
                disabled={quick.busy || !snapshot.neighbors.next}
                onPress={() => {
                  setLoading(true);
                  setAnchor(snapshot.neighbors.next);
                }}
              />
            </View>
            <View style={styles.row}>
              <View style={styles.grow}>
                <AppText variant="caption" tone="secondary">
                  Total do ciclo
                </AppText>
                <AppText variant="title">{formatBRL(snapshot.totalCents)}</AppText>
              </View>
              {snapshot.neighbors.next &&
              anchor !== null &&
              (todayLocal() < snapshot.cycle.start ||
                todayLocal() >= snapshot.cycle.endExclusive) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voltar ao ciclo atual"
                  accessibilityState={{ disabled: quick.busy }}
                  disabled={quick.busy}
                  onPress={() => {
                    setLoading(true);
                    setAnchor(null);
                  }}
                  style={({ pressed }) => [styles.current, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="undo" color={colors.textSecondary} size={16} />
                  <AppText variant="caption" tone="secondary" style={styles.currentText}>
                    Voltar ao ciclo atual
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            {amounts.contributionCents > 0 ? (
              <View style={styles.secondaryActions}>
                <AppText variant="caption" tone="secondary">
                  Consumo: {formatBRL(amounts.consumptionCents)}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  Aportes: {formatBRL(amounts.contributionCents)}
                </AppText>
              </View>
            ) : null}
          </AppCard>
          <QuickFavorites
            models={models}
            busy={quick.busy}
            onActivate={(model) => {
              void quick.activate(model);
            }}
          />
          <AppText variant="heading">Histórico</AppText>
          <ExpenseFilters
            value={filters}
            onChange={setFilters}
            categories={categories}
            accounts={accounts}
          />
          {filtered ? (
            <AppText variant="caption" tone="secondary">
              {visible.length} de {snapshot.expenses.length} gastos
            </AppText>
          ) : null}
        </>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <FlatList
        data={loading || error ? [] : visible}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        style={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !loading && !error && snapshot ? (
            <AppText variant="caption" tone="secondary">
              {filtered && snapshot.expenses.length > 0
                ? 'Nenhum gasto encontrado.'
                : 'Nenhum gasto neste ciclo.'}
            </AppText>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Detalhes de ${item.name}`}
            disabled={quick.busy}
            accessibilityState={{ disabled: quick.busy }}
            onPress={() => router.push({ pathname: '/gasto-detalhes', params: { id: item.id } })}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={styles.row}>
              <AppText variant="label" style={styles.grow}>
                {item.name}
              </AppText>
              <AppText variant="label">{formatBRL(item.amountCents)}</AppText>
              <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textSecondary} />
            </View>
            <AppText variant="caption" tone="secondary">
              {item.kind === 'investment' ? 'Aporte · ' : ''}
              {formatDateBR(item.date)} ·{' '}
              {categories.find((c) => c.id === item.categoryId)?.name ?? 'Categoria indisponível'} ·{' '}
              {PAYMENT_LABELS[item.paymentMethod]}
              {item.accountId
                ? ` · ${accounts.find((a) => a.id === item.accountId)?.name ?? 'Conta indisponível'}`
                : ''}
            </AppText>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, alignItems: 'center' },
  list: { width: '100%', maxWidth: dimensions.contentMaxWidth },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  secondaryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  current: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: dimensions.minimumTouchTarget,
    maxWidth: '57%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  currentText: { flexShrink: 1 },
  item: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: dimensions.minimumTouchTarget,
    gap: spacing.xs,
  },
  pressed: { backgroundColor: colors.secondary },
  separator: { height: spacing.sm },
});
