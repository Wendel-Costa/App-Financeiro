import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '../../theme';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { ScreenContainer } from './ScreenContainer';

type IconName = ComponentProps<typeof Ionicons>['name'];

type FeaturePlaceholderProps = {
  title: string;
  description: string;
  icon: IconName;
};

export function FeaturePlaceholder({ title, description, icon }: FeaturePlaceholderProps) {
  return (
    <ScreenContainer>
      <AppText variant="display">{title}</AppText>

      <AppText tone="secondary">{description}</AppText>

      <AppCard style={styles.card}>
        <View style={styles.iconContainer}>
          <Ionicons name={icon} size={36} color={colors.accent} />
        </View>

        <AppText variant="heading" style={styles.centeredText}>
          Funcionalidade em desenvolvimento
        </AppText>

        <AppText tone="secondary" style={styles.centeredText}>
          Esta seção será disponibilizada nas próximas etapas do projeto.
        </AppText>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxxl,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: radius.xl,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  centeredText: {
    textAlign: 'center',
  },
});
