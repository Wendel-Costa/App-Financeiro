import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatBRL } from '../../../core/money/money';
import { AppText } from '../../../shared/components';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { needsQuickForm, type ExpenseTemplate } from '../domain/expense-template';

export function QuickFavorites({
  models,
  busy,
  onActivate,
}: {
  models: ExpenseTemplate[];
  busy: boolean;
  onActivate: (model: ExpenseTemplate) => void;
}) {
  const favorites = models.filter((model) => model.favorite);
  if (!favorites.length) return null;
  return (
    <View style={styles.block}>
      <AppText variant="heading">Gastos rápidos</AppText>
      <View style={styles.wrap}>
        {favorites.map((model) => (
          <Pressable
            key={model.id}
            accessibilityRole="button"
            accessibilityLabel={`Registrar ${model.name}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onActivate(model)}
            style={({ pressed }) => [
              styles.item,
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}
          >
            <Ionicons
              name={needsQuickForm(model) ? 'add-circle-outline' : 'flash-outline'}
              size={17}
              color={colors.textSecondary}
            />
            <View style={styles.grow}>
              <AppText variant="label">{model.name}</AppText>
              {model.amount.mode === 'fixed' && model.amount.value !== null ? (
                <AppText variant="caption" tone="secondary">
                  {formatBRL(model.amount.value)}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: dimensions.minimumTouchTarget,
    minWidth: 100,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  grow: { flexShrink: 1 },
  pressed: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.5 },
});
