import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, dimensions, radius, spacing } from '../../theme';
import { AppText } from './AppText';

export type SelectOption = { id: string | null; name: string };

type Props = {
  label: string;
  display: string;
  value: string | null;
  options: readonly SelectOption[];
  expanded: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onSelect: (id: string | null) => void;
  footer?: ReactNode;
};

/** A single bordered control; options are rows, not separate buttons. */
export function SelectMenu({
  label,
  display,
  value,
  options,
  expanded,
  disabled = false,
  onToggle,
  onSelect,
  footer,
}: Props) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={[styles.box, disabled && styles.disabled]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded, disabled }}
          disabled={disabled}
          onPress={onToggle}
          style={styles.trigger}
        >
          <AppText style={styles.grow}>{display}</AppText>
          <MaterialCommunityIcons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>
        {expanded ? (
          <View style={styles.options}>
            {options.map((option) => (
              <Pressable
                key={option.id ?? 'empty'}
                accessibilityRole="button"
                accessibilityState={{ selected: option.id === value, disabled }}
                disabled={disabled}
                onPress={() => onSelect(option.id)}
                style={({ pressed }) => [
                  styles.option,
                  option.id === value && styles.selected,
                  pressed && styles.selected,
                ]}
              >
                <AppText style={styles.grow}>{option.name}</AppText>
                {option.id === value ? (
                  <MaterialCommunityIcons name="check" size={18} color={colors.accent} />
                ) : null}
              </Pressable>
            ))}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  box: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  options: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  selected: { backgroundColor: colors.secondary },
  footer: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, gap: spacing.xs },
  grow: { flex: 1 },
  disabled: { opacity: 0.65 },
});
