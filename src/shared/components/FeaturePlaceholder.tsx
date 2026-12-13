import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '../../theme';
import { AppText } from './AppText';
import { ScreenContainer } from './ScreenContainer';

type Props = { title: string; description?: string; icon: ComponentProps<typeof Ionicons>['name'] };

export function FeaturePlaceholder({ title, icon }: Props) {
  return (
    <ScreenContainer>
      <AppText variant="title">{title}</AppText>
      <View style={styles.empty}>
        <Ionicons name={icon} size={32} color={colors.textSecondary} />
        <AppText tone="secondary" variant="caption">
          Em desenvolvimento
        </AppText>
      </View>
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.sm },
});
