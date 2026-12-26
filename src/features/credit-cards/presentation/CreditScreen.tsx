import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import {
  INVOICE_STATUS_LABELS,
  type InvoiceStatus,
} from '../../credit-invoices/domain/credit-cycle';
import { readOverview, useCreditData } from '../../credit-invoices/presentation/useCreditData';
import { creditOverview, type InvoiceGroup, type OverviewItem } from '../domain/credit-overview';
import { CreditSummary } from './CreditSummary';

const filters = [
  ['open', 'Abertas'],
  ['closed', 'Fechadas'],
  ['overdue', 'Vencidas'],
] as const;

function InvoiceRow({ item }: { item: OverviewItem }) {
  const router = useRouter();
  const { card, status, paidOn } = item;
  const dateLabel = paidOn
    ? 'Paga em ' + formatDateBR(paidOn)
    : 'Vence ' + formatDateBR(item.dueDate);
  const period =
    item.period === 'current' ? 'Ciclo atual' : item.period === 'future' ? 'Ciclo futuro' : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Fatura ${card.name} ${formatDateBR(item.closingDate)}`}
      accessibilityHint={`${dateLabel}. ${formatBRL(item.totalCents)}. ${INVOICE_STATUS_LABELS[status]}`}
      onPress={() => router.push({ pathname: '/fatura', params: { id: item.id } })}
      style={({ pressed }) => [styles.invoice, pressed && styles.pressed]}
    >
      <View style={[styles.marker, { backgroundColor: card.color ?? colors.border }]} />
      <View style={styles.grow}>
        <View style={styles.line}>
          <AppText variant="label" style={styles.name}>
            {card.name}
            {card.archived ? ' · Arquivado' : ''}
          </AppText>
          <AppText variant="label" style={styles.amount}>
            {formatBRL(item.totalCents)}
          </AppText>
        </View>
        <View style={styles.line}>
          <AppText variant="caption" tone="secondary">
            {dateLabel}
          </AppText>
          <AppText
            variant="caption"
            tone={status === 'overdue' ? 'error' : status === 'paid' ? 'success' : 'secondary'}
          >
            {status === 'closed' ? 'Fechada' : INVOICE_STATUS_LABELS[status]}
          </AppText>
        </View>
        {!paidOn && period && status !== 'overdue' ? (
          <AppText variant="caption" tone="secondary">
            {period}
          </AppText>
        ) : null}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textSecondary} />
    </Pressable>
  );
}

export default function CreditScreen() {
  const router = useRouter();
  const { data, error, warning, retry } = useCreditData(readOverview);
  const [selectedId, select] = useState<string | null>(null);
  const [group, setGroup] = useState<InvoiceGroup>('pending');
  const [status, setStatus] = useState<InvoiceStatus | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const result = useMemo(() => {
    if (!data) return null;
    try {
      return {
        overview: creditOverview(
          data.cards,
          data.limits,
          data.invoices,
          data.rules,
          data.today,
          selectedId,
        ),
      };
    } catch (err) {
      return {
        issue: err instanceof Error ? err.message : 'Não foi possível calcular os limites.',
      };
    }
  }, [data, selectedId]);
  const overview = result?.overview;
  const selected = overview?.selected;
  const bank = data?.accounts.find((account) => account.id === selected?.accountId);
  const problem = error || result?.issue || warning;
  const cards = data?.cards ?? [];
  const items = overview?.[group] ?? [];
  const canFilter = group === 'pending' && new Set(items.map((item) => item.status)).size > 1;
  const activeStatus = canFilter && items.some((item) => item.status === status) ? status : null;
  const visible = activeStatus ? items.filter((item) => item.status === activeStatus) : items;
  const header = (
    <View style={styles.header}>
      <View style={styles.row}>
        <AppText variant="title" style={styles.grow}>
          Crédito
        </AppText>
        <CompactAction title="+ Novo cartão" onPress={() => router.push('/cartao-formulario')} />
        {cards.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gerenciar cartões"
            onPress={() => router.push('/cartoes')}
            style={({ pressed }) => [styles.manage, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name="tune-variant" size={22} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {problem ? (
        <View>
          <AppText tone="error">{problem}</AppText>
          <CompactAction title="Tentar novamente" onPress={retry} />
        </View>
      ) : null}
      {!data && !error ? (
        <ActivityIndicator accessibilityLabel="Carregando cartões" color={colors.accent} />
      ) : null}
      {data && !cards.length ? <AppText tone="secondary">Nenhum cartão cadastrado.</AppText> : null}
      {cards.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          {[null, ...cards].map((card) => {
            const active = (selected?.id ?? null) === (card?.id ?? null);
            const title = card ? card.name + (card.archived ? ' · Arquivado' : '') : 'Todos';
            return (
              <Pressable
                key={card?.id ?? 'all'}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.choice,
                  active && styles.chosen,
                  pressed && styles.pressed,
                ]}
                onPress={() => {
                  select(card?.id ?? null);
                  setFilterOpen(false);
                  setStatus(null);
                }}
              >
                {card ? (
                  <View
                    style={[styles.dot, { backgroundColor: card.color ?? colors.textSecondary }]}
                  />
                ) : null}
                <AppText variant="label" tone={active ? 'primary' : 'secondary'}>
                  {title}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {overview && data && cards.length > 0 ? (
        <>
          <CreditSummary overview={overview} bank={bank?.name} />
          {data.invoices.some((i) => i.paidOn !== null) && data.cash !== null && data.cash < 0 ? (
            <AppText tone="error" accessibilityLiveRegion="polite">
              Déficit estimado em caixa: {formatBRL(-data.cash)}
            </AppText>
          ) : null}
          {data.invoices.some((i) => i.paidOn !== null) && data.cash === null ? (
            <AppText variant="caption" tone="secondary">
              Saldo em caixa indisponível.
            </AppText>
          ) : null}
          <View style={styles.line}>
            <AppText variant="heading">Faturas</AppText>
            {overview.overdueCents > 0 && group === 'pending' ? (
              <AppText variant="caption" tone="error">
                Em atraso · {formatBRL(overview.overdueCents)}
              </AppText>
            ) : null}
          </View>
          <View style={styles.segments}>
            {(['pending', 'paid'] as const).map((key) => {
              const label = key === 'pending' ? 'Pendentes' : 'Pagas';
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: group === key }}
                  onPress={() => {
                    setGroup(key);
                    setFilterOpen(false);
                    setStatus(null);
                  }}
                  style={({ pressed }) => [
                    styles.segment,
                    group === key && styles.active,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText variant="label" tone={group === key ? 'primary' : 'secondary'}>
                    {label} · {overview[key].length}
                  </AppText>
                </Pressable>
              );
            })}
            {canFilter ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Filtrar por situação"
                accessibilityState={{ expanded: filterOpen }}
                style={styles.manage}
                onPress={() => {
                  setFilterOpen((value) => !value);
                  setStatus(null);
                }}
              >
                <MaterialCommunityIcons
                  name={filterOpen ? 'close' : 'filter-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </Pressable>
            ) : null}
          </View>
          {filterOpen && canFilter ? (
            <View style={styles.filterRow}>
              {filters
                .filter(([key]) => items.some((item) => item.status === key))
                .map(([key, title]) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activeStatus === key }}
                    onPress={() => setStatus(activeStatus === key ? null : key)}
                    style={[styles.choice, activeStatus === key && styles.chosen]}
                  >
                    <AppText variant="label" tone={activeStatus === key ? 'primary' : 'secondary'}>
                      {title}
                    </AppText>
                  </Pressable>
                ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        data={visible}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          overview && cards.length > 0 ? (
            <AppText tone="secondary">
              {group === 'pending' ? 'Nenhuma fatura pendente.' : 'Nenhuma fatura paga.'}
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) => <InvoiceRow item={item} />}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, alignItems: 'center' },
  list: { width: '100%', maxWidth: dimensions.contentMaxWidth },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { gap: spacing.md, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  grow: { flex: 1, gap: spacing.xs },
  manage: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  filters: { gap: spacing.md },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    minHeight: dimensions.minimumTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  chosen: { borderBottomColor: colors.accent },
  dot: { width: 8, height: 8, borderRadius: 4 },
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  segments: {
    flexDirection: 'row',
    padding: 3,
    backgroundColor: colors.secondary,
    borderRadius: radius.md,
  },
  segment: {
    flex: 1,
    minHeight: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Math.max(2, radius.md - 2),
  },
  active: { backgroundColor: colors.surface },
  pressed: { opacity: 0.6 },
  invoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  marker: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  amount: { fontVariant: ['tabular-nums'], flexShrink: 1 },
  name: { flexShrink: 1 },
});
