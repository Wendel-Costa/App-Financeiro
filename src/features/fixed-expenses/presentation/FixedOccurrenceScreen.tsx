import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL, parseBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors } from '../../../theme';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import { CreditInvoiceRepository } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import { PAYMENT_LABELS } from '../../expenses/domain/expense';
import { parseExpenseDate, formatExpenseAmount } from '../../expenses/domain/expense-form';
import { occurrenceStatus } from '../domain/fixed-occurrence';
import { FixedOccurrenceRepository } from '../infrastructure/fixed-occurrence-repository';
import { FixedField, fixedStyles as styles } from './FixedFields';

type Action = 'pay' | 'correct' | 'adjust' | 'undo' | 'cancel';
const labels = {
  pending: 'Pendente',
  overdue: 'Em atraso',
  paid: 'Registrada',
  cancelled: 'Cancelada',
  withdrawn: 'Retirada da previsão',
};
function sources(session: ReturnType<typeof useDatabase>) {
  return {
    occurrences: new FixedOccurrenceRepository(session),
    invoices: new CreditInvoiceRepository(session),
    categories: new CategoryRepository(session),
    accounts: new AccountRepository(session),
    cards: new CreditCardRepository(session),
  };
}
async function read(repos: ReturnType<typeof sources>, id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Cobrança inválida.');
  const item = await repos.occurrences.get(id);
  const [categories, accounts, cards, invoice] = await Promise.all([
    repos.categories.list(true),
    repos.accounts.list(true),
    repos.cards.list(true),
    item.invoiceId ? repos.invoices.get(item.invoiceId) : Promise.resolve(null),
  ]);
  return {
    item,
    category: categories.find((x) => x.id === item.categoryId)?.name,
    account: accounts.find((x) => x.id === item.accountId)?.name,
    card: cards.find((x) => x.id === item.cardId)?.name,
    invoicePaid: invoice?.paidOn != null,
  };
}
export default function FixedOccurrenceScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useDatabase();
  const repos = useMemo(() => sources(session), [session]);
  const [data, setData] = useState<Awaited<ReturnType<typeof read>> | null>(null);
  const [mode, setMode] = useState<'pay' | 'correct' | 'adjust' | null>(null);
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const refresh = useRef<(() => void) | null>(null);
  const locked = useRef(false);
  const confirming = useRef(false);
  const guard = useDiscardGuard(mode !== null, busy);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      function load() {
        const request = ++sequence;
        setLoading(true);
        setLoadError('');
        void read(repos, Number(id))
          .then((result) => {
            if (active && request === sequence) {
              setData(result);
              setMode(null);
              setError('');
            }
          })
          .catch((err: unknown) => {
            if (active && request === sequence)
              setLoadError(
                err instanceof Error ? err.message : 'Não foi possível carregar a cobrança.',
              );
          })
          .finally(() => {
            if (active && request === sequence) setLoading(false);
          });
      }
      refresh.current = load;
      load();
      return () => {
        active = false;
        refresh.current = null;
      };
    }, [repos, id]),
  );
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/gastos-fixos');
  }
  function start(action: 'pay' | 'correct' | 'adjust') {
    if (!data || locked.current) return;
    setMode(action);
    setError('');
    setDate(
      formatDateBR(action === 'adjust' ? data.item.dueDate : (data.item.paidOn ?? todayLocal())),
    );
    setAmount(formatBRL(data.item.amountCents).replace('R$ ', ''));
  }
  async function perform(action: Action) {
    if (!data || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    let saved = false;
    try {
      const today = todayLocal();
      const key = { id: data.item.id, version: data.item.version };
      if (action === 'pay') await repos.occurrences.pay(key, parseExpenseDate(date), today);
      if (action === 'correct')
        await repos.occurrences.correct(key, parseExpenseDate(date), parseBRL(amount), today);
      if (action === 'adjust')
        await repos.occurrences.adjust(key, parseBRL(amount), parseExpenseDate(date), today);
      if (action === 'undo') await repos.occurrences.undo(key);
      if (action === 'cancel') await repos.occurrences.cancel(key);
      saved = true;
      guard.allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir.');
    } finally {
      if (!saved) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  function confirm(action: Action) {
    if (confirming.current || locked.current) return;
    const titles = {
      pay: 'Confirmar registro?',
      correct: 'Corrigir registro?',
      adjust: 'Ajustar cobrança?',
      undo: 'Desfazer registro?',
      cancel: 'Cancelar cobrança?',
    };
    const messages = {
      pay: 'Registra a movimentação localmente, sem enviar dinheiro.',
      correct: 'Substitui exclusivamente o registro desta cobrança.',
      adjust: 'Altera somente esta competência, sem modificar a recorrência.',
      undo: 'Reverte a movimentação e deixa esta cobrança pendente para registro manual.',
      cancel: 'Cancela apenas esta competência e libera a reserva, se houver.',
    };
    confirming.current = true;
    Alert.alert(
      titles[action],
      messages[action],
      [
        {
          text: 'Cancelar',
          style: 'cancel',
          onPress: () => {
            confirming.current = false;
          },
        },
        {
          text: 'Confirmar',
          style: action === 'undo' || action === 'cancel' ? 'destructive' : 'default',
          onPress: () => {
            confirming.current = false;
            void perform(action);
          },
        },
      ],
      { cancelable: false },
    );
  }
  function reload() {
    if (mode)
      Alert.alert('Atualizar dados?', 'O preenchimento será descartado.', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Atualizar',
          onPress: () => {
            setMode(null);
            refresh.current?.();
          },
        },
      ]);
    else refresh.current?.();
  }
  const item = data?.item;
  const disabled = busy || guard.leaving;
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {loading ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Carregando cobrança" />
      ) : null}
      {!loading && loadError ? (
        <AppCard style={styles.group}>
          <AppText tone="error">{loadError}</AppText>
          <CompactAction title="Tentar novamente" onPress={reload} />
        </AppCard>
      ) : null}
      {!loading && !loadError && item && data ? (
        <AppCard style={styles.group}>
          <AppText variant="title">{item.name}</AppText>
          <AppText variant="title">{formatBRL(item.amountCents)}</AppText>
          <AppText variant="label">{labels[occurrenceStatus(item, todayLocal())]}</AppText>
          <AppText>
            Competência: {item.month.slice(5)}/{item.month.slice(0, 4)}
          </AppText>
          <AppText>Vencimento: {formatDateBR(item.dueDate)}</AppText>
          <AppText>
            {data.category ?? 'Categoria indisponível'} · {PAYMENT_LABELS[item.paymentMethod]}
            {data.account ? ' · ' + data.account : ''}
            {data.card ? ' · ' + data.card : ''}
          </AppText>
          {item.notes ? <AppText tone="secondary">{item.notes}</AppText> : null}
          {item.paidOn ? (
            <AppText>
              Registro em {formatDateBR(item.paidOn)} ·{' '}
              {item.action === 'automatic'
                ? 'Automático'
                : item.action === 'correction'
                  ? 'Corrigido'
                  : 'Manual'}
            </AppText>
          ) : null}
          {item.reservedCents > 0 ? (
            <AppText>Reserva: {formatBRL(item.reservedCents)}</AppText>
          ) : null}
          {item.warning ? <AppText tone="warning">{item.warning}</AppText> : null}
          {item.paymentMethod === 'credit' ? (
            <AppText variant="caption" tone="secondary">
              O registro cria uma compra no cartão; o caixa muda na quitação da fatura.
            </AppText>
          ) : null}
          {data.invoicePaid ? (
            <AppText tone="warning">
              Fatura quitada. Corrija ou reverta a quitação pela aba Crédito antes de editar esta
              compra.
            </AppText>
          ) : null}
          {mode ? (
            <>
              <AppText variant="heading">
                {mode === 'pay'
                  ? 'Registrar pagamento'
                  : mode === 'correct'
                    ? 'Corrigir registro'
                    : 'Ajustar esta cobrança'}
              </AppText>
              <FixedField
                label={
                  mode === 'adjust'
                    ? 'Novo vencimento (DD/MM/AAAA)'
                    : 'Data do registro (DD/MM/AAAA)'
                }
                value={date}
                onChangeText={setDate}
                editable={!disabled}
                maxLength={10}
              />
              {mode !== 'pay' ? (
                <FixedField
                  label="Valor (R$)"
                  value={amount}
                  onChangeText={setAmount}
                  onBlur={() => setAmount(formatExpenseAmount(amount))}
                  editable={!disabled}
                  keyboardType="decimal-pad"
                  maxLength={32}
                />
              ) : null}
              <View style={styles.row}>
                <CompactAction
                  title="Salvar"
                  filled
                  accent
                  disabled={disabled}
                  onPress={() => confirm(mode)}
                />
                <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
              </View>
            </>
          ) : item.state === 'pending' ? (
            <>
              <CompactAction
                title="Registrar pagamento"
                filled
                accent
                disabled={disabled}
                onPress={() => start('pay')}
              />
              <CompactAction
                title="Ajustar cobrança"
                disabled={disabled}
                onPress={() => start('adjust')}
              />
              <CompactAction
                title="Cancelar cobrança"
                disabled={disabled}
                onPress={() => confirm('cancel')}
              />
            </>
          ) : item.state === 'paid' && !data.invoicePaid ? (
            <>
              <CompactAction
                title="Corrigir registro"
                filled
                accent
                disabled={disabled}
                onPress={() => start('correct')}
              />
              <CompactAction
                title="Desfazer registro"
                disabled={disabled}
                onPress={() => confirm('undo')}
              />
            </>
          ) : null}
          {error ? (
            <>
              <AppText tone="error" accessibilityLiveRegion="polite">
                {error}
              </AppText>
              <CompactAction title="Atualizar dados" disabled={disabled} onPress={reload} />
            </>
          ) : null}
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
}
