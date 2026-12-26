import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { colors, dimensions, spacing } from '../../../theme';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import type { CreditOverview } from '../domain/credit-overview';

function range(cycle: FinancialCycle) {
  return formatDateBR(cycle.start).slice(0, 5) + ' – ' + formatDateBR(cycle.endInclusive);
}
function Amount({ label, amount, detail }: { label: string; amount: number; detail?: string }) {
  return (
    <View style={styles.pair}>
      <View style={styles.grow}>
        <AppText>{label}</AppText>
        {detail ? (
          <AppText variant="caption" tone="secondary">
            {detail}
          </AppText>
        ) : null}
      </View>
      <AppText variant="label" style={styles.number}>
        {formatBRL(amount)}
      </AppText>
    </View>
  );
}
export function CreditSummary({ overview, bank }: { overview: CreditOverview; bank?: string }) {
  const { selected, limits, forecast, archivedCents } = overview;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const percent = limits?.percent ?? 0;
  const bar = Math.min(100, percent);
  const accent = selected?.color ?? colors.accent;
  const usage =
    percent > 0 && percent < 0.1
      ? '< 0,1%'
      : percent.toFixed(1).replace(/\.0$/, '').replace('.', ',') + '%';
  return (
    <AppCard style={styles.card}>
      {selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Editar ' + selected.name}
          onPress={() =>
            router.push({ pathname: '/cartao-formulario', params: { id: selected.id } })
          }
          style={({ pressed }) => [styles.row, styles.touch, pressed && styles.dim]}
        >
          <MaterialCommunityIcons name="credit-card-outline" size={21} color={accent} />
          <View style={styles.grow}>
            <AppText variant="label">
              {selected.name}
              {selected.archived ? ' · Arquivado' : ''}
            </AppText>
            <AppText tone="secondary" variant="caption">
              {bank ? bank + ' · ' : ''}Fecha dia {selected.closingDay} · Vence dia{' '}
              {selected.dueDay}
            </AppText>
          </View>
          <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.textSecondary} />
        </Pressable>
      ) : null}
      {limits ? (
        <>
          <View style={styles.tight}>
            <AppText tone="secondary" variant="caption">
              Limite disponível
            </AppText>
            <AppText variant="title" style={styles.number}>
              {formatBRL(limits.availableCents)}
            </AppText>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Utilização do limite"
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(bar),
              text: limits.percent === null ? 'Sem limite' : usage,
            }}
            style={styles.track}
          >
            <View style={[styles.fill, { width: `${bar}%`, backgroundColor: accent }]} />
          </View>
          <View style={styles.figures}>
            <View style={styles.figure}>
              <AppText tone="secondary" variant="caption">
                Utilizado{limits.percent === null ? '' : ' · ' + usage}
              </AppText>
              <AppText variant="label" style={styles.number}>
                {formatBRL(limits.usedCents)}
              </AppText>
            </View>
            <View style={styles.figure}>
              <AppText tone="secondary" variant="caption">
                Limite total
              </AppText>
              <AppText variant="label" style={styles.number}>
                {formatBRL(limits.limitCents)}
              </AppText>
            </View>
          </View>
          {limits.excessCents > 0 ? (
            <AppText tone="error" variant="caption">
              Acima do limite em {formatBRL(limits.excessCents)}
            </AppText>
          ) : null}
        </>
      ) : (
        <AppText tone="secondary">Nenhum cartão ativo nesta seleção.</AppText>
      )}
      {archivedCents > 0 ? (
        <Amount label={selected ? 'Pendente' : 'Pendências de arquivados'} amount={archivedCents} />
      ) : null}
      {forecast ? (
        <View style={styles.forecast}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Faturas por ciclo"
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen((value) => !value)}
            style={({ pressed }) => [styles.row, styles.touch, pressed && styles.dim]}
          >
            <AppText variant="label" style={styles.grow}>
              Faturas por ciclo
            </AppText>
            <MaterialCommunityIcons
              name={open ? 'chevron-up' : 'chevron-down'}
              color={colors.textSecondary}
              size={17}
            />
          </Pressable>
          {open ? (
            <View style={styles.schedule}>
              <Amount
                label="Ciclo atual"
                detail={range(forecast.current)}
                amount={forecast.currentCents}
              />
              <Amount
                label="Próximo ciclo"
                detail={range(forecast.next)}
                amount={forecast.nextCents}
              />
              <Amount
                label="Total futuro"
                detail="Inclui o próximo ciclo"
                amount={forecast.futureCents}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </AppCard>
  );
}
const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  touch: { minHeight: dimensions.minimumTouchTarget },
  dim: { opacity: 0.6 },
  tight: { gap: spacing.xs },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  number: { fontVariant: ['tabular-nums'], flexShrink: 1 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  figure: { flexBasis: 125, flexGrow: 1, gap: spacing.xs },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  forecast: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginTop: spacing.xs,
    marginBottom: -spacing.sm,
  },
  schedule: { gap: spacing.md, paddingBottom: spacing.sm },
});
