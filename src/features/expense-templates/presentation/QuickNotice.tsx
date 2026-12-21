import { StyleSheet, View } from 'react-native';
import { formatBRL } from '../../../core/money/money';
import { AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, radius, spacing } from '../../../theme';
import type { Expense } from '../../expenses/domain/expense';
export function QuickNotice({
  notice,
  error,
  busy,
  onUndo,
  onDismiss,
}: {
  notice: Expense | null;
  error: string;
  busy: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  return (
    <>
      {notice ? (
        <View style={styles.notice}>
          <AppText variant="caption" accessibilityLiveRegion="polite" style={styles.grow}>
            {notice.name} · {formatBRL(notice.amountCents)} registrado
            {notice.paymentMethod === 'credit' ? ' em Crédito' : ''}
          </AppText>
          <CompactAction title="Desfazer" accent disabled={busy} onPress={onUndo} />
          <CompactAction
            title="×"
            accessibilityLabel="Fechar confirmação"
            disabled={busy}
            onPress={onDismiss}
          />
        </View>
      ) : null}
      {error ? (
        <AppText tone="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.secondary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  grow: { flex: 1 },
});
