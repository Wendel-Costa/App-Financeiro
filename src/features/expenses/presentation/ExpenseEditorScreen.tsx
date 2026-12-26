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
import { canEditExpense, type ExpenseKind } from '../domain/expense';
import { canEditContribution } from '../../investments/domain/investment';
import { InvestmentRepository } from '../../investments/infrastructure/investment-repository';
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

type EditorData = {
  initial: ExpenseDraft;
  draft: ExpenseDraft;
  kind: ExpenseKind;
  expectedUpdatedAt?: string;
};
export default function ExpenseEditorScreen() {
  const router = useRouter();
  const { id, tipo, origem } = useLocalSearchParams<{
    id?: string;
    tipo?: string;
    origem?: string;
  }>();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseRepository(session), [session]);
  const investments = useMemo(() => new InvestmentRepository(session), [session]);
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
          const simple = tipo === 'aporte' && id === undefined;
          const [rules, cats, accts, cards, limits] = await Promise.all([
            cycleRepo.list(),
            simple ? [] : categoryRepo.list(true),
            accountRepo.list(true),
            simple ? [] : cardRepo.list(true),
            simple ? [] : limitRepo.list(typeof id === 'string' ? id : null),
          ]);
          if (!rules.length)
            throw new Error('Configure o ciclo financeiro antes de registrar gastos.');
          let initial = newExpenseDraft(todayLocal());
          let kind: ExpenseKind = tipo === 'aporte' ? 'investment' : 'expense';
          let expectedUpdatedAt: string | undefined;
          if (id !== undefined) {
            if (typeof id !== 'string' || !id) throw new Error('Gasto não encontrado.');
            const expense = await repo.get(id);
            if (!canEditExpense(expense) && !canEditContribution(expense))
              throw new Error('Movimentação indisponível para edição manual.');
            kind = expense.kind;
            expectedUpdatedAt = expense.updatedAt;
            if (expense.invoiceId && (await invoiceRepo.get(expense.invoiceId)).paidOn !== null)
              throw new Error('Compras de faturas pagas exigem correção do pagamento.');
            initial = draftFromExpense(expense);
          }
          if (active) {
            setData({ initial, draft: { ...initial }, kind, expectedUpdatedAt });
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
      tipo,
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
      id === undefined
        ? data?.kind === 'investment'
          ? 'Aporte não concluído'
          : 'Gasto não concluído'
        : 'Alterações não salvas',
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
    else router.replace(origem === 'investimentos' ? '/investimentos' : '/gastos');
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
    let completed = false;
    try {
      const today = todayLocal();
      const input = () => expenseFromDraft(data.draft, today, data.kind);
      const saved =
        data.kind === 'investment'
          ? typeof id === 'string'
            ? await investments.editContribution(id, input(), today, data.expectedUpdatedAt ?? '')
            : await investments.contributeCash(data.draft, today)
          : typeof id === 'string'
            ? await repo.edit(id, input(), today)
            : await repo.create(input(), today);
      if (origem !== 'investimentos') {
        if (saved.paymentMethod !== 'credit') publishSavedExpenseDate(saved.date);
        else if (id === undefined) publishQuickNotice(saved);
      }
      completed = true;
      setLeaving(true);
      disablePrevention();
      goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o gasto.');
    } finally {
      if (!completed) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  const isInvestment = data ? data.kind === 'investment' : tipo === 'aporte';
  return (
    <>
      <Stack.Screen
        options={{
          title: isInvestment
            ? id === undefined
              ? 'Novo aporte'
              : 'Editar aporte'
            : id === undefined
              ? 'Novo gasto'
              : 'Editar gasto',
        }}
      />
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
            {isInvestment && id ? (
              <AppText variant="caption" tone="secondary">
                Reduzir o aporte pode diminuir os vínculos com metas. Aumentá-lo libera capital sem
                criar vínculos.
              </AppText>
            ) : null}
            <ExpenseForm
              draft={data.draft}
              investment={isInvestment}
              simpleContribution={isInvestment && !id}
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
