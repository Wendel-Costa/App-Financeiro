import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { INVOICE_STATUS_LABELS, invoiceStatus } from '../domain/credit-cycle';
import { InvoicePaymentPanel } from './InvoicePaymentPanel';
import { readDetails, useCreditData } from './useCreditData';

export default function InvoiceDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const load = useCallback(
    (sources: Parameters<typeof readDetails>[0], today: string) =>
      readDetails(sources, today, typeof id === 'string' ? id : ''),
    [id],
  );
  const { data, error, warning, retry, payments, version } = useCreditData(load);
  const categories = useMemo(() => new Map(data?.categories.map((c) => [c.id, c.name])), [data]);
  const invoice = data?.invoice;
  const status = data ? invoiceStatus(data.invoice, data.today) : undefined;
  const cycle =
    data && data.rules.length
      ? resolveFinancialCycle(data.invoice.paidOn ?? data.invoice.dueDate, data.rules)
      : null;
  const header = (
    <View style={styles.header}>
      {error || warning ? (
        <View>
          <AppText tone="error">{error || warning}</AppText>
          <CompactAction title="Tentar novamente" onPress={retry} />
        </View>
      ) : null}
      {!data && !error ? (
        <ActivityIndicator accessibilityLabel="Carregando fatura" color={colors.accent} />
      ) : null}
      {data && invoice && status ? (
        <>
          <AppCard style={styles.card}>
            <View style={styles.line}>
              <AppText variant="label" style={styles.name}>
                {data.card.name}
                {data.card.archived ? ' · Arquivado' : ''}
              </AppText>
              <AppText
                variant="caption"
                tone={status === 'paid' ? 'success' : status === 'overdue' ? 'error' : 'secondary'}
              >
                {INVOICE_STATUS_LABELS[status]}
              </AppText>
            </View>
            <AppText variant="title" style={styles.amount}>
              {formatBRL(invoice.totalCents)}
            </AppText>
            <View style={styles.line}>
              <View style={styles.date}>
                <AppText variant="caption" tone="secondary">
                  Fechamento
                </AppText>
                <AppText variant="label">{formatDateBR(invoice.closingDate)}</AppText>
              </View>
              <View style={styles.date}>
                <AppText variant="caption" tone="secondary">
                  Vencimento
                </AppText>
                <AppText variant="label">{formatDateBR(invoice.dueDate)}</AppText>
              </View>
            </View>
            {cycle ? (
              <AppText variant="caption" tone="secondary">
                {invoice.paidOn ? 'Ciclo do pagamento' : 'Ciclo previsto'} ·{' '}
                {formatDateBR(cycle.start)} – {formatDateBR(cycle.endInclusive)}
              </AppText>
            ) : null}
            <InvoicePaymentPanel
              key={version}
              invoice={invoice}
              accounts={data.accounts}
              defaultAccountId={data.card.paymentAccountId}
              repo={payments}
            />
          </AppCard>
          <AppText variant="heading">Compras · {invoice.purchases.length}</AppText>
        </>
      ) : null}
    </View>
  );
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safe}>
      <FlatList
        contentContainerStyle={styles.content}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        data={invoice?.purchases ?? []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Detalhes de ' + item.name}
            accessibilityHint={formatBRL(item.amountCents) + ' · ' + formatDateBR(item.date)}
            onPress={() => router.push({ pathname: '/gasto-detalhes', params: { id: item.id } })}
            style={({ pressed }) => [styles.purchase, pressed && styles.pressed]}
          >
            <View style={styles.grow}>
              <View style={styles.line}>
                <AppText variant="label" style={styles.name}>
                  {item.name}
                </AppText>
                <AppText variant="label" style={styles.amount}>
                  {formatBRL(item.amountCents)}
                </AppText>
              </View>
              <AppText variant="caption" tone="secondary">
                {item.kind === 'investment' ? 'Aporte · ' : ''}
                {formatDateBR(item.date)} ·{' '}
                {categories.get(item.categoryId) ?? 'Categoria indisponível'}
              </AppText>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textSecondary} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, alignItems: 'center', backgroundColor: colors.background },
  list: { width: '100%', maxWidth: dimensions.contentMaxWidth },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { gap: spacing.lg, marginBottom: spacing.sm },
  card: { gap: spacing.md },
  grow: { flex: 1, gap: spacing.xs },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  date: { flexGrow: 1, flexBasis: 120, gap: spacing.xs },
  name: { flexShrink: 1 },
  amount: { fontVariant: ['tabular-nums'], flexShrink: 1 },
  purchase: {
    minHeight: dimensions.minimumTouchTarget,
    padding: spacing.md,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  pressed: { backgroundColor: colors.secondary },
});
