import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { APP_INFO } from '../../../shared/constants/app-info';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, spacing } from '../../../theme';
import { BACKUP_FORMAT_VERSION } from '../domain/backup';
import {
  IncompleteBackupError,
  saveBackupToFolder,
  shareBackupFile,
} from '../infrastructure/backup-files';
import { BackupRepository } from '../infrastructure/backup-repository';

export default function BackupScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repository = useMemo(() => new BackupRepository(session), [session]);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'success' | 'secondary' | 'error';
    text: string;
  } | null>(null);
  useDiscardGuard(false, busy);

  async function exportBackup(mode: 'save' | 'share') {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const create = () => repository.create(APP_INFO.version);
      const result = await (mode === 'save' ? saveBackupToFolder(create) : shareBackupFile(create));
      if (result.status === 'saved') {
        setNotice({
          tone: 'success',
          text: 'Backup TXT salvo na pasta escolhida. Confira o arquivo no dispositivo.',
        });
      } else if (result.status === 'shared') {
        setNotice({
          tone: 'secondary',
          text: 'Compartilhamento encerrado. Confira se o arquivo foi recebido ou salvo no destino escolhido.',
        });
      } else if (result.status === 'cancelled') {
        setNotice({
          tone: 'secondary',
          text: 'Seleção de pasta cancelada. Nenhum backup foi salvo.',
        });
      } else {
        setNotice({
          tone: 'error',
          text: 'Compartilhamento indisponível. Você ainda pode salvar em uma pasta.',
        });
      }
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof IncompleteBackupError
            ? 'Não foi possível concluir o backup ou remover o arquivo incompleto. Descarte esse arquivo e tente novamente.'
            : 'Não foi possível exportar o backup. Tente novamente.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <AppCard style={styles.group}>
        <AppText variant="heading">Exportar backup</AppText>
        <AppText tone="secondary" variant="caption">
          Arquivo TXT · JSON UTF-8 · formato {BACKUP_FORMAT_VERSION}
        </AppText>
        <AppText>
          Inclui configurações, saldos, movimentações, cartões, gastos fixos, investimentos, metas e
          históricos registrados.
        </AppText>
        <AppButton
          title="Salvar em uma pasta"
          disabled={busy}
          onPress={() => void exportBackup('save')}
        />
        <AppButton
          title="Compartilhar backup"
          variant="secondary"
          disabled={busy}
          onPress={() => void exportBackup('share')}
        />
        {busy ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Exportando backup" />
        ) : null}
        {notice ? (
          <AppText tone={notice.tone} accessibilityLiveRegion="polite">
            {notice.text}
          </AppText>
        ) : null}
      </AppCard>
      <AppCard style={styles.group}>
        <AppText variant="heading">Restaurar backup</AppText>
        <AppText variant="caption" tone="secondary">
          Confira um arquivo e substitua os dados atuais com backup de segurança.
        </AppText>
        <AppButton
          title="Importar backup TXT"
          variant="secondary"
          disabled={busy}
          onPress={() => router.push('/restaurar-backup')}
        />
      </AppCard>
      <AppCard style={styles.group}>
        <AppText variant="heading">Privacidade</AppText>
        <AppText tone="warning">
          O backup contém seus dados financeiros em texto legível, sem senha ou criptografia.
        </AppText>
        <AppText variant="caption" tone="secondary">
          Guarde em um local de confiança. O aplicativo não envia o arquivo a serviços por conta
          própria.
        </AppText>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
});
