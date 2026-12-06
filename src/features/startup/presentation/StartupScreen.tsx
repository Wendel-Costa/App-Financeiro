import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { APP_INFO } from '../../../shared/constants/app-info';

export default function StartupScreen() {
  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.logo}>
        <Text style={styles.logoText}>$</Text>
      </View>

      <Text style={styles.title}>{APP_INFO.name}</Text>

      <Text style={styles.subtitle}>{APP_INFO.description}</Text>

      <Text style={styles.version}>Versão {APP_INFO.version}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F8F5',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logo: {
    width: 104,
    height: 104,
    borderRadius: 28,
    backgroundColor: '#D8EBDD',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  logoText: {
    fontSize: 64,
    fontWeight: '700',
    color: '#347A53',
  },
  title: {
    fontSize: 36,
    fontWeight: '700',
    color: '#26352D',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: '#52635A',
    textAlign: 'center',
    marginTop: 8,
  },
  version: {
    fontSize: 12,
    color: '#52635A',
    marginTop: 32,
  },
});
