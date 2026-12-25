import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useDatabase, useRestoreRefresh } from '../../../core/database/DatabaseProvider';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { APP_INFO } from '../../../shared/constants/app-info';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, spacing } from '../../../theme';
import { consumeQuickNotice } from '../../expense-templates/presentation/quick-notice';
import { consumeSavedExpenseDate } from '../../expenses/presentation/expense-navigation';
import { BackupValidationError } from '../domain/restore';
import {
  pickBackupFolder,
  writeBackupToFolder,
  IncompleteBackupError,
} from '../infrastructure/backup-files';
import { pickAndPrepareRestore } from '../infrastructure/restore-files';
import { RestoreRepository, type PreparedRestore } from '../infrastructure/restore-repository';

type Notice = { tone: 'secondary' | 'error'; text: string };
export default function RestoreScreen() {
  const router = useRouter();
  const session = useDatabase();
  const refresh = useRestoreRefresh();
  const repository = useMemo(() => new RestoreRepository(session), [session]);
  const [prepared, setPrepared] = useState<PreparedRestore | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('Validando backup');
  const [notice, setNotice] = useState<Notice | null>(null);
  const locked = useRef(false);
  const guard = useDiscardGuard(false, busy);

  function begin(message: string) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setPhase(message);
    setNotice(null);
    return true;
  }
  function end() {
    locked.current = false;
    setBusy(false);
  }

  async function choose() {
    if (!begin('Validando backup')) return;
    setPrepared(null);
    try {
      const result = await pickAndPrepareRestore();
      if (result) setPrepared(result);
      else
        setNotice({
          tone: 'secondary',
          text: 'Nenhum arquivo selecionado. Os dados atuais não foram alterados.',
        });
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof BackupValidationError
            ? error.message
            : 'Não foi possível ler ou validar o arquivo. Os dados atuais não foram alterados.',
      });
    } finally {
      end();
    }
  }

  async function restore(value: PreparedRestore) {
    let safetySaved = false;
    let success = false;
    try {
      setPhase('Escolha a pasta do backup de segurança');
      const folder = await pickBackupFolder();
      if (!folder) {
        setNotice({
          tone: 'secondary',
          text: 'Pasta de segurança não selecionada. Restauração cancelada sem alterações.',
        });
        return;
      }
      setPhase('Salvando backup de segurança e restaurando');
      await repository.restore(value, APP_INFO.version, async (snapshot) => {
        await writeBackupToFolder(folder, snapshot);
        safetySaved = true;
      });
      success = true;
    } catch (error) {
      const text =
        error instanceof AggregateError
          ? 'Não foi possível confirmar o estado do banco. Feche e reabra o aplicativo antes de tentar novamente.'
          : error instanceof IncompleteBackupError
            ? 'Falha no backup de segurança. Descarte o arquivo incompleto. Nenhum dado foi substituído.'
            : safetySaved
              ? 'A restauração falhou e as alterações foram revertidas. O backup de segurança foi mantido na pasta escolhida.'
              : 'Não foi possível salvar o backup de segurança ou iniciar a restauração. Nenhum dado foi substituído.';
      setNotice({ tone: 'error', text });
    } finally {
      end();
    }
    if (success) {
      setPrepared(null);
      consumeQuickNotice();
      consumeSavedExpenseDate();
      guard.allowExit();
      router.dismissTo('/');
      refresh();
      Alert.alert(
        'Backup restaurado',
        'Os dados do arquivo substituíram os anteriores. O backup de segurança foi salvo na pasta escolhida.',
      );
    }
  }

  function confirm() {
    if (!prepared || !begin('Aguardando confirmação')) return;
    Alert.alert(
      'Substituir todos os dados?',
      'A restauração não mescla os dados. Escolha uma pasta para salvar um backup de segurança dos dados atuais antes da substituição.',
      [
        { text: 'Cancelar', style: 'cancel', onPress: end },
        { text: 'Restaurar', style: 'destructive', onPress: () => void restore(prepared) },
      ],
      { cancelable: false },
    );
  }

  const summary = prepared?.summary;
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <AppCard style={styles.group}>
        <AppText variant="heading">Selecionar arquivo</AppText>
        <AppText tone="secondary" variant="caption">
          Backup TXT do Financeiro · formato 1 · até 32 MiB
        </AppText>
        <AppButton
          title={prepared ? 'Escolher outro arquivo' : 'Selecionar backup TXT'}
          disabled={busy}
          onPress={() => void choose()}
        />
      </AppCard>
      {summary ? (
        <AppCard style={styles.group}>
          <AppText variant="heading" tone="success">
            Arquivo validado
          </AppText>
          <AppText variant="caption" tone="secondary">
            Exportado em {new Date(summary.exportedAt).toLocaleString('pt-BR')} · versão{' '}
            {summary.appVersion}
          </AppText>
          <AppText variant="title">{summary.total} registros</AppText>
          {[
            ['Contas e categorias', summary.accounts + summary.categories],
            ['Entradas', summary.income],
            ['Gastos', summary.expenses],
            ['Cartões e faturas', summary.cards + summary.invoices],
            ['Eventos de pagamento', summary.payments],
            ['Recorrências e cobranças', summary.fixed + summary.occurrences],
            ['Aportes e resgates', summary.contributions + summary.redemptions],
            ['Metas e alocações', summary.goals + summary.allocations],
            ['Modelos de gastos rápidos', summary.templates],
          ].map(([label, value]) => (
            <View key={label} style={styles.row}>
              <AppText tone="secondary" style={styles.label}>
                {label}
              </AppText>
              <AppText variant="label">{value}</AppText>
            </View>
          ))}
          <AppText variant="caption" tone="secondary">
            Inclui configurações, históricos, arquivados e cancelados; não é um saldo financeiro.
          </AppText>
          <AppText tone="warning">
            Todos os dados atuais serão substituídos. O backup de segurança é obrigatório e contém
            dados legíveis, sem criptografia.
          </AppText>
          <AppButton title="Restaurar dados deste backup" disabled={busy} onPress={confirm} />
          <AppButton
            title="Descartar seleção"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setPrepared(null);
              setNotice(null);
            }}
          />
        </AppCard>
      ) : null}
      {busy ? (
        <AppCard style={styles.group}>
          <ActivityIndicator color={colors.accent} accessibilityLabel={phase} />
          <AppText tone="secondary">{phase}</AppText>
        </AppCard>
      ) : null}
      {notice ? (
        <AppCard>
          <AppText tone={notice.tone} accessibilityLiveRegion="polite">
            {notice.text}
          </AppText>
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { flex: 1 },
});
