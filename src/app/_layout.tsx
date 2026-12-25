import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { DatabaseProvider } from '../core/database/DatabaseProvider';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />

      <DatabaseProvider>
        <Stack
          screenOptions={{
            headerStyle: {
              backgroundColor: colors.background,
            },
            headerTintColor: colors.text,
            headerTitleStyle: {
              fontWeight: '600',
            },
            headerShadowVisible: false,
            contentStyle: {
              backgroundColor: colors.background,
            },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="configuracoes" options={{ title: 'Configurações' }} />
          <Stack.Screen name="backup" options={{ title: 'Backup' }} />
          <Stack.Screen name="restaurar-backup" options={{ title: 'Restaurar backup' }} />
          <Stack.Screen name="categorias" options={{ title: 'Categorias' }} />
          <Stack.Screen name="contas" options={{ title: 'Contas e bancos' }} />
          <Stack.Screen name="fatura" options={{ title: 'Fatura' }} />
          <Stack.Screen name="cartoes" options={{ title: 'Cartões de crédito' }} />
          <Stack.Screen name="cartao-formulario" options={{ title: 'Novo cartão' }} />
          <Stack.Screen name="relatorios" options={{ title: 'Relatórios' }} />
          <Stack.Screen name="entradas" options={{ title: 'Entradas' }} />
          <Stack.Screen name="gastos-rapidos" options={{ title: 'Gastos rápidos' }} />
          <Stack.Screen name="gasto-modelo-formulario" options={{ title: 'Novo modelo' }} />
          <Stack.Screen name="gasto-rapido" options={{ title: 'Gasto rápido' }} />
          <Stack.Screen name="gasto-formulario" options={{ title: 'Novo gasto' }} />
          <Stack.Screen name="gasto-detalhes" options={{ title: 'Detalhes do gasto' }} />
          <Stack.Screen name="fixo-formulario" options={{ title: 'Gasto fixo' }} />
          <Stack.Screen name="fixo-cobranca" options={{ title: 'Cobrança' }} />
          <Stack.Screen name="resgate-formulario" options={{ title: 'Resgate' }} />
          <Stack.Screen name="meta-formulario" options={{ title: 'Meta' }} />
          <Stack.Screen name="alocacao-formulario" options={{ title: 'Alocar aporte' }} />
        </Stack>
      </DatabaseProvider>
    </>
  );
}
