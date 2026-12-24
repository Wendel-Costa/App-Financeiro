import { useFocusEffect, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, spacing } from '../../../theme';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import { CreditInvoiceRepository } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import {
  invoiceStatus,
  INVOICE_STATUS_LABELS,
  type CreditInvoice,
} from '../../credit-invoices/domain/credit-cycle';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { canEditExpense, PAYMENT_LABELS, type Expense } from '../domain/expense';
import { ExpenseRepository } from '../infrastructure/expense-repository';
import { canEditContribution } from '../../investments/domain/investment';
import { InvestmentRepository } from '../../investments/infrastructure/investment-repository';

type Details = {
  expense: Expense;
  cycle: FinancialCycle;
  category: string;
  account: string;
  cardName?: string;
  invoice?: CreditInvoice;
};
const ORIGINS: Record<Expense['origin'], string> = {
  manual: 'Manual',
  template: 'Gasto rápido',
  fixed: 'Gasto fixo',
  system: 'Sistema',
  import: 'Importação',
};
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <AppText variant="caption" tone="secondary">
        {label}
      </AppText>
      <AppText>{value}</AppText>
    </View>
  );
}
export default function ExpenseDetailsScreen() {
  const router = useRouter();
  const { id, origem } = useLocalSearchParams<{ id?: string; origem?: string }>();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseRepository(session), [session]);
  const investments = useMemo(() => new InvestmentRepository(session), [session]);
  const categories = useMemo(() => new CategoryRepository(session), [session]);
  const cards = useMemo(() => new CreditCardRepository(session), [session]);
  const invoices = useMemo(() => new CreditInvoiceRepository(session), [session]);
  const accounts = useMemo(() => new AccountRepository(session), [session]);
  const [data, setData] = useState<Details | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const refreshing = loadedRevision !== revision;
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const locked = useRef(false);
  const confirming = useRef(false);
  const disablePrevention = usePreventRemove(busy);
  async function remove(expense: Expense) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setActionError('');
    try {
      if (expense.kind === 'investment')
        await investments.cancelContribution(expense.id, expense.updatedAt);
      else await repo.cancel(expense.id);
      setBusy(false);
      disablePrevention();
      if (router.canGoBack()) router.back();
      else router.replace(origem === 'investimentos' ? '/investimentos' : '/gastos');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível excluir o gasto.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function confirmRemoval(expense: Expense) {
    if (locked.current || confirming.current) return;
    confirming.current = true;
    Alert.alert(
      expense.kind === 'investment' ? 'Excluir aporte?' : 'Excluir gasto?',
      expense.kind === 'investment'
        ? 'O aporte será cancelado e seus vínculos serão liberados. Resgates ativos precisam ser cancelados primeiro.'
        : expense.invoiceId
          ? 'A compra será retirada da fatura e o limite será liberado.'
          : 'O gasto será retirado do histórico e do total do ciclo.',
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
            void remove(expense);
          },
        },
      ],
      { cancelable: false },
    );
  }
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setData(null);
      setError('');
      setActionError('');
      async function load() {
        try {
          if (typeof id !== 'string' || !id) {
            if (active) setError('Gasto não encontrado.');
            return;
          }
          const expense = await repo.get(id);
          if (expense.cancelled) throw new Error('Gasto não encontrado.');
          const [cycle, cats, accts, card, invoice] = await Promise.all([
            repo.cycleFor(id),
            categories.list(true),
            accounts.list(true),
            expense.cardId ? cards.get(expense.cardId) : Promise.resolve(undefined),
            expense.invoiceId ? invoices.get(expense.invoiceId) : Promise.resolve(undefined),
          ]);
          const category = cats.find((c) => c.id === expense.categoryId);
          const account = accts.find((a) => a.id === expense.accountId);
          if (active)
            setData({
              expense,
              cycle,
              cardName: card?.name,
              invoice,
              category: category
                ? `${category.name}${category.archived ? ' (arquivada)' : ''}`
                : 'Categoria indisponível',
              account: expense.accountId
                ? account
                  ? `${account.name}${account.archived ? ' (arquivada)' : ''}`
                  : 'Conta indisponível'
                : 'Sem conta',
            });
        } catch (err) {
          if (active)
            setError(err instanceof Error ? err.message : 'Não foi possível carregar o gasto.');
        } finally {
          if (active) setLoadedRevision(revision);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [id, repo, categories, accounts, cards, invoices, revision]),
  );
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {!refreshing && error ? (
        <>
          <AppText tone="error">{error}</AppText>
          <CompactAction title="Tentar novamente" onPress={() => setRevision((old) => old + 1)} />
        </>
      ) : null}
      {refreshing || (!data && !error) ? (
        <ActivityIndicator accessibilityLabel="Carregando gasto" color={colors.accent} />
      ) : null}
      {!refreshing && data ? (
        <>
          <AppCard style={styles.card}>
            <AppText variant="heading">{data.expense.name}</AppText>
            <AppText variant="title">{formatBRL(data.expense.amountCents)}</AppText>
            <Field label="Data" value={formatDateBR(data.expense.date)} />
            <Field label="Categoria" value={data.category} />
            <Field label="Forma de pagamento" value={PAYMENT_LABELS[data.expense.paymentMethod]} />
            <Field
              label={data.expense.paymentMethod === 'credit' ? 'Conta vinculada' : 'Conta'}
              value={data.account}
            />
            {data.invoice ? (
              <>
                <Field label="Cartão" value={data.cardName ?? 'Cartão indisponível'} />
                <Field
                  label="Fechamento da fatura"
                  value={formatDateBR(data.invoice.closingDate)}
                />
                <Field label="Vencimento" value={formatDateBR(data.invoice.dueDate)} />
                <Field
                  label="Status"
                  value={INVOICE_STATUS_LABELS[invoiceStatus(data.invoice, todayLocal())]}
                />
              </>
            ) : null}
            <Field
              label="Tipo"
              value={data.expense.kind === 'expense' ? 'Gasto comum' : 'Aporte'}
            />
            <Field label="Origem" value={ORIGINS[data.expense.origin]} />
            {data.expense.description ? (
              <Field label="Descrição" value={data.expense.description} />
            ) : null}
            <Field
              label={data.invoice ? 'Ciclo da compra' : 'Ciclo financeiro'}
              value={`${formatDateBR(data.cycle.start)} – ${formatDateBR(data.cycle.endInclusive)}`}
            />
          </AppCard>
          {actionError ? (
            <AppText tone="error" accessibilityLiveRegion="polite">
              {actionError}
            </AppText>
          ) : null}
          {(canEditExpense(data.expense) || canEditContribution(data.expense)) &&
          (!data.invoice || data.invoice.paidOn === null) ? (
            <View style={styles.actions}>
              <CompactAction
                title="Editar"
                filled
                accent
                disabled={busy}
                onPress={() =>
                  router.push({
                    pathname: '/gasto-formulario',
                    params: {
                      id: data.expense.id,
                      ...(data.expense.kind === 'investment'
                        ? { tipo: 'aporte', origem: origem ?? 'gastos' }
                        : {}),
                    },
                  })
                }
              />
              {data.expense.kind === 'expense' ? (
                <CompactAction
                  title="Criar modelo"
                  disabled={busy}
                  onPress={() =>
                    router.push({
                      pathname: '/gasto-modelo-formulario',
                      params: { expenseId: data.expense.id },
                    })
                  }
                />
              ) : null}
              <CompactAction
                title="Excluir"
                filled
                disabled={busy}
                onPress={() => confirmRemoval(data.expense)}
              />
            </View>
          ) : null}
          {busy ? (
            <ActivityIndicator accessibilityLabel="Excluindo gasto" color={colors.accent} />
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  card: { gap: spacing.md },
  field: { gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
