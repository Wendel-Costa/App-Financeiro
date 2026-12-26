import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { goalDeadlineLabel, type GoalFilter, type InvestmentGoal } from '../domain/investment-goal';
import { goalProgress, type InvestmentAllocation } from '../domain/investment-allocation';
import type { Contribution } from '../domain/investment';
import { GoalRepository } from '../infrastructure/goal-repository';

export function GoalsPanel({
  today,
  filter,
  onFilter,
  allocations,
  contributions,
  byGoal,
  onAllocate,
}: {
  today: string;
  filter: GoalFilter;
  onFilter: (filter: GoalFilter) => void;
  allocations: readonly InvestmentAllocation[];
  contributions: readonly Contribution[];
  byGoal: ReadonlyMap<string, number>;
  onAllocate: () => void;
}) {
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new GoalRepository(session), [session]);
  const [items, setItems] = useState<InvestmentGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(30);
  const refresh = useRef<(() => void) | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      async function load() {
        const request = ++sequence;
        setLoading(true);
        setError('');
        try {
          const goals = await repo.list();
          if (active && request === sequence) setItems(goals);
        } catch (err) {
          if (active && request === sequence)
            setError(err instanceof Error ? err.message : 'Não foi possível carregar as metas.');
        } finally {
          if (active && request === sequence) setLoading(false);
        }
      }
      refresh.current = () => {
        void load();
      };
      void load();
      return () => {
        active = false;
        refresh.current = null;
      };
    }, [repo]),
  );
  const visible = items.filter((item) => item.state === filter);
  const contributionNames = new Map(
    contributions.map((item) => [item.expense.id, item.expense.name]),
  );
  return (
    <AppCard style={styles.group}>
      <View style={styles.row}>
        <AppText variant="heading" style={styles.grow}>
          Metas financeiras
        </AppText>
        {!loading && !error ? (
          <CompactAction
            title="+ Meta"
            filled
            accent
            onPress={() => {
              onFilter('active');
              router.push('/meta-formulario');
            }}
          />
        ) : null}
      </View>
      <AppText variant="caption" tone="secondary">
        O capital vinculado continua investido; distribuir entre metas não movimenta saldo.
      </AppText>
      <View style={styles.row}>
        {(['active', 'archived'] as const).map((state) => (
          <Pressable
            key={state}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === state }}
            onPress={() => {
              onFilter(state);
              setLimit(30);
            }}
            style={({ pressed }) => [
              styles.option,
              filter === state && styles.selected,
              pressed && styles.pressed,
            ]}
          >
            <AppText variant="label" tone={filter === state ? 'accent' : 'secondary'}>
              {state === 'active' ? 'Ativas' : 'Arquivadas'}
            </AppText>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando metas" color={colors.accent} />
      ) : null}
      {!loading && error ? (
        <>
          <AppText tone="error" accessibilityLiveRegion="polite">
            {error}
          </AppText>
          <CompactAction title="Tentar novamente" onPress={() => refresh.current?.()} />
        </>
      ) : null}
      {!loading && !error ? (
        <>
          {!visible.length ? (
            <AppText tone="secondary">
              {filter === 'active' ? 'Nenhuma meta ativa.' : 'Nenhuma meta arquivada.'}
            </AppText>
          ) : null}
          {filter === 'active' && visible.length ? (
            <CompactAction title="Alocar capital" accent onPress={onAllocate} />
          ) : null}
          {visible.slice(0, limit).map((item) => {
            const progress = goalProgress(item, byGoal.get(item.id) ?? 0, today);
            const sources = allocations.filter((a) => a.goalId === item.id && a.amountCents > 0);
            return (
              <View key={item.id} style={[styles.item, filter === 'archived' && styles.archived]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Meta ' + item.name}
                  accessibilityValue={{
                    text:
                      'Valor-alvo ' +
                      formatBRL(item.targetCents) +
                      ' · ' +
                      goalDeadlineLabel(item, today) +
                      ' · ' +
                      formatBRL(progress.allocatedCents) +
                      ' vinculados · ' +
                      progress.status,
                  }}
                  onPress={() =>
                    router.push({ pathname: '/meta-formulario', params: { id: item.id } })
                  }
                  style={({ pressed }) => [styles.details, pressed && styles.pressed]}
                >
                  <View style={styles.row}>
                    <AppText variant="label" style={styles.grow}>
                      {item.name}
                    </AppText>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={16}
                      color={colors.textSecondary}
                    />
                  </View>
                  <AppText variant="heading">
                    {formatBRL(progress.allocatedCents)} de {formatBRL(item.targetCents)}
                  </AppText>
                  <View
                    style={styles.track}
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={'Progresso de ' + item.name}
                    accessibilityValue={{ min: 0, max: 100, now: progress.percent }}
                  >
                    <View style={[styles.fill, { width: `${progress.percent}%` }]} />
                  </View>
                  <AppText
                    variant="label"
                    tone={progress.status === 'Concluída' ? 'success' : 'secondary'}
                  >
                    {progress.percent}% · {progress.status}
                  </AppText>
                  <AppText variant="caption" tone="secondary">
                    Falta: {formatBRL(progress.remainingCents)} · {goalDeadlineLabel(item, today)}
                  </AppText>
                </Pressable>
                {sources.length ? (
                  <AppText variant="caption" tone="secondary">
                    Aportes vinculados
                  </AppText>
                ) : null}
                {sources.map((a) => (
                  <CompactAction
                    key={a.id}
                    title={
                      (contributionNames.get(a.contributionId) ?? 'Aporte') +
                      ' · ' +
                      formatBRL(a.amountCents)
                    }
                    accessibilityLabel={
                      'Gerenciar vínculo de ' +
                      (contributionNames.get(a.contributionId) ?? 'Aporte') +
                      ' com ' +
                      item.name
                    }
                    onPress={() =>
                      router.push({
                        pathname: '/alocacao-formulario',
                        params: { aporteId: a.contributionId },
                      })
                    }
                  />
                ))}
              </View>
            );
          })}
          {visible.length > limit ? (
            <CompactAction title="Mostrar mais metas" onPress={() => setLimit((n) => n + 30)} />
          ) : null}
        </>
      ) : null}
    </AppCard>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  item: {
    minHeight: dimensions.minimumTouchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  details: { gap: spacing.xs, minHeight: dimensions.minimumTouchTarget },
  track: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.accent },
  archived: { backgroundColor: colors.background, padding: spacing.sm },
  option: {
    flex: 1,
    minHeight: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
  },
  selected: { backgroundColor: colors.secondary, borderColor: colors.accent },
  pressed: { opacity: 0.75 },
});
