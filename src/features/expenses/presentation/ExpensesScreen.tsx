import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { addDays, formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { PAYMENT_LABELS, type Expense } from '../domain/expense';
import { expenseFromDraft, newExpenseDraft, type ExpenseDraft } from '../domain/expense-form';
import { ExpenseRepository } from '../infrastructure/expense-repository';
import { ExpenseForm } from './ExpenseForm';

type Snapshot = { cycle: FinancialCycle; expenses: Expense[]; totalCents: number };
export default function ExpensesScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseRepository(session), [session]);
  const categoryRepo = useMemo(() => new CategoryRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const cycleRepo = useMemo(() => new CycleRuleRepository(session), [session]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<ExpenseDraft | null>(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [loadingState, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  // Não exibe o resultado da consulta anterior enquanto uma atualização está pendente.
  const loading = loadingState || loadedRevision !== revision;
  const locked = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      async function load() {
        try {
          const [rules, cats, accts] = await Promise.all([
            cycleRepo.list(),
            categoryRepo.list(true),
            accountRepo.list(true),
          ]);
          const result = rules.length ? await repo.listForCycle(anchor ?? todayLocal()) : null;
          if (active) {
            setConfigured(rules.length > 0);
            setSnapshot(result);
            setCategories(cats);
            setAccounts(accts);
          }
        } catch {
          if (active) {
            setSnapshot(null);
            setError('Não foi possível carregar os gastos.');
          }
        } finally {
          if (active) {
            setLoadedRevision(revision);
            setLoading(false);
          }
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [repo, cycleRepo, categoryRepo, accountRepo, anchor, revision]),
  );
  function update(patch: Partial<ExpenseDraft>) {
    setDraft((old) => (old ? { ...old, ...patch } : old));
    setFormError('');
  }
  async function createNamed(kind: 'category' | 'account', name: string) {
    if (locked.current) throw new Error('Aguarde a operação atual.');
    locked.current = true;
    setBusy(true);
    try {
      if (kind === 'category') {
        const item = await categoryRepo.create(name);
        setCategories((old) => [...old, item]);
        update({ categoryId: item.id });
      } else {
        const item = await accountRepo.create(name);
        setAccounts((old) => [...old, item]);
        update({ accountId: item.id });
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!draft || locked.current) return;
    locked.current = true;
    setBusy(true);
    setFormError('');
    try {
      const today = todayLocal();
      const value = expenseFromDraft(draft, today);
      const saved = await repo.create(value, today);
      setDraft(null);
      setAnchor(saved.date === today ? null : saved.date);
      setRevision((old) => old + 1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar o gasto.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const blocked = busy || loading || draft !== null;
  const header = (
    <View style={styles.header}>
      <View style={styles.row}>
        <AppText variant="title" style={styles.grow}>
          Gastos
        </AppText>
        {configured && !error && !loading && !draft ? (
          <CompactAction
            title="+ Novo gasto"
            filled
            accent
            disabled={busy}
            onPress={() => {
              setDraft(newExpenseDraft(todayLocal()));
              setFormError('');
            }}
          />
        ) : null}
      </View>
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
        <AppCard style={styles.header}>
          <View style={styles.row}>
            <CompactAction
              title="‹"
              accessibilityLabel="Ciclo anterior"
              disabled={blocked || snapshot.cycle.start === '0001-01-01'}
              onPress={() => setAnchor(addDays(snapshot.cycle.start, -1))}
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
              disabled={blocked || snapshot.cycle.endExclusive > todayLocal()}
              onPress={() => setAnchor(snapshot.cycle.endExclusive)}
            />
          </View>
          <AppText variant="caption" tone="secondary">
            Total do ciclo
          </AppText>
          <AppText variant="title">{formatBRL(snapshot.totalCents)}</AppText>
          {anchor !== null ? (
            <CompactAction title="Ciclo atual" disabled={blocked} onPress={() => setAnchor(null)} />
          ) : null}
        </AppCard>
      ) : null}
      {draft ? (
        <AppCard>
          <ExpenseForm
            draft={draft}
            onChange={update}
            categories={categories}
            accounts={accounts}
            onCreateCategory={(name) => createNamed('category', name)}
            onCreateAccount={(name) => createNamed('account', name)}
            busy={busy}
            error={formError}
            onSave={() => {
              void save();
            }}
            onCancel={() => {
              setDraft(null);
              setFormError('');
            }}
          />
        </AppCard>
      ) : null}
      {!loading && !error && snapshot ? <AppText variant="heading">Histórico</AppText> : null}
    </View>
  );
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <FlatList
        data={loading || error ? [] : (snapshot?.expenses ?? [])}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        style={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !loading && !error && snapshot ? (
            <AppText variant="caption" tone="secondary">
              Nenhum gasto neste ciclo.
            </AppText>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Detalhes de ${item.name}`}
            disabled={blocked}
            accessibilityState={{ disabled: blocked }}
            onPress={() => router.push({ pathname: '/gasto-detalhes', params: { id: item.id } })}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={styles.row}>
              <AppText variant="label" style={styles.grow}>
                {item.name}
              </AppText>
              <AppText variant="label">{formatBRL(item.amountCents)}</AppText>
              <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
            </View>
            <AppText variant="caption" tone="secondary">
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
  grow: { flex: 1 },
  center: { textAlign: 'center' },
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
