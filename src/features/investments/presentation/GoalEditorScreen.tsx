import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { formatExpenseAmount } from '../../expenses/domain/expense-form';
import { DateField } from '../../expenses/presentation/ExpenseForm';
import {
  draftFromGoal,
  goalFromDraft,
  newGoalDraft,
  type GoalDraft,
  type GoalState,
  type InvestmentGoal,
} from '../domain/investment-goal';
import { GoalRepository } from '../infrastructure/goal-repository';

type FormState = { initial: GoalDraft; draft: GoalDraft; item: InvestmentGoal | null };
export default function GoalEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new GoalRepository(session), [session]);
  const [data, setData] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const lock = useRef(false);
  const confirming = useRef(false);
  const dirty = data !== null && JSON.stringify(data.initial) !== JSON.stringify(data.draft);
  const guard = useDiscardGuard(dirty, busy);
  const disabled = busy || guard.leaving;
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      setError('');
      setData(null);
      try {
        if (id !== undefined && typeof id !== 'string') throw new Error('Meta inválida.');
        const item = id ? await repo.get(id) : null;
        if (item?.state === 'deleted') throw new Error('Meta excluída.');
        const initial = item ? draftFromGoal(item) : newGoalDraft();
        if (active) setData({ item, initial, draft: { ...initial } });
      } catch (err) {
        if (active)
          setLoadError(err instanceof Error ? err.message : 'Não foi possível abrir a meta.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, repo, reloadKey]);
  function update(patch: Partial<GoalDraft>) {
    setData((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
    setError('');
  }
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/investimentos');
  }
  function reload() {
    if (dirty) {
      Alert.alert('Atualizar dados?', 'As alterações não salvas serão descartadas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Atualizar', onPress: () => setReloadKey((n) => n + 1) },
      ]);
    } else setReloadKey((n) => n + 1);
  }
  async function save(state?: GoalState) {
    if (!data || lock.current || guard.leaving) return;
    if (state && (!data.item || dirty)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let completed = false;
    try {
      if (state && data.item) await repo.setState(data.item.id, data.item.version, state);
      else {
        const value = goalFromDraft(data.draft);
        if (data.item) await repo.edit(data.item.id, data.item.version, value);
        else await repo.create(value);
      }
      completed = true;
      guard.allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a meta.');
    } finally {
      if (!completed) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  function changeState(state: GoalState) {
    if (lock.current || confirming.current || dirty) return;
    if (state === 'active') {
      void save(state);
      return;
    }
    const deleting = state === 'deleted';
    confirming.current = true;
    Alert.alert(
      deleting ? 'Excluir meta?' : 'Arquivar meta?',
      deleting
        ? 'A meta não poderá ser reativada. Os vínculos serão liberados sem movimentar dinheiro.'
        : 'A meta ficará arquivada. Os vínculos serão liberados e não serão restaurados ao reativá-la.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
          onPress: () => {
            confirming.current = false;
          },
        },
        {
          text: deleting ? 'Excluir' : 'Arquivar',
          style: deleting ? 'destructive' : 'default',
          onPress: () => {
            confirming.current = false;
            void save(state);
          },
        },
      ],
      { cancelable: false },
    );
  }
  const draft = data?.draft;
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar meta' : 'Nova meta' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Carregando meta" color={colors.accent} />
        ) : null}
        {!loading && loadError ? (
          <AppCard style={styles.group}>
            <AppText tone="error" accessibilityLiveRegion="polite">
              {loadError}
            </AppText>
            <CompactAction title="Tentar novamente" onPress={reload} />
            <CompactAction title="Cancelar" onPress={back} />
          </AppCard>
        ) : null}
        {!loading && !loadError && draft && data ? (
          <AppCard style={styles.group}>
            {data.item ? (
              <AppText variant="caption" tone="secondary">
                {data.item.state === 'archived' ? 'Meta arquivada' : 'Meta ativa'}
              </AppText>
            ) : null}
            <AppText variant="label">Nome da meta</AppText>
            <TextInput
              accessibilityLabel="Nome da meta"
              style={styles.input}
              value={draft.name}
              editable={!disabled}
              maxLength={160}
              onChangeText={(name) => update({ name })}
            />
            <AppText variant="label">Valor-alvo (R$)</AppText>
            <TextInput
              accessibilityLabel="Valor-alvo (R$)"
              style={styles.input}
              value={draft.target}
              editable={!disabled}
              keyboardType="decimal-pad"
              maxLength={32}
              placeholder="0,00"
              placeholderTextColor={colors.textSecondary}
              onChangeText={(target) => update({ target })}
              onBlur={() => update({ target: formatExpenseAmount(draft.target) })}
            />
            <DateField
              label="Prazo (opcional)"
              allowFuture
              value={draft.dueDate}
              onChange={(dueDate) => update({ dueDate })}
              busy={disabled}
            />
            {draft.dueDate ? (
              <CompactAction
                title="Limpar prazo"
                disabled={disabled}
                onPress={() => update({ dueDate: '' })}
              />
            ) : null}
            <AppText variant="label">Observações (opcional)</AppText>
            <TextInput
              accessibilityLabel="Observações (opcional)"
              style={styles.input}
              value={draft.notes}
              editable={!disabled}
              maxLength={500}
              onChangeText={(notes) => update({ notes })}
            />
            {error ? (
              <>
                <AppText tone="error" accessibilityLiveRegion="polite">
                  {error}
                </AppText>
                {data.item ? (
                  <CompactAction title="Atualizar dados" disabled={disabled} onPress={reload} />
                ) : null}
              </>
            ) : null}
            <View style={styles.actions}>
              <CompactAction
                title="Salvar"
                filled
                accent
                disabled={disabled || (data.item !== null && !dirty)}
                onPress={() => {
                  void save();
                }}
              />
              <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
            </View>
            {data.item && !dirty ? (
              <View style={styles.actions}>
                <CompactAction
                  title={data.item.state === 'archived' ? 'Reativar meta' : 'Arquivar meta'}
                  disabled={disabled}
                  onPress={() =>
                    changeState(data.item?.state === 'archived' ? 'active' : 'archived')
                  }
                />
                <CompactAction
                  title="Excluir meta"
                  disabled={disabled}
                  onPress={() => changeState('deleted')}
                />
              </View>
            ) : null}
          </AppCard>
        ) : null}
      </ScreenContainer>
    </>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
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
