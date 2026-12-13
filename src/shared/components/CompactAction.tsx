import { Pressable, StyleSheet } from 'react-native';
import { colors, dimensions, radius, spacing } from '../../theme';
import { AppText } from './AppText';

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  accent?: boolean;
  accessibilityLabel?: string;
  filled?: boolean;
};
export function CompactAction({
  title,
  onPress,
  disabled = false,
  accent = false,
  accessibilityLabel = title,
  filled = false,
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
        filled && (accent ? styles.primary : styles.secondary),
        pressed && (filled ? styles.pressedFilled : styles.pressed),
        disabled && styles.disabled,
      ]}
    >
      <AppText
        variant="label"
        tone={filled ? (accent ? 'inverse' : 'primary') : accent ? 'accent' : 'secondary'}
      >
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
  primary: { backgroundColor: colors.accent, paddingHorizontal: spacing.md },
  secondary: { backgroundColor: colors.secondary, paddingHorizontal: spacing.md },
  pressedFilled: { opacity: 0.8 },
  pressed: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.5 },
});
