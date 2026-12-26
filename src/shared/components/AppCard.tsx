import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors, radius, spacing } from '../../theme';

type CardVariant = 'default' | 'highlight';

type AppCardProps = ViewProps & {
  variant?: CardVariant;
};

export function AppCard({ variant = 'default', style, children, ...props }: AppCardProps) {
  return (
    <View {...props} style={[styles.container, variant === 'highlight' && styles.highlight, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    elevation: 1,
    shadowColor: colors.textSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  highlight: {
    backgroundColor: colors.secondary,
    borderColor: colors.primary,
  },
});
