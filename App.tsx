import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.logo}>
        <Text style={styles.logoText}>$</Text>
      </View>

      <Text style={styles.title}>Financeiro</Text>

      <Text style={styles.subtitle}>
        Organização financeira pessoal
      </Text>

      <Text style={styles.version}>Versão 0.1.0</Text>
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
