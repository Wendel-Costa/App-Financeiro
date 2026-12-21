import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { todayLocal } from '../../../core/dates/dates';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import type { CreditLimit } from '../../credit-cards/domain/credit-limit';
import { CreditLimitRepository } from '../../credit-cards/infrastructure/credit-limit-repository';
import { publishQuickNotice } from '../../expense-templates/presentation/quick-notice';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import { CreditInvoiceRepository } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { canEditExpense } from '../domain/expense';
import {
  draftFromExpense,
  expenseFromDraft,
  hasExpenseDraftChanges,
  newExpenseDraft,
  type ExpenseDraft,
} from '../domain/expense-form';
import { ExpenseRepository } from '../infrastructure/expense-repository';
import { publishSavedExpenseDate } from './expense-navigation';
import { ExpenseForm } from './ExpenseForm';

type EditorData = { initial: ExpenseDraft; draft: ExpenseDraft };
export default function ExpenseEditorScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseRepository(session), [session]);
  const categoryRepo = useMemo(() => new CategoryRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const cardRepo = useMemo(() => new CreditCardRepository(session), [session]);
  const limitRepo = useMemo(() => new CreditLimitRepository(session), [session]);
  const [limits, setLimits] = useState<CreditLimit[]>([]);
  const invoiceRepo = useMemo(() => new CreditInvoiceRepository(session), [session]);
  const cycleRepo = useMemo(() => new CycleRuleRepository(session), [session]);
  const [data, setData] = useState<EditorData | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const [pendingCategory, setPendingCategory] = useState(false);
  const [pendingAccount, setPendingAccount] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const locked = useRef(false);
  const dialogOpen = useRef(false);
  const loading = loadedRevision !== revision;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setData(null);
      setLoadError('');
      async function load() {
        try {
          const [rules, cats, accts, cards, limits] = await Promise.all([
            cycleRepo.list(),
            categoryRepo.list(true),
            accountRepo.list(true),
            cardRepo.list(true),
            limitRepo.list(typeof id === 'string' ? id : null),
          ]);
          if (!rules.length)
            throw new Error('Configure o ciclo financeiro antes de registrar gastos.');
          let initial = newExpenseDraft(todayLocal());
          if (id !== undefined) {
            if (typeof id !== 'string' || !id) throw new Error('Gasto não encontrado.');
            const expense = await repo.get(id);
            if (!canEditExpense(expense)) throw new Error('Gasto indisponível para edição manual.');
            if (expense.invoiceId && (await invoiceRepo.get(expense.invoiceId)).paidOn !== null)
              throw new Error('Compras de faturas pagas exigem correção do pagamento.');
            initial = draftFromExpense(expense);
          }
          if (active) {
            setData({ initial, draft: { ...initial } });
            setCategories(cats);
            setAccounts(accts);
            setCards(cards);
            setLimits(limits);
          }
        } catch (err) {
          if (active)
            setLoadError(
              err instanceof Error ? err.message : 'Não foi possível abrir o formulário.',
            );
        } finally {
          if (active) setLoadedRevision(revision);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [
      repo,
      categoryRepo,
      accountRepo,
      cardRepo,
      invoiceRepo,
      limitRepo,
      cycleRepo,
      id,
      revision,
    ]),
  );

  const dirty =
    (data !== null && hasExpenseDraftChanges(data.draft, data.initial)) ||
    pendingCategory ||
    pendingAccount;
  const disablePrevention = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (locked.current || dialogOpen.current) return;
    dialogOpen.current = true;
    Alert.alert(
      id === undefined ? 'Gasto não concluído' : 'Alterações não salvas',
      'Deseja sair sem salvar?',
      [
        {
          text: 'Continuar',
          style: 'cancel',
          onPress: () => {
            dialogOpen.current = false;
          },
        },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: () => {
            dialogOpen.current = false;
            setLeaving(true);
            repeat();
          },
        },
      ],
      { cancelable: false },
    );
  });

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/gastos');
  }
  function update(patch: Partial<ExpenseDraft>) {
    if (patch.paymentMethod === 'credit' && pendingAccount) {
      setError('Conclua ou cancele a criação da conta antes de trocar a forma de pagamento.');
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
        const item = await categoryRepo.create(name);
        setCategories((old) => [...old, item]);
        update({ categoryId: item.id });
      } else {
        const item = await accountRepo.create(name);
        setAccounts((old) => [...old, item]);
        update({ accountId: item.id });
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!data || locked.current || leaving) return;
    if (pendingCategory || pendingAccount) {
      setError('Conclua ou cancele a criação da categoria ou conta antes de salvar.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const today = todayLocal();
      const value = expenseFromDraft(data.draft, today);
      const saved =
        typeof id === 'string'
          ? await repo.edit(id, value, today)
          : await repo.create(value, today);
      if (saved.paymentMethod !== 'credit') publishSavedExpenseDate(saved.date);
      else if (id === undefined) publishQuickNotice(saved);
      setLeaving(true);
      disablePrevention();
      goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o gasto.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Stack.Screen options={{ title: id === undefined ? 'Novo gasto' : 'Editar gasto' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Carregando formulário" color={colors.accent} />
        ) : null}
        {!loading && loadError ? (
          <>
            <AppText tone="error">{loadError}</AppText>
            <CompactAction title="Tentar novamente" onPress={() => setRevision((old) => old + 1)} />
            <CompactAction title="Cancelar" onPress={goBack} />
          </>
        ) : null}
        {!loading && !loadError && data ? (
          <AppCard>
            <ExpenseForm
              draft={data.draft}
              onChange={update}
              categories={categories}
              accounts={accounts}
              cards={cards}
              limits={limits}
              onCreateCategory={(name) => createNamed('category', name)}
              onCreateAccount={(name) => createNamed('account', name)}
              onPendingCategory={setPendingCategory}
              onPendingAccount={setPendingAccount}
              busy={busy || leaving}
              error={error}
              onSave={() => {
                void save();
              }}
              onCancel={goBack}
            />
          </AppCard>
        ) : null}
      </ScreenContainer>
    </>
  );
}
