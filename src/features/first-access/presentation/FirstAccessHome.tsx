import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import {
  AppButton,
  AppCard,
  AppText,
  BrandLogo,
  ScreenContainer,
} from '../../../shared/components';
import { colors, spacing } from '../../../theme';
import { FirstAccessRepository } from '../infrastructure/first-access-repository';

type Status = 'loading' | 'welcome' | 'ready' | 'error';

/** Mount navigation only after the saved first-access decision is known. */
export default function FirstAccessGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const session = useDatabase();
  const repository = useMemo(() => new FirstAccessRepository(session), [session]);
  const ready = useRef(false);
  const locked = useRef(false);
  const [status, setStatus] = useState<Status>('loading');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const checkWelcome = useCallback(() => {
    if (ready.current || locked.current) return;
    const current = ++request.current;
    setStatus('loading');
    void repository
      .needsWelcome()
      .then((show) => {
        if (request.current !== current) return;
        ready.current = !show;
        setStatus(show ? 'welcome' : 'ready');
      })
      .catch(() => {
        if (request.current === current) setStatus('error');
      });
  }, [repository]);

  useFocusEffect(
    useCallback(() => {
      checkWelcome();
      return () => {
        request.current++;
      };
    }, [checkWelcome]),
  );

  async function start(configure: boolean) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await repository.complete();
      ready.current = true;
      setStatus('ready');
      if (configure) router.push('/configuracoes');
    } catch {
      setFailed(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (status === 'ready') return <>{children}</>;
  return (
    <ScreenContainer includeBottomInset>
      {status === 'loading' ? (
        <AppCard style={styles.card}>
          <ActivityIndicator
            color={colors.accent}
            accessibilityLabel="Verificando primeiro acesso"
          />
          <AppText tone="secondary">Preparando sua visão geral...</AppText>
        </AppCard>
      ) : status === 'error' ? (
        <AppCard style={styles.card}>
          <AppText tone="error">Não foi possível verificar o armazenamento.</AppText>
          <AppButton title="Tentar novamente" onPress={checkWelcome} />
        </AppCard>
      ) : (
        <>
          <View style={styles.hero}>
            <BrandLogo size={80} />
            <AppText variant="title">Bem-vindo ao Financeiro</AppText>
            <AppText tone="secondary" style={{ textAlign: 'center', letterSpacing: 0.3 }}>
              Per aspera ad astra
            </AppText>
          </View>
          <AppCard style={styles.card}>
            <AppText variant="heading">Começar do zero</AppText>
            <AppButton
              title="Configurar manualmente"
              disabled={busy}
              onPress={() => void start(true)}
            />
            <AppButton
              title="Explorar sem configurar"
              variant="secondary"
              disabled={busy}
              onPress={() => void start(false)}
            />
          </AppCard>
          <AppCard style={styles.card}>
            <AppText variant="heading">Já tenho um backup</AppText>
            <AppText tone="secondary">
              Recupere configurações e registros de um arquivo TXT do Financeiro.
            </AppText>
            <AppButton
              title="Restaurar backup"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                if (!locked.current) router.push('/restaurar-backup');
              }}
            />
          </AppCard>
          {busy ? (
            <ActivityIndicator
              color={colors.accent}
              accessibilityLabel="Salvando primeiro acesso"
            />
          ) : null}
          {failed ? (
            <AppText tone="error" accessibilityLiveRegion="polite">
              Não foi possível concluir o primeiro acesso. Tente novamente.
            </AppText>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },

  card: { gap: spacing.md },
});
