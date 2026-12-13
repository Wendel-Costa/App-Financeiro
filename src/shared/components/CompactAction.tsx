import { Pressable, StyleSheet } from 'react-native';
import { colors, dimensions, radius, spacing } from '../../theme';
import { AppText } from './AppText';

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  accent?: boolean;
  accessibilityLabel?: string;
};
export function CompactAction({
  title,
  onPress,
  disabled = false,
  accent = false,
  accessibilityLabel = title,
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <AppText variant="label" tone={accent ? 'accent' : 'secondary'}>
        {title}
      </AppText>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.5 },
});
