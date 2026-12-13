import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, BrandLogo, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { APP_INFO } from '../../../shared/constants/app-info';
import { colors, dimensions, radius, spacing } from '../../../theme';

export default function HomeScreen() {
  const router = useRouter();
  return (
    <ScreenContainer>
      <View style={styles.header}>
        <BrandLogo size={48} />
        <AppText variant="title" style={styles.name}>
          {APP_INFO.name}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir configurações"
          onPress={() => router.push('/configuracoes')}
          style={({ pressed }) => [styles.settings, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" color={colors.accent} size={24} />
        </Pressable>
      </View>
      <AppText variant="heading">Visão geral</AppText>
      <CompactAction title="+ Registrar entrada" accent onPress={() => router.push('/entradas')} />
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
  settings: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.secondary },
});
