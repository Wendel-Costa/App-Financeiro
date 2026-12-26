import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
  const [viewportWidth, setViewportWidth] = useState(0);
  const favorites = models.filter((model) => model.favorite);
  if (!favorites.length) return null;
  return (
    <View style={styles.block}>
      <AppText variant="heading">Gastos rápidos</AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        directionalLockEnabled
        keyboardShouldPersistTaps="handled"
        testID="quick-favorites-scroll"
        onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
        contentContainerStyle={styles.wrap}
      >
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
              viewportWidth > 0 && { maxWidth: viewportWidth },
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}
          >
            <MaterialCommunityIcons
              name={needsQuickForm(model) ? 'plus-circle-outline' : 'flash-outline'}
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
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  wrap: { flexDirection: 'row', gap: spacing.xs },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: dimensions.minimumTouchTarget,
    minWidth: 100,
    flexShrink: 0,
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
