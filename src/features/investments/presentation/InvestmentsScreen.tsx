import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { InvestmentRepository } from '../infrastructure/investment-repository';

type Overview = Awaited<ReturnType<InvestmentRepository['overview']>>;
export default function InvestmentsScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repos = useMemo(
    () => ({
      investments: new InvestmentRepository(session),
      cycles: new CycleRuleRepository(session),
    }),
    [session],
  );
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [configured, setConfigured] = useState(false);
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
          const rules = await repos.cycles.list();
          const overview = rules.length ? await repos.investments.overview(todayLocal()) : null;
          if (active && request === sequence) {
            setConfigured(rules.length > 0);
            setData(overview);
          }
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
        void load();
      };
      void load();
      return () => {
        active = false;
        refresh.current = null;
      };
    }, [repos]),
  );
  return (
    <ScreenContainer>
      <AppText variant="title">Investimentos</AppText>
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando investimentos" color={colors.accent} />
      ) : null}
      {error ? (
        <AppCard style={styles.group}>
          <AppText tone="error">{error}</AppText>
          <CompactAction title="Tentar novamente" onPress={() => refresh.current?.()} />
        </AppCard>
      ) : null}
      {!loading && !error && !configured ? (
        <AppCard style={styles.group}>
          <AppText>Configure o ciclo financeiro para registrar investimentos.</AppText>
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
            <AppText variant="caption" tone="secondary">
              Capital líquido investido
            </AppText>
            <AppText variant="title">{formatBRL(data.netCapitalCents)}</AppText>
            <Metric label="Total aportado" value={data.contributedCents} />
            <Metric label="Total resgatado" value={data.redeemedCents} />
            <AppText variant="caption" tone="secondary">
              Capital ao custo, sem estimativa de rentabilidade.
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
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="label">Patrimônio líquido registrado</AppText>
            <AppText variant="heading">
              {data.netWorthCents === null
                ? 'Saldo inicial não definido'
                : formatBRL(data.netWorthCents)}
            </AppText>
            <AppText variant="caption" tone="secondary">
              Caixa + capital líquido − dívida de cartão.
            </AppText>
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="heading">Aportes</AppText>
            {data.contributions.length === 0 ? (
              <AppText tone="secondary">Nenhum aporte registrado.</AppText>
            ) : null}
            {data.contributions.map((item) => (
              <Pressable
                key={item.expense.id}
                accessibilityRole="button"
                accessibilityLabel={'Aporte de ' + item.expense.name}
                style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                onPress={() =>
                  router.push({
                    pathname: '/gasto-detalhes',
                    params: { id: item.expense.id, origem: 'investimentos' },
                  })
                }
              >
                <View style={styles.split}>
                  <AppText variant="label" style={styles.grow}>
                    {item.expense.name}
                  </AppText>
                  <AppText variant="label">{formatBRL(item.expense.amountCents)}</AppText>
                  <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                </View>
                <AppText variant="caption" tone="secondary">
                  {formatDateBR(item.expense.date)} · Restante: {formatBRL(item.remainingCents)}
                  {item.expense.paymentMethod === 'credit' ? ' · Crédito' : ''}
                </AppText>
              </Pressable>
            ))}
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="heading">Resgates</AppText>
            {data.redemptions.length === 0 ? (
              <AppText tone="secondary">Nenhum resgate registrado.</AppText>
            ) : null}
            {data.redemptions.map((item) => {
              const name =
                data.contributions.find((c) => c.expense.id === item.contributionId)?.expense
                  .name ?? 'Aporte';
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={'Resgate de ' + name}
                  style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                  onPress={() =>
                    router.push({ pathname: '/resgate-formulario', params: { id: item.id } })
                  }
                >
                  <View style={styles.split}>
                    <AppText variant="label" style={styles.grow}>
                      {name}
                    </AppText>
                    <AppText variant="label">{formatBRL(item.amountCents)}</AppText>
                    <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                  </View>
                  <AppText variant="caption" tone="secondary">
                    {formatDateBR(item.date)}
                  </AppText>
                </Pressable>
              );
            })}
          </AppCard>
        </>
      ) : null}
    </ScreenContainer>
  );
}
function Metric({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.split}>
      <AppText variant="label" tone="secondary" style={styles.grow}>
        {label}
      </AppText>
      <AppText variant="label">{formatBRL(value)}</AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  split: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  item: {
    minHeight: dimensions.minimumTouchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  pressed: { backgroundColor: colors.secondary },
});
