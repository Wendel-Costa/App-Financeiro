import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { SelectMenu } from '../../../shared/components/SelectMenu';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import { formatExpenseAmount } from '../../expenses/domain/expense-form';
import {
  CARD_COLORS,
  cardDraftFromCard,
  cardFromDraft,
  newCardDraft,
  type CreditCardDraft,
} from '../domain/credit-card';
import { CreditCardRepository } from '../infrastructure/credit-card-repository';

function AccountField({
  label,
  accounts,
  value,
  onChange,
  disabled,
}: {
  label: string;
  accounts: Account[];
  value: string | null;
  onChange: (value: string | null) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const account = accounts.find((item) => item.id === value);
  return (
    <SelectMenu
      label={label}
      display={account ? account.name + (account.archived ? ' (arquivada)' : '') : 'Selecionar'}
      value={value}
      options={accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, name: a.name }))}
      expanded={open}
      disabled={disabled}
      onToggle={() => setOpen(!open)}
      onSelect={(id) => {
        onChange(id);
        setOpen(false);
      }}
    />
  );
}
function Field({
  label,
  value,
  onChange,
  disabled,
  kind = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  kind?: 'text' | 'money' | 'day';
}) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        value={value}
        onChangeText={onChange}
        editable={!disabled}
        keyboardType={kind === 'money' ? 'decimal-pad' : kind === 'day' ? 'number-pad' : 'default'}
        maxLength={kind === 'day' ? 2 : kind === 'money' ? 32 : 80}
        placeholder={kind === 'money' ? '0,00' : kind === 'day' ? '1–31' : undefined}
        placeholderTextColor={colors.textSecondary}
        onBlur={kind === 'money' ? () => onChange(formatExpenseAmount(value)) : undefined}
      />
    </View>
  );
}
export default function CardEditorScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const session = useDatabase();
  const repo = useMemo(() => new CreditCardRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [data, setData] = useState<{ initial: CreditCardDraft; draft: CreditCardDraft } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { leaving, allowExit } = useDiscardGuard(
    data !== null && JSON.stringify(data.initial) !== JSON.stringify(data.draft),
    busy,
  );
  const disabled = busy || leaving;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      setData(null);
      async function load() {
        try {
          if (id !== undefined && typeof id !== 'string') throw new Error('Cartão inválido.');
          const [accounts, initial] = await Promise.all([
            accountRepo.list(true),
            id ? repo.get(id).then(cardDraftFromCard) : Promise.resolve(newCardDraft()),
          ]);
          if (active) {
            setAccounts(accounts);
            setData({ initial, draft: initial });
          }
        } catch (err) {
          if (active)
            setError(err instanceof Error ? err.message : 'Não foi possível carregar o cartão.');
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [id, repo, accountRepo]),
  );
  function update(patch: Partial<CreditCardDraft>) {
    setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
    setError('');
  }
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/cartoes');
  }
  async function save() {
    if (!data || lock.current || leaving) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const card = cardFromDraft(data.draft);
      if (id) await repo.edit(id, card);
      else await repo.create(card);
      allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o cartão.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const draft = data?.draft;
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar cartão' : 'Novo cartão' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Carregando cartão" />
        ) : null}
        {!loading && draft ? (
          <View style={styles.form}>
            <AppCard style={styles.form}>
              <Field
                label="Nome do cartão"
                value={draft.name}
                onChange={(name) => update({ name })}
                disabled={disabled}
              />
              <Field
                label="Limite total (R$)"
                value={draft.limit}
                onChange={(limit) => update({ limit })}
                disabled={disabled}
                kind="money"
              />
              {!accounts.some((a) => !a.archived) ? (
                <AppText tone="secondary" variant="caption">
                  Cadastre uma conta ativa em Configurações.
                </AppText>
              ) : null}
              <AccountField
                label="Conta vinculada"
                accounts={accounts}
                value={draft.accountId}
                disabled={disabled}
                onChange={(accountId) =>
                  update({ accountId, paymentAccountId: draft.paymentAccountId ?? accountId })
                }
              />
              <AccountField
                label="Conta de pagamento"
                accounts={accounts}
                value={draft.paymentAccountId}
                disabled={disabled}
                onChange={(paymentAccountId) => update({ paymentAccountId })}
              />
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Field
                    label="Fechamento"
                    value={draft.closingDay}
                    onChange={(closingDay) => update({ closingDay })}
                    disabled={disabled}
                    kind="day"
                  />
                </View>
                <View style={styles.grow}>
                  <Field
                    label="Vencimento"
                    value={draft.dueDay}
                    onChange={(dueDay) => update({ dueDay })}
                    disabled={disabled}
                    kind="day"
                  />
                </View>
              </View>
            </AppCard>
            <AppCard style={styles.form}>
              <View style={styles.row}>
                <AppText style={styles.grow}>Incluir compras no dia do fechamento</AppText>
                <Switch
                  accessibilityLabel="Incluir compras no dia do fechamento"
                  value={draft.closingInclusive}
                  onValueChange={(closingInclusive) => update({ closingInclusive })}
                  disabled={disabled}
                />
              </View>
              <View style={styles.row}>
                <View style={styles.grow}>
                  <AppText>Pagamento automático</AppText>
                  <AppText variant="caption" tone="secondary">
                    Inclui faturas vencidas. Sem débito bancário.
                  </AppText>
                </View>
                <Switch
                  accessibilityLabel="Pagamento automático"
                  value={draft.autoPay}
                  onValueChange={(autoPay) => update({ autoPay })}
                  disabled={disabled}
                />
              </View>
              <AppText variant="label">Cor do cartão</AppText>
              <View style={styles.palette}>
                {CARD_COLORS.map((item) => (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: draft.color === item.color, disabled }}
                    disabled={disabled}
                    onPress={() => update({ color: item.color })}
                    style={[styles.swatch, draft.color === item.color && styles.selected]}
                  >
                    <View style={[styles.dot, { backgroundColor: item.color ?? colors.surface }]}>
                      {item.color === null ? (
                        <Ionicons name="remove" size={16} color={colors.textSecondary} />
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            </AppCard>
            {error ? (
              <AppText tone="error" accessibilityLiveRegion="polite">
                {error}
              </AppText>
            ) : null}
            <View style={styles.row}>
              <CompactAction
                title="Salvar"
                filled
                accent
                disabled={disabled}
                onPress={() => {
                  void save();
                }}
              />
              <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
            </View>
          </View>
        ) : null}
        {!loading && !draft ? (
          <>
            <AppText tone="error">{error}</AppText>
            <CompactAction title="Voltar" onPress={back} />
          </>
        ) : null}
      </ScreenContainer>
    </>
  );
}
const styles = StyleSheet.create({
  form: { gap: spacing.md },
  field: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
    fontSize: 16,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  swatch: {
    minWidth: dimensions.minimumTouchTarget,
    minHeight: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  selected: { borderColor: colors.textSecondary },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
