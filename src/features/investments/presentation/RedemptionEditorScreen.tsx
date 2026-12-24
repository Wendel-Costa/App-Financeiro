import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL, addCents, parseBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { SelectMenu } from '../../../shared/components/SelectMenu';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Account } from '../../accounts/domain/account';
import { Choice, DateField } from '../../expenses/presentation/ExpenseForm';
import { formatExpenseAmount, parseExpenseDate } from '../../expenses/domain/expense-form';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import type { Contribution, Redemption } from '../domain/investment';
import { InvestmentRepository } from '../infrastructure/investment-repository';

type Draft = {
  contributionId: string | null;
  date: string;
  amount: string;
  accountId: string | null;
  notes: string;
};
type Data = {
  draft: Draft;
  initial: Draft;
  item: Redemption | null;
  contributions: Contribution[];
};
export default function RedemptionEditorScreen() {
  const router = useRouter();
  const { id, aporteId } = useLocalSearchParams<{ id?: string; aporteId?: string }>();
  const session = useDatabase();
  const repos = useMemo(
    () => ({
      investments: new InvestmentRepository(session),
      accounts: new AccountRepository(session),
      cycles: new CycleRuleRepository(session),
    }),
    [session],
  );
  const [data, setData] = useState<Data | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [pendingAccount, setPendingAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const confirming = useRef(false);
  const refresh = useRef<(() => void) | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      async function load() {
        const request = ++sequence;
        setLoading(true);
        setLoadError('');
        setError('');
        try {
          const rules = await repos.cycles.list();
          if (!rules.length) throw new Error('Configure o ciclo financeiro primeiro.');
          const [overview, accts, item] = await Promise.all([
            repos.investments.overview(todayLocal()),
            repos.accounts.list(true),
            id ? repos.investments.getRedemption(id) : Promise.resolve(null),
          ]);
          if (item?.cancelled) throw new Error('Resgate cancelado.');
          if (
            !id &&
            aporteId &&
            !overview.contributions.some(
              (contribution) =>
                contribution.expense.id === aporteId && contribution.remainingCents > 0,
            )
          ) {
            throw new Error('O aporte selecionado não tem capital disponível.');
          }
          const initial: Draft = item
            ? {
                contributionId: item.contributionId,
                date: formatDateBR(item.date),
                amount: formatBRL(item.amountCents).replace('R$ ', ''),
                accountId: item.accountId,
                notes: item.notes,
              }
            : {
                contributionId: aporteId ?? null,
                date: formatDateBR(todayLocal()),
                amount: '',
                accountId: null,
                notes: '',
              };
          if (active && request === sequence) {
            setAccounts(accts);
            setData({
              initial,
              draft: { ...initial },
              item,
              contributions: overview.contributions,
            });
            setPendingAccount(false);
            setOpen(false);
          }
        } catch (err) {
          if (active && request === sequence)
            setLoadError(err instanceof Error ? err.message : 'Não foi possível abrir o resgate.');
        } finally {
          if (active && request === sequence) setLoading(false);
        }
      }
      refresh.current = () => {
        void load();
      };
      void load();
      return () => {
        active = false;
        refresh.current = null;
      };
    }, [repos, id, aporteId]),
  );
  const dirty =
    (data !== null && JSON.stringify(data.draft) !== JSON.stringify(data.initial)) ||
    pendingAccount;
  const guard = useDiscardGuard(dirty, busy);
  const draft = data?.draft;
  const selected = data?.contributions.find((item) => item.expense.id === draft?.contributionId);
  const available = selected
    ? addCents(selected.remainingCents, data?.item?.amountCents ?? 0)
    : null;
  const disabled = busy || guard.leaving;
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/investimentos');
  }
  function update(patch: Partial<Draft>) {
    setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
    setError('');
  }
  async function createAccount(name: string) {
    if (locked.current) throw new Error('Aguarde a operação atual.');
    locked.current = true;
    setBusy(true);
    try {
      const account = await repos.accounts.create(name);
      setAccounts((old) => [...old, account]);
      update({ accountId: account.id });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function save(remove = false) {
    if (!data || locked.current || guard.leaving) return;
    if (pendingAccount) {
      setError('Conclua ou cancele a criação da conta.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    let completed = false;
    try {
      if (remove && data.item)
        await repos.investments.cancelRedemption(data.item.id, data.item.version);
      else {
        if (!data.draft.contributionId) throw new Error('Selecione o aporte de origem.');
        const input = {
          contributionId: data.draft.contributionId,
          date: parseExpenseDate(data.draft.date),
          amountCents: parseBRL(data.draft.amount),
          accountId: data.draft.accountId,
          notes: data.draft.notes,
        };
        if (data.item)
          await repos.investments.editRedemption(
            data.item.id,
            data.item.version,
            input,
            todayLocal(),
          );
        else await repos.investments.redeem(input, todayLocal());
      }
      completed = true;
      guard.allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o resgate.');
    } finally {
      if (!completed) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  function remove() {
    if (locked.current || confirming.current) return;
    confirming.current = true;
    Alert.alert(
      'Excluir resgate?',
      'A entrada de caixa será revertida e o capital ficará livre. Vínculos anteriores não serão restaurados automaticamente.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
          onPress: () => {
            confirming.current = false;
          },
        },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            confirming.current = false;
            void save(true);
          },
        },
      ],
      { cancelable: false },
    );
  }
  function reload() {
    if (dirty)
      Alert.alert('Atualizar dados?', 'As alterações não salvas serão descartadas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Atualizar', onPress: () => refresh.current?.() },
      ]);
    else refresh.current?.();
  }
  const options =
    data?.contributions
      .filter((item) => item.remainingCents > 0 || item.expense.id === draft?.contributionId)
      .map((item) => ({
        id: item.expense.id,
        name:
          item.expense.name +
          ' · ' +
          formatDateBR(item.expense.date) +
          ' · ' +
          formatBRL(item.remainingCents),
      })) ?? [];
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar resgate' : 'Novo resgate' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Carregando resgate" color={colors.accent} />
        ) : null}
        {!loading && loadError ? (
          <AppCard style={styles.group}>
            <AppText tone="error">{loadError}</AppText>
            <CompactAction title="Tentar novamente" onPress={reload} />
            <CompactAction title="Cancelar" onPress={back} />
          </AppCard>
        ) : null}
        {!loading && !loadError && data && draft ? (
          <AppCard style={styles.group}>
            <SelectMenu
              label="Aporte de origem"
              display={
                selected
                  ? selected.expense.name + ' · ' + formatDateBR(selected.expense.date)
                  : 'Selecionar'
              }
              value={draft.contributionId}
              options={options}
              expanded={open}
              disabled={disabled || data.item !== null}
              onToggle={() => setOpen(!open)}
              onSelect={(contributionId) => {
                update({ contributionId });
                setOpen(false);
              }}
            />
            {available !== null ? (
              <AppText variant="caption" tone="secondary">
                Capital disponível: {formatBRL(available)}
              </AppText>
            ) : null}
            {options.length === 0 ? (
              <AppText tone="secondary">Nenhum aporte com capital disponível.</AppText>
            ) : null}
            <DateField value={draft.date} onChange={(date) => update({ date })} busy={disabled} />
            <AppText variant="label">Valor (R$)</AppText>
            <TextInput
              accessibilityLabel="Valor (R$)"
              style={styles.input}
              value={draft.amount}
              editable={!disabled}
              keyboardType="decimal-pad"
              maxLength={32}
              placeholder="0,00"
              placeholderTextColor={colors.textSecondary}
              onChangeText={(amount) => update({ amount })}
              onBlur={() => update({ amount: formatExpenseAmount(draft.amount) })}
            />
            <Choice
              label="Conta"
              items={accounts}
              value={draft.accountId}
              optional
              onChange={(accountId) => update({ accountId })}
              onCreate={createAccount}
              onPendingChange={setPendingAccount}
              busy={disabled}
            />
            <AppText variant="label">Observações (opcional)</AppText>
            <TextInput
              accessibilityLabel="Observações (opcional)"
              style={styles.input}
              value={draft.notes}
              editable={!disabled}
              maxLength={500}
              onChangeText={(notes) => update({ notes })}
            />
            <AppText variant="caption" tone="secondary">
              Devolução de capital ao caixa, não renda extra. O resgate usa primeiro capital sem
              vínculo; se necessário, reduz os vínculos mais recentes. Reduzir ou excluir um resgate
              libera capital, sem restaurar vínculos.
            </AppText>
            {error ? (
              <>
                <AppText tone="error" accessibilityLiveRegion="polite">
                  {error}
                </AppText>
                <CompactAction title="Atualizar dados" disabled={disabled} onPress={reload} />
              </>
            ) : null}
            <View style={styles.actions}>
              <CompactAction
                title="Salvar"
                accent
                filled
                disabled={disabled || options.length === 0}
                onPress={() => {
                  void save();
                }}
              />
              <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
            </View>
            {data.item && !dirty ? (
              <CompactAction title="Excluir resgate" disabled={disabled} onPress={remove} />
            ) : null}
          </AppCard>
        ) : null}
      </ScreenContainer>
    </>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    color: colors.text,
    fontSize: 16,
  },
});
