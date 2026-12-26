import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, View } from 'react-native';
import { formatDateBR, getDateParts, isFinancialDate, todayLocal } from '../../core/dates/dates';
import { colors, dimensions, radius, spacing } from '../../theme';
import { AppText } from './AppText';
import { openCalendar } from './openCalendar';

export function NativeDateField({
  label,
  value,
  onChange,
  disabled = false,
  allowFuture = false,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
  allowFuture?: boolean;
}) {
  const selected = isFinancialDate(value) ? value : null;
  const display = selected ? formatDateBR(selected) : 'Escolher data';
  function open() {
    const { year, month, day } = getDateParts(selected ?? todayLocal());
    const date = new Date();
    date.setFullYear(year, month - 1, day);
    date.setHours(12, 0, 0, 0);
    openCalendar(date, allowFuture, onChange);
  }
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: display }}
        disabled={disabled}
        accessibilityState={{ disabled }}
        onPress={open}
        style={({ pressed }) => ({
          minHeight: dimensions.minimumTouchTarget,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: pressed ? colors.secondary : colors.surface,
        })}
      >
        <MaterialCommunityIcons
          name="calendar-outline"
          size={20}
          color={disabled ? colors.textSecondary : colors.accent}
        />
        <AppText tone={disabled ? 'secondary' : 'primary'}>{display}</AppText>
      </Pressable>
    </View>
  );
}
