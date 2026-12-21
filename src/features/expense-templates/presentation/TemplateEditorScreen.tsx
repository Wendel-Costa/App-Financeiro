import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, spacing } from '../../../theme';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Category } from '../../categories/domain/category';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import { ExpenseRepository } from '../../expenses/infrastructure/expense-repository';
import {
  hasTemplateChanges,
  newTemplateDraft,
  templateDraftFromExpense,
  templateDraftFromModel,
  templateFromDraft,
  type TemplateDraft,
} from '../domain/expense-template';
import { ExpenseTemplateRepository } from '../infrastructure/expense-template-repository';
import { TemplateEditorFields } from './TemplateFields';
import { useDiscardGuard } from './useDiscardGuard';

export default function TemplateEditorScreen() {
  const router = useRouter();
  const { id, expenseId } = useLocalSearchParams<{ id?: string; expenseId?: string }>();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseTemplateRepository(session), [session]);
  const expenses = useMemo(() => new ExpenseRepository(session), [session]);
  const cats = useMemo(() => new CategoryRepository(session), [session]);
  const cardsRepo = useMemo(() => new CreditCardRepository(session), [session]);
  const accts = useMemo(() => new AccountRepository(session), [session]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [data, setData] = useState<{ initial: TemplateDraft; draft: TemplateDraft } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { leaving, allowExit } = useDiscardGuard(
    data !== null && hasTemplateChanges(data.draft, data.initial),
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
          if (
            (id !== undefined && typeof id !== 'string') ||
            (expenseId !== undefined && typeof expenseId !== 'string') ||
            (id && expenseId)
          )
            throw new Error('Modelo inválido.');
          const [categories, accounts, cards, initial] = await Promise.all([
            cats.list(true),
            accts.list(true),
            cardsRepo.list(true),
            id
              ? repo.get(id).then(templateDraftFromModel)
              : expenseId
                ? expenses.get(expenseId).then(templateDraftFromExpense)
                : Promise.resolve(newTemplateDraft()),
          ]);
          if (active) {
            setCategories(categories);
            setAccounts(accounts);
            setCards(cards);
            setData({ initial, draft: initial });
          }
        } catch (err) {
          if (active)
            setLoadError(
              err instanceof Error ? err.message : 'Não foi possível carregar o modelo.',
            );
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [id, expenseId, repo, expenses, cats, accts, cardsRepo]),
  );
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/gastos-rapidos');
  }
  function update(patch: Partial<TemplateDraft>) {
    setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
    setError('');
  }
  async function save() {
    if (!data || locked.current || leaving) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const input = templateFromDraft(data.draft);
      if (id) await repo.edit(id, input);
      else await repo.create(input);
      allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o modelo.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar modelo' : 'Novo modelo' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Carregando modelo" color={colors.accent} />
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
              <TemplateEditorFields
                draft={data.draft}
                onChange={update}
                categories={categories}
                accounts={accounts}
                cards={cards}
                busy={busy || leaving}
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
    </>
  );
}
const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
});
