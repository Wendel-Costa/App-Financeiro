import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, dimensions, spacing } from '../../theme';

type ScreenContainerProps = {
  children: ReactNode;
  includeTopInset?: boolean;
  includeBottomInset?: boolean;
};

export function ScreenContainer({
  children,
  includeTopInset = true,
  includeBottomInset = false,
}: ScreenContainerProps) {
  const edges: Edge[] = ['left', 'right'];
  if (includeTopInset) edges.push('top');
  if (includeBottomInset) edges.push('bottom');
  return (
    <SafeAreaView style={styles.safeArea} edges={edges}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  scrollView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  content: { width: '100%', maxWidth: dimensions.contentMaxWidth, gap: spacing.lg },
});
