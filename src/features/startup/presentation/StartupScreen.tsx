import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, BrandLogo } from '../../../shared/components';
import { APP_INFO } from '../../../shared/constants/app-info';
import { colors, dimensions, spacing } from '../../../theme';

export default function StartupScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.content}>
        <BrandLogo />

        <AppText variant="display" style={styles.title}>
          {APP_INFO.name}
        </AppText>

        <AppText variant="body" tone="secondary" style={styles.subtitle}>
          {APP_INFO.description}
        </AppText>

        <AppText variant="caption" tone="secondary" style={styles.version}>
          Versão {APP_INFO.version}
        </AppText>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: dimensions.screenPadding,
  },
  content: {
    width: '100%',
    maxWidth: dimensions.contentMaxWidth,
    alignItems: 'center',
  },
  title: {
    marginTop: spacing.xl,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  version: {
    marginTop: spacing.xxl,
    textAlign: 'center',
  },
});
