import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppCard, AppText, BrandLogo, ScreenContainer } from '../../../shared/components';

import { APP_INFO } from '../../../shared/constants/app-info';

import { colors, radius, spacing } from '../../../theme';

export default function SettingsScreen() {
  return (
    <ScreenContainer includeTopInset={false}>
      <AppText tone="secondary">Personalize sua experiência no Financeiro.</AppText>

      <AppCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <View style={styles.iconContainer}>
            <Ionicons name="options-outline" size={22} color={colors.accent} />
          </View>

          <AppText variant="heading">Preferências financeiras</AppText>
        </View>

        <AppText tone="secondary">
          As configurações de ciclo financeiro, salário e automações serão disponibilizadas nas
          próximas etapas.
        </AppText>
      </AppCard>

      <AppCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <View style={styles.iconContainer}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.accent} />
          </View>

          <AppText variant="heading">Privacidade</AppText>
        </View>

        <AppText tone="secondary">
          O Financeiro foi projetado para funcionar localmente, sem integração bancária ou
          armazenamento financeiro obrigatório na nuvem.
        </AppText>
      </AppCard>

      <AppCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <View style={styles.iconContainer}>
            <Ionicons name="information-circle-outline" size={22} color={colors.accent} />
          </View>

          <AppText variant="heading">Sobre o aplicativo</AppText>
        </View>

        <View style={styles.about}>
          <BrandLogo size={80} />

          <AppText variant="title">{APP_INFO.name}</AppText>

          <AppText tone="secondary">Versão {APP_INFO.version}</AppText>

          <AppText tone="secondary" style={styles.centeredText}>
            {APP_INFO.description}
          </AppText>
        </View>
      </AppCard>

      <View style={styles.footer}>
        <AppText variant="caption" tone="secondary">
          {APP_INFO.name} © {APP_INFO.copyrightYear}
        </AppText>

        <AppText variant="caption" tone="secondary">
          Feito por {APP_INFO.developer}
        </AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  about: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  centeredText: {
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xl,
  },
});
