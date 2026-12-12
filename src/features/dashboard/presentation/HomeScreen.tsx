import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppCard, AppText, BrandLogo, ScreenContainer } from '../../../shared/components';

import { APP_INFO } from '../../../shared/constants/app-info';

import { colors, dimensions, opacity, radius, spacing } from '../../../theme';

export default function HomeScreen() {
  const router = useRouter();

  function openSettings() {
    router.push('/configuracoes');
  }

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <View style={styles.brand}>
          <BrandLogo size={48} />

          <AppText variant="title">{APP_INFO.name}</AppText>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir configurações"
          accessibilityHint="Abre as configurações do aplicativo"
          onPress={openSettings}
          style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" size={24} color={colors.accent} />
        </Pressable>
      </View>

      <View style={styles.welcome}>
        <AppText variant="title">Visão geral</AppText>

        <AppText tone="secondary">Acompanhe sua organização financeira.</AppText>
      </View>

      <AppCard variant="highlight" style={styles.card}>
        <AppText variant="heading">Bem-vindo ao Financeiro</AppText>

        <AppText tone="secondary">Seu aplicativo de organização financeira pessoal.</AppText>
      </AppCard>

      <AppCard style={styles.card}>
        <View style={styles.iconContainer}>
          <Ionicons name="stats-chart-outline" size={32} color={colors.accent} />
        </View>

        <AppText variant="heading" style={styles.centeredText}>
          Dashboard em desenvolvimento
        </AppText>

        <AppText tone="secondary" style={styles.centeredText}>
          Seus saldos, movimentações e indicadores financeiros serão apresentados aqui.
        </AppText>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  brand: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  settingsButton: {
    width: dimensions.minimumTouchTarget,
    height: dimensions.minimumTouchTarget,
    borderRadius: radius.lg,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: opacity.pressed,
  },
  welcome: {
    gap: spacing.xs,
  },
  card: {
    gap: spacing.md,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: spacing.lg,
  },
  centeredText: {
    textAlign: 'center',
  },
});
