import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { todayLocal } from '../../../core/dates/dates';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, spacing } from '../../../theme';
import type { CreditLimit } from '../../credit-cards/domain/credit-limit';
import { CreditLimitRepository } from '../../credit-cards/infrastructure/credit-limit-repository';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import { ExpenseRepository } from '../../expenses/infrastructure/expense-repository';
import { publishSavedExpenseDate } from '../../expenses/presentation/expense-navigation';
import {
  initialQuickDraft,
  type ExpenseTemplate,
  type QuickDraft,
} from '../domain/expense-template';
import { ExpenseTemplateRepository } from '../infrastructure/expense-template-repository';
import { QuickFields } from './TemplateFields';
import { useDiscardGuard } from './useDiscardGuard';
import { publishQuickNotice } from './quick-notice';

export default function QuickExpenseScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const session = useDatabase();
  const templates = useMemo(() => new ExpenseTemplateRepository(session), [session]);
  const expenses = useMemo(() => new ExpenseRepository(session), [session]);
  const cats = useMemo(() => new CategoryRepository(session), [session]);
  const cardsRepo = useMemo(() => new CreditCardRepository(session), [session]);
  const limitRepo = useMemo(() => new CreditLimitRepository(session), [session]);
  const [limits, setLimits] = useState<CreditLimit[]>([]);
  const accts = useMemo(() => new AccountRepository(session), [session]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [data, setData] = useState<{
    template: ExpenseTemplate;
    initial: QuickDraft;
    draft: QuickDraft;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { leaving, allowExit } = useDiscardGuard(
    data !== null && JSON.stringify(data.initial) !== JSON.stringify(data.draft),
    busy,
  );
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setLoadError('');
      setData(null);
      async function load() {
        try {
          if (typeof id !== 'string' || !id) throw new Error('Modelo não encontrado.');
          const [template, categories, accounts, cards, limits] = await Promise.all([
            templates.get(id),
            cats.list(true),
            accts.list(true),
            cardsRepo.list(true),
            limitRepo.list(),
          ]);
          const initial = initialQuickDraft(template, todayLocal());
          if (active) {
            setData({ template, initial, draft: initial });
            setCategories(categories);
            setAccounts(accounts);
            setCards(cards);
            setLimits(limits);
          }
        } catch (err) {
          if (active)
            setLoadError(
              err instanceof Error ? err.message : 'Não foi possível abrir o gasto rápido.',
            );
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [templates, cats, accts, cardsRepo, limitRepo, id]),
  );
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/gastos');
  }
  async function save() {
    if (!data || locked.current || leaving) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const expense = await expenses.createFromTemplate(data.template.id, data.draft, todayLocal());
      if (expense.paymentMethod !== 'credit') publishSavedExpenseDate(expense.date);
      publishQuickNotice(expense);
      allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar o gasto rápido.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando gasto rápido" color={colors.accent} />
      ) : null}
      {!loading && loadError ? (
        <>
          <AppText tone="error">{loadError}</AppText>
          <CompactAction title="Voltar" onPress={back} />
        </>
      ) : null}
      {!loading && data ? (
        <AppCard>
          <View style={styles.form}>
            <AppText variant="heading">{data.template.name}</AppText>
            <QuickFields
              template={data.template}
              draft={data.draft}
              categories={categories}
              accounts={accounts}
              cards={cards}
              limits={limits}
              busy={busy || leaving}
              onChange={(patch) => {
                setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
                setError('');
              }}
            />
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
                disabled={busy || leaving}
                onPress={() => {
                  void save();
                }}
              />
              <CompactAction title="Cancelar" filled disabled={busy || leaving} onPress={back} />
            </View>
          </View>
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
});
