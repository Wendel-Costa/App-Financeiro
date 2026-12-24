import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL, parseBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { formatExpenseAmount } from '../../expenses/domain/expense-form';
import { validateAllocationSet, type AllocationEditorData } from '../domain/investment-allocation';
import { AllocationRepository } from '../infrastructure/allocation-repository';

type Draft = Record<string, string>;
type Form = { snapshot: AllocationEditorData; initial: Draft; draft: Draft };
function entriesFromDraft(form: Form) {
  return form.snapshot.goals.map((goal) => ({
    goalId: goal.id,
    amountCents: form.draft[goal.id]?.trim() ? parseBRL(form.draft[goal.id]!) : 0,
  }));
}
function preview(form: Form) {
  try {
    return validateAllocationSet(
      entriesFromDraft(form),
      form.snapshot.capacityCents,
      form.snapshot.goals.map((g) => g.id),
    );
  } catch {
    return null;
  }
}

export default function AllocationEditorScreen() {
  const { aporteId } = useLocalSearchParams<{ aporteId?: string }>();
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new AllocationRepository(session), [session]);
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const lock = useRef(false);
  const dirty = form !== null && JSON.stringify(form.initial) !== JSON.stringify(form.draft);
  const guard = useDiscardGuard(dirty, busy);
  const disabled = busy || guard.leaving;
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      setError('');
      setForm(null);
      try {
        if (typeof aporteId !== 'string' || !aporteId)
          throw new Error('Selecione um aporte válido.');
        const snapshot = await repo.editor(aporteId, todayLocal());
        const amounts = new Map(
          snapshot.allocations.map((item) => [item.goalId, item.amountCents]),
        );
        const initial: Draft = Object.fromEntries(
          snapshot.goals.map((goal) => {
            const amount = amounts.get(goal.id) ?? 0;
            return [goal.id, amount ? formatBRL(amount).replace('R$ ', '') : ''];
          }),
        );
        if (active) setForm({ snapshot, initial, draft: { ...initial } });
      } catch (err) {
        if (active)
          setLoadError(
            err instanceof Error ? err.message : 'Não foi possível carregar as alocações.',
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [aporteId, repo, revision]);
  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/investimentos');
  }
  function update(id: string, value: string) {
    setForm((old) => (old ? { ...old, draft: { ...old.draft, [id]: value } } : old));
    setError('');
  }
  function reload() {
    if (dirty)
      Alert.alert('Atualizar dados?', 'As alterações não salvas serão descartadas.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Atualizar', onPress: () => setRevision((n) => n + 1) },
      ]);
    else setRevision((n) => n + 1);
  }
  async function save() {
    if (!form || lock.current || guard.leaving || !dirty) return;
    lock.current = true;
    setBusy(true);
    setError('');
    let completed = false;
    try {
      const entries = entriesFromDraft(form);
      validateAllocationSet(
        entries,
        form.snapshot.capacityCents,
        form.snapshot.goals.map((g) => g.id),
      );
      await repo.replace(form.snapshot.contributionId, todayLocal(), form.snapshot.token, entries);
      completed = true;
      guard.allowExit();
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar as alocações.');
    } finally {
      if (!completed) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const totals = form ? preview(form) : null;
  return (
    <>
      <Stack.Screen options={{ title: 'Alocar aporte' }} />
      <ScreenContainer includeTopInset={false} includeBottomInset>
        {loading ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Carregando alocações" />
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
        {!loading && !loadError && form ? (
          <>
            <AppCard variant="highlight" style={styles.group}>
              <AppText variant="heading">{form.snapshot.name}</AppText>
              <AppText variant="caption" tone="secondary">
                {formatDateBR(form.snapshot.date)}
              </AppText>
              <AppText variant="label">Capital do aporte</AppText>
              <AppText variant="title">{formatBRL(form.snapshot.capacityCents)}</AppText>
              {totals ? (
                <>
                  <AppText>Distribuído: {formatBRL(totals.totalCents)}</AppText>
                  <AppText>Sem vínculo: {formatBRL(totals.unallocatedCents)}</AppText>
                </>
              ) : (
                <AppText tone="error" variant="caption">
                  Revise os valores. A soma não pode ultrapassar o capital do aporte.
                </AppText>
              )}
            </AppCard>
            <AppCard style={styles.group}>
              <AppText variant="heading">Distribuir entre metas</AppText>
              <AppText variant="caption" tone="secondary">
                Informe o valor deste aporte destinado a cada meta. Zero ou vazio libera o vínculo,
                sem movimentar dinheiro.
              </AppText>
              {!form.snapshot.goals.length ? (
                <AppText tone="secondary">
                  Nenhuma meta ativa. Crie ou reative uma meta em Investimentos.
                </AppText>
              ) : null}
              {form.snapshot.goals.map((goal) => (
                <View key={goal.id} style={styles.field}>
                  <AppText variant="label">{goal.name}</AppText>
                  <AppText variant="caption" tone="secondary">
                    Valor-alvo: {formatBRL(goal.targetCents)}
                  </AppText>
                  <TextInput
                    accessibilityLabel={'Alocação para ' + goal.name}
                    style={styles.input}
                    value={form.draft[goal.id] ?? ''}
                    editable={!disabled}
                    keyboardType="decimal-pad"
                    maxLength={32}
                    placeholder="0,00"
                    placeholderTextColor={colors.textSecondary}
                    onChangeText={(value) => update(goal.id, value)}
                    onBlur={() => update(goal.id, formatExpenseAmount(form.draft[goal.id] ?? ''))}
                  />
                </View>
              ))}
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
                  filled
                  accent
                  disabled={disabled || !dirty || !form.snapshot.goals.length}
                  onPress={() => {
                    void save();
                  }}
                />
                <CompactAction title="Cancelar" filled disabled={disabled} onPress={back} />
              </View>
            </AppCard>
          </>
        ) : null}
      </ScreenContainer>
    </>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  field: {
    gap: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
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
