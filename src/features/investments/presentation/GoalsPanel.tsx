import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { goalDeadlineLabel, type GoalFilter, type InvestmentGoal } from '../domain/investment-goal';
import { GoalRepository } from '../infrastructure/goal-repository';

export function GoalsPanel({
  today,
  filter,
  onFilter,
}: {
  today: string;
  filter: GoalFilter;
  onFilter: (filter: GoalFilter) => void;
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
        Metas não movimentam saldo. A vinculação de aportes ainda não está disponível.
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
          {visible.slice(0, limit).map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={'Meta ' + item.name}
              accessibilityValue={{
                text:
                  'Valor-alvo ' +
                  formatBRL(item.targetCents) +
                  ' · ' +
                  goalDeadlineLabel(item, today),
              }}
              onPress={() => router.push({ pathname: '/meta-formulario', params: { id: item.id } })}
              style={({ pressed }) => [
                styles.item,
                filter === 'archived' && styles.archived,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.row}>
                <AppText variant="label" style={styles.grow}>
                  {item.name}
                </AppText>
                <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
              </View>
              <AppText variant="heading">{formatBRL(item.targetCents)}</AppText>
              <AppText variant="caption" tone="secondary">
                {goalDeadlineLabel(item, today)}
              </AppText>
            </Pressable>
          ))}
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
