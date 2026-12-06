import { Pressable, StyleSheet } from 'react-native';

import { colors, dimensions, opacity, radius, spacing } from '../../theme';
import { AppText } from './AppText';

type ButtonVariant = 'primary' | 'secondary';

type AppButtonProps = {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityHint,
  testID,
}: AppButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.container,
        variant === 'primary' ? styles.primary : styles.secondary,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <AppText
        variant="label"
        tone={variant === 'primary' && !disabled ? 'inverse' : 'primary'}
        style={styles.label}
      >
        {title}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.accent,
  },
  secondary: {
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  pressed: {
    opacity: opacity.pressed,
  },
  disabled: {
    backgroundColor: colors.disabled,
    borderColor: colors.disabled,
    opacity: opacity.disabled,
  },
  label: {
    textAlign: 'center',
  },
});
