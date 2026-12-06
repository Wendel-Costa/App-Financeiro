import { Text, type TextProps } from 'react-native';

import { colors, typography } from '../../theme';

const textColors = {
  primary: colors.text,
  secondary: colors.textSecondary,
  accent: colors.accent,
  success: colors.successText,
  warning: colors.warningText,
  error: colors.errorText,
  inverse: colors.textOnAccent,
} as const;

type TextVariant = keyof typeof typography;
type TextTone = keyof typeof textColors;

type AppTextProps = TextProps & {
  variant?: TextVariant;
  tone?: TextTone;
};

export function AppText({
  variant = 'body',
  tone = 'primary',
  style,
  children,
  ...props
}: AppTextProps) {
  return (
    <Text {...props} style={[typography[variant], { color: textColors[tone] }, style]}>
      {children}
    </Text>
  );
}
