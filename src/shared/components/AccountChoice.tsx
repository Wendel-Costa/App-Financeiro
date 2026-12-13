import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Account } from '../../features/accounts/domain/account';
import { colors, dimensions, radius, spacing } from '../../theme';
import { AppText } from './AppText';

type Props = {
  accounts: readonly Account[];
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  label?: string;
};
export function AccountChoice({
  accounts,
  value,
  onChange,
  disabled = false,
  label = 'Conta (opcional)',
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const selected = accounts.find((account) => account.id === value);
  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded, disabled }}
        disabled={disabled}
        onPress={() => setExpanded((old) => !old)}
        style={styles.row}
      >
        <AppText style={styles.text}>
          {selected
            ? `${selected.name}${selected.archived ? ' (arquivada)' : ''}`
            : value
              ? 'Conta indisponível'
              : 'Sem conta'}
        </AppText>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={17}
          color={colors.textSecondary}
        />
      </Pressable>
      {expanded && !disabled ? (
        <View style={styles.options}>
          {[{ id: null, name: 'Sem conta' }, ...accounts.filter((a) => !a.archived)].map(
            (option) => (
              <Pressable
                key={option.id ?? 'none'}
                accessibilityRole="button"
                accessibilityState={{ selected: option.id === value }}
                onPress={() => {
                  onChange(option.id);
                  setExpanded(false);
                }}
                style={styles.row}
              >
                <AppText style={styles.text}>{option.name}</AppText>
                {option.id === value ? (
                  <Ionicons name="checkmark" size={18} color={colors.accent} />
                ) : null}
              </Pressable>
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  options: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  text: { flex: 1 },
});
