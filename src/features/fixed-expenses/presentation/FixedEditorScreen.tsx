import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Switch, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { todayLocal } from '../../../core/dates/dates';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { SelectMenu } from '../../../shared/components/SelectMenu';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import { PAYMENT_LABELS, PAYMENT_METHODS } from '../../expenses/domain/expense';
import { formatExpenseAmount } from '../../expenses/domain/expense-form';
import { Choice } from '../../expenses/presentation/ExpenseForm';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  draftFromFixed,
  inputFromFixedDraft,
  newFixedDraft,
  type FixedDraft,
} from '../domain/fixed-expense-form';
import type { FixedExpenseRevision } from '../domain/fixed-expense';
import { FixedExpenseRepository } from '../infrastructure/fixed-expense-repository';
import { FixedField, fixedStyles as styles } from './FixedFields';

type EditorData = { initial: FixedDraft; draft: FixedDraft; item: FixedExpenseRevision | null };
const states = [
  { id: 'active', name: 'Ativa' },
  { id: 'inactive', name: 'Inativa' },
  { id: 'archived', name: 'Arquivada' },
] as const;
export default function FixedEditorScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const session = useDatabase();
  const repos = useMemo(
    () => ({
      fixed: new FixedExpenseRepository(session),
      categories: new CategoryRepository(session),
      accounts: new AccountRepository(session),
      cards: new CreditCardRepository(session),
      cycles: new CycleRuleRepository(session),
    }),
    [session],
  );
  const [data, setData] = useState<EditorData | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pendingCategory, setPendingCategory] = useState(false);
  const [pendingAccount, setPendingAccount] = useState(false);
  const [menu, setMenu] = useState<'payment' | 'card' | 'state' | null>(null);
  const locked = useRef(false);
  const confirming = useRef(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [cats, accts, cards, rules, item] = await Promise.all([
          repos.categories.list(true),
          repos.accounts.list(true),
          repos.cards.list(true),
          repos.cycles.list(),
          id ? repos.fixed.get(id) : Promise.resolve(null),
        ]);
        if (!rules.length) throw new Error('Configure o ciclo financeiro primeiro.');
        const initial = item ? draftFromFixed(item) : newFixedDraft(todayLocal());
        if (active) {
          setCategories(cats);
          setAccounts(accts);
          setCards(cards);
          setData({ initial, draft: { ...initial }, item });
        }
      } catch (err) {
        if (active)
          setLoadError(err instanceof Error ? err.message : 'Não foi possível abrir o formulário.');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [repos, id, retry]);
  const changed = data !== null && JSON.stringify(data.draft) !== JSON.stringify(data.initial);
  const dirty = changed || pendingCategory || pendingAccount;
  const guard = useDiscardGuard(dirty, busy);
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/gastos-fixos');
  }
  function update(patch: Partial<FixedDraft>) {
    if (patch.paymentMethod === 'credit' && pendingAccount) {
      setError('Conclua ou cancele a criação da conta.');
      return;
    }
    setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
    setError('');
  }
  async function createNamed(kind: 'category' | 'account', name: string) {
    if (locked.current) throw new Error('Aguarde a operação atual.');
    locked.current = true;
    setBusy(true);
    try {
      if (kind === 'category') {
        const item = await repos.categories.create(name);
        setCategories((old) => [...old, item]);
        update({ categoryId: item.id });
      } else {
        const item = await repos.accounts.create(name);
        setAccounts((old) => [...old, item]);
        update({ accountId: item.id });
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function save(remove = false) {
    if (!data || locked.current || guard.leaving) return;
    if (pendingAccount || pendingCategory) {
      setError('Conclua ou cancele a criação da categoria ou conta.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    let saved = false;
    try {
      const today = todayLocal();
      if (remove && data.item)
        await repos.fixed.setState(data.item.id, 'deleted', today, data.item.revisionId);
      else {
        const input = inputFromFixedDraft(data.draft);
        if (data.item)
          await repos.fixed.edit(
            data.item.id,
            input,
            today,
            data.item.revisionId,
            data.draft.state,
          );
        else
          await repos.fixed.create(
            input,
            today,
            data.draft.state === 'inactive' ? 'inactive' : 'active',
          );
      }
      saved = true;
      guard.allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      if (!saved) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  function confirm(remove: boolean) {
    if (!data || locked.current || confirming.current) return;
    if (!remove && (!data.item || data.draft.state === data.initial.state)) {
      void save();
      return;
    }
    confirming.current = true;
    Alert.alert(
      remove ? 'Excluir recorrência?' : 'Alterar situação?',
      remove
        ? 'A exclusão é definitiva para o cadastro. O histórico permanece e as previsões futuras são interrompidas.'
        : 'A mudança afeta as previsões a partir de hoje. Cobranças já registradas são preservadas.',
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
          style: remove ? 'destructive' : 'default',
          onPress: () => {
            confirming.current = false;
            void save(remove);
          },
        },
      ],
      { cancelable: false },
    );
  }
  function reload() {
    const refresh = () => {
      setData(null);
      setLoadError('');
      setError('');
      setPendingAccount(false);
      setPendingCategory(false);
      setRetry((v) => v + 1);
    };
    if (dirty)
      Alert.alert('Atualizar dados?', 'Alterações não salvas serão descartadas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Atualizar', onPress: refresh },
      ]);
    else refresh();
  }
  const draft = data?.draft;
  const disabled = busy || guard.leaving;
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar gasto fixo' : 'Novo gasto fixo' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {!data && !loadError ? (
          <ActivityIndicator accessibilityLabel="Carregando formulário" color={colors.accent} />
        ) : null}
        {loadError ? (
          <AppCard style={styles.group}>
            <AppText tone="error">{loadError}</AppText>
            <CompactAction title="Tentar novamente" onPress={reload} />
            <CompactAction title="Cancelar" onPress={back} />
          </AppCard>
        ) : null}
        {data && draft && !loadError ? (
          <AppCard style={styles.group}>
            {data.item ? (
              <AppText variant="caption" tone="secondary">
                Alterações de cadastro valem para previsões futuras. Para mudar uma competência,
                abra a cobrança.
              </AppText>
            ) : null}
            <FixedField
              label="Nome"
              value={draft.name}
              onChangeText={(name) => update({ name })}
              editable={!disabled}
              maxLength={160}
            />
            <FixedField
              label="Valor (R$)"
              value={draft.amount}
              onChangeText={(amount) => update({ amount })}
              onBlur={() => update({ amount: formatExpenseAmount(draft.amount) })}
              editable={!disabled}
              keyboardType="decimal-pad"
              maxLength={32}
              placeholder="0,00"
            />
            <Choice
              label="Categoria"
              items={categories}
              value={draft.categoryId}
              onChange={(categoryId) => update({ categoryId })}
              onCreate={(name) => createNamed('category', name)}
              onPendingChange={setPendingCategory}
              busy={disabled}
            />
            <SelectMenu
              label="Forma de pagamento"
              display={draft.paymentMethod ? PAYMENT_LABELS[draft.paymentMethod] : 'Selecionar'}
              value={draft.paymentMethod}
              options={PAYMENT_METHODS.map((method) => ({
                id: method,
                name: PAYMENT_LABELS[method],
              }))}
              expanded={menu === 'payment'}
              disabled={disabled}
              onToggle={() => setMenu(menu === 'payment' ? null : 'payment')}
              onSelect={(method) => {
                const paymentMethod = PAYMENT_METHODS.find((item) => item === method);
                if (paymentMethod)
                  update({
                    paymentMethod,
                    cardId: paymentMethod === 'credit' ? draft.cardId : null,
                    accountId: paymentMethod === 'credit' ? null : draft.accountId,
                  });
                setMenu(null);
              }}
            />
            {draft.paymentMethod === 'credit' ? (
              <SelectMenu
                label="Cartão"
                display={cards.find((item) => item.id === draft.cardId)?.name ?? 'Selecionar'}
                value={draft.cardId}
                options={cards
                  .filter((item) => !item.archived || item.id === draft.cardId)
                  .map((item) => ({
                    id: item.id,
                    name: item.name + (item.archived ? ' (arquivado)' : ''),
                  }))}
                expanded={menu === 'card'}
                disabled={disabled}
                onToggle={() => setMenu(menu === 'card' ? null : 'card')}
                onSelect={(cardId) => {
                  update({ cardId });
                  setMenu(null);
                }}
                footer={
                  !cards.some((item) => !item.archived) ? (
                    <AppText variant="caption" tone="secondary">
                      Cadastre um cartão ativo na aba Crédito.
                    </AppText>
                  ) : undefined
                }
              />
            ) : draft.paymentMethod ? (
              <Choice
                label="Conta"
                items={accounts}
                value={draft.accountId}
                onChange={(accountId) => update({ accountId })}
                onCreate={(name) => createNamed('account', name)}
                onPendingChange={setPendingAccount}
                optional={draft.paymentMethod === 'cash'}
                busy={disabled}
              />
            ) : null}
            <FixedField
              label="Dia de cobrança (1–31)"
              value={draft.billingDay}
              keyboardType="number-pad"
              maxLength={2}
              editable={!disabled}
              onChangeText={(billingDay) => update({ billingDay })}
            />
            <FixedField
              label="Início (DD/MM/AAAA)"
              value={draft.startDate}
              editable={!disabled}
              maxLength={10}
              onChangeText={(startDate) => update({ startDate })}
            />
            <FixedField
              label="Término (opcional, DD/MM/AAAA)"
              value={draft.endDate}
              editable={!disabled}
              maxLength={10}
              onChangeText={(endDate) => update({ endDate })}
            />
            <FixedField
              label="Observações (opcional)"
              value={draft.notes}
              editable={!disabled}
              maxLength={500}
              onChangeText={(notes) => update({ notes })}
            />
            <SelectMenu
              label="Situação"
              value={draft.state}
              display={states.find((state) => state.id === draft.state)?.name ?? ''}
              options={data.item ? states : states.filter((state) => state.id !== 'archived')}
              expanded={menu === 'state'}
              disabled={disabled}
              onToggle={() => setMenu(menu === 'state' ? null : 'state')}
              onSelect={(value) => {
                const state = states.find((item) => item.id === value)?.id;
                if (state) update({ state });
                setMenu(null);
              }}
            />
            <View style={styles.split}>
              <AppText variant="label" style={styles.grow}>
                Registro automático
              </AppText>
              <Switch
                accessibilityLabel="Registro automático"
                value={draft.autoPay}
                disabled={disabled}
                onValueChange={(autoPay) => update({ autoPay })}
                trackColor={{ true: colors.primary }}
              />
            </View>
            <AppText variant="caption" tone="secondary">
              Depende também da configuração global. Apenas registro local.
            </AppText>
            {error ? (
              <>
                <AppText tone="error" accessibilityLiveRegion="polite">
                  {error}
                </AppText>
                <CompactAction title="Atualizar dados" disabled={disabled} onPress={reload} />
              </>
            ) : null}
            <View style={styles.row}>
              <CompactAction
                title="Salvar"
                filled
                accent
                disabled={disabled}
                onPress={() => confirm(false)}
              />
              <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
            </View>
            {data.item && !dirty ? (
              <CompactAction
                title="Excluir recorrência"
                disabled={disabled}
                onPress={() => confirm(true)}
              />
            ) : null}
          </AppCard>
        ) : null}
      </ScreenContainer>
    </>
  );
}
