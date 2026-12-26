import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NativeDateField } from '../../../shared/components/NativeDateField';
import {
  Platform,
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import {
  automationFailure,
  getAutomationService,
} from '../../automations/infrastructure/financial-automation-service';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL, parseBRL, maskBalance } from '../../../core/money/money';
import { AccountChoice } from '../../../shared/components/AccountChoice';
import { CompactAction } from '../../../shared/components/CompactAction';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import {
  resolveFinancialCycle,
  type FinancialCycleRule,
} from '../../financial-cycles/domain/financial-cycle';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  INCOME_KINDS,
  INCOME_LABELS,
  type Income,
  type IncomeKind,
  type OpeningBalance,
} from '../domain/income';
import { IncomeRepository } from '../infrastructure/income-repository';

type Draft = {
  id?: string;
  date: string;
  kind: IncomeKind;
  description: string;
  amount: string;
  accountId: string | null;
};
function cycleLabel(date: string, rules: readonly FinancialCycleRule[]): string | null {
  if (!rules.length) return null;
  try {
    return formatDateBR(resolveFinancialCycle(date, rules).start);
  } catch {
    return null;
  }
}
const blank = (): Draft => ({
  date: todayLocal(),
  kind: 'extra',
  description: '',
  amount: '',
  accountId: null,
});
function Field({
  label,
  value,
  onChange,
  disabled,
  money = false,
  date = false,
  bank = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  money?: boolean;
  date?: boolean;
  bank?: boolean;
}) {
  if (Platform.OS === 'android' && date)
    return (
      <NativeDateField label={label} value={value} onChange={onChange} disabled={!!disabled} />
    );
  return (
    <View style={styles.field}>
      <AppText variant="label">{date ? label + ' (AAAA-MM-DD)' : label}</AppText>
      <TextInput
        accessibilityLabel={date ? label + ' (AAAA-MM-DD)' : label}
        value={value}
        onChangeText={onChange}
        editable={!disabled}
        autoCorrect={false}
        keyboardType={bank ? 'number-pad' : money ? 'decimal-pad' : 'default'}
        maxLength={money ? 32 : 160}
        style={styles.input}
      />
    </View>
  );
}
export default function IncomeScreen() {
  const session = useDatabase();
  const automation = useMemo(() => getAutomationService(session), [session]);
  const repo = useMemo(() => new IncomeRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const cycleRepo = useMemo(() => new CycleRuleRepository(session), [session]);
  const [items, setItems] = useState<Income[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cycles, setCycles] = useState<readonly FinancialCycleRule[]>([]);
  const [opening, setOpening] = useState<OpeningBalance | null>(null);
  const [openingEdit, setOpeningEdit] = useState(false);
  const [openingDate, setOpeningDate] = useState<string>(todayLocal());
  const [openingAmount, setOpeningAmount] = useState('0,00');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const loading = useRef({ generation: 0 });
  const load = useCallback(
    async (reconcile = true, fresh = false) => {
      const request = ++loading.current.generation;
      const report = reconcile
        ? await automation.reconcile(todayLocal(), fresh)
        : automation.latest;
      const [list, initial, accts, rules] = await Promise.all([
        repo.list(),
        repo.opening(),
        accountRepo.list(true),
        cycleRepo.list(),
      ]);
      if (loading.current.generation !== request) return;
      setWarning(automationFailure(report));
      setItems(list);
      setOpening(initial);
      setAccounts(accts);
      setCycles(rules);
    },
    [repo, accountRepo, cycleRepo, automation],
  );
  useEffect(() => {
    let active = true;
    const tracker = loading.current;
    const refresh = (reconcile: boolean) => {
      if (!locked.current)
        void load(reconcile).catch(() => {
          if (active) setError('Não foi possível carregar as entradas.');
        });
    };
    const unsubscribe = automation.subscribe(() => refresh(false));
    refresh(true);
    return () => {
      active = false;
      tracker.generation++;
      unsubscribe();
    };
  }, [load, automation]);
  async function mutate(action: () => Promise<unknown>, close: () => void) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
    try {
      await load(true, true);
    } catch {
      setError('Não foi possível atualizar as entradas. Tente novamente.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function startOpening() {
    setOpeningDate(opening?.startDate ?? todayLocal());
    setOpeningAmount(opening ? formatBRL(opening.amountCents).replace('R$ ', '') : '0,00');
    setError('');
    setOpeningEdit(true);
  }
  function update(values: Partial<Draft>) {
    setDraft((old) => (old ? { ...old, ...values } : old));
  }
  function saveDraft() {
    if (!draft) return;
    const value = draft;
    void mutate(
      async () => {
        const input = {
          date: value.date.trim(),
          kind: value.kind,
          description: value.description,
          amountCents: parseBRL(value.amount),
          accountId: value.accountId,
        };
        return value.id
          ? repo.edit(value.id, input, todayLocal())
          : repo.create(input, todayLocal());
      },
      () => setDraft(null),
    );
  }
  const showOpening =
    !opening ||
    !cycles.length ||
    todayLocal() < resolveFinancialCycle(opening.startDate, cycles).endExclusive;
  const editor = draft ? (
    <View style={styles.editor}>
      <Field
        label="Data"
        date
        value={draft.date}
        onChange={(date) => update({ date })}
        disabled={busy}
      />
      {!draft.id ? (
        <View style={styles.choices}>
          {INCOME_KINDS.map((kind) => (
            <Pressable
              key={kind}
              accessibilityRole="button"
              accessibilityState={{ selected: draft.kind === kind, disabled: busy }}
              disabled={busy}
              onPress={() => update({ kind })}
              style={[styles.choice, draft.kind === kind && styles.selected]}
            >
              <AppText variant="label">{INCOME_LABELS[kind]}</AppText>
            </Pressable>
          ))}
        </View>
      ) : (
        <AppText variant="label">{INCOME_LABELS[draft.kind]}</AppText>
      )}
      <Field
        label="Valor (R$)"
        value={draft.amount}
        onChange={(amount) => update({ amount })}
        disabled={busy}
        money
      />
      <Field
        label="Descrição"
        value={draft.description}
        onChange={(description) => update({ description })}
        disabled={busy}
      />
      <AccountChoice
        accounts={accounts}
        value={draft.accountId}
        onChange={(accountId) => update({ accountId })}
        disabled={busy}
      />
      <View style={styles.actions}>
        <CompactAction filled title="Salvar" accent disabled={busy} onPress={saveDraft} />
        <CompactAction
          filled
          title="Cancelar"
          disabled={busy}
          onPress={() => {
            setDraft(null);
            setError('');
          }}
        />
      </View>
    </View>
  ) : null;
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {warning ? (
        <AppCard>
          <AppText tone="warning">{warning}</AppText>
          <CompactAction
            title="Tentar novamente"
            onPress={() =>
              void load().catch(() => setError('Não foi possível carregar as entradas.'))
            }
            disabled={busy}
          />
        </AppCard>
      ) : null}
      {error ? (
        <AppText tone="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      {items === null ? (
        error ? (
          <CompactAction
            title="Tentar novamente"
            onPress={() => {
              setError('');
              void load().catch(() => setError('Não foi possível carregar as entradas.'));
            }}
          />
        ) : (
          <ActivityIndicator accessibilityLabel="Carregando entradas" color={colors.accent} />
        )
      ) : (
        <>
          {showOpening ? (
            <AppCard style={styles.editor}>
              <AppText variant="heading">Saldo inicial</AppText>
              {openingEdit ? (
                <>
                  <Field
                    label="Início do controle"
                    date
                    value={openingDate}
                    onChange={setOpeningDate}
                    disabled={busy || opening !== null}
                  />
                  <Field
                    label="Saldo inicial (R$)"
                    bank
                    value={openingAmount}
                    onChange={(value) => setOpeningAmount(maskBalance(value))}
                    disabled={busy}
                    money
                  />
                  <CompactAction
                    title={
                      openingAmount.startsWith('-') ? 'Usar saldo positivo' : 'Usar saldo negativo'
                    }
                    disabled={busy}
                    onPress={() =>
                      setOpeningAmount((old) => (old.startsWith('-') ? old.slice(1) : '-' + old))
                    }
                  />
                  {!opening ? (
                    <AppText variant="caption" tone="secondary">
                      A data inicial não poderá ser alterada após salvar.
                    </AppText>
                  ) : null}
                  <View style={styles.actions}>
                    <CompactAction
                      filled
                      title="Salvar"
                      accent
                      disabled={busy}
                      onPress={() => {
                        void mutate(
                          () =>
                            repo.saveOpening(
                              {
                                startDate: openingDate.trim(),
                                amountCents: parseBRL(openingAmount),
                              },
                              todayLocal(),
                            ),
                          () => setOpeningEdit(false),
                        );
                      }}
                    />
                    <CompactAction
                      filled
                      title="Cancelar"
                      disabled={busy}
                      onPress={() => setOpeningEdit(false)}
                    />
                  </View>
                </>
              ) : (
                <>
                  {opening ? (
                    <>
                      <AppText variant="heading">{formatBRL(opening.amountCents)}</AppText>
                      <AppText variant="caption" tone="secondary">
                        Desde {formatDateBR(opening.startDate)}
                      </AppText>
                    </>
                  ) : (
                    <AppText tone="secondary" variant="caption">
                      Não configurado
                    </AppText>
                  )}
                  <CompactAction
                    title={opening ? 'Editar saldo' : 'Configurar'}
                    disabled={busy || draft !== null}
                    onPress={startOpening}
                  />
                </>
              )}
            </AppCard>
          ) : null}
          <View style={styles.actions}>
            <AppText variant="heading" style={styles.grow}>
              Histórico
            </AppText>
            <CompactAction
              title="+ Nova entrada"
              accent
              disabled={busy || draft !== null || (showOpening && openingEdit)}
              onPress={() => {
                setDraft(blank());
                setError('');
              }}
            />
          </View>
          {draft && !draft.id ? <AppCard>{editor}</AppCard> : null}
          {items.length === 0 ? (
            <AppText tone="secondary" variant="caption">
              Nenhuma entrada.
            </AppText>
          ) : null}
          {items.map((item) => (
            <AppCard key={item.id} style={styles.editor}>
              {draft?.id === item.id ? (
                editor
              ) : (
                <>
                  <View style={styles.actions}>
                    <AppText variant="label" style={styles.grow}>
                      {item.description}
                    </AppText>
                    <AppText variant="label" tone="success">
                      {formatBRL(item.amountCents)}
                    </AppText>
                  </View>
                  <AppText variant="caption" tone="secondary">
                    {formatDateBR(item.date)} · {INCOME_LABELS[item.kind]}
                    {item.origin === 'automatic' ? ' · Automático' : ''}
                  </AppText>
                  {item.salaryMonth ? (
                    <AppText variant="caption" tone="secondary">
                      Competência: {item.salaryMonth.slice(5)}/{item.salaryMonth.slice(0, 4)}
                    </AppText>
                  ) : null}
                  {cycleLabel(item.date, cycles) ? (
                    <AppText variant="caption" tone="secondary">
                      Ciclo: {cycleLabel(item.date, cycles)}
                    </AppText>
                  ) : null}
                  {item.accountId ? (
                    <AppText variant="caption" tone="secondary">
                      {accounts.find((a) => a.id === item.accountId)?.name ?? 'Conta indisponível'}
                    </AppText>
                  ) : null}
                  <View style={styles.actions}>
                    <CompactAction
                      title="Editar"
                      disabled={busy || draft !== null || (showOpening && openingEdit)}
                      onPress={() => {
                        setDraft({
                          id: item.id,
                          date: item.date,
                          kind: item.kind,
                          description: item.description,
                          amount: formatBRL(item.amountCents).replace('R$ ', ''),
                          accountId: item.accountId,
                        });
                        setError('');
                      }}
                    />
                    <CompactAction
                      title="Excluir"
                      disabled={busy || draft !== null || (showOpening && openingEdit)}
                      onPress={() =>
                        Alert.alert(
                          'Excluir entrada?',
                          'Esta entrada deixará de compor o histórico ativo.',
                          [
                            { text: 'Cancelar', style: 'cancel' },
                            {
                              text: 'Excluir',
                              style: 'destructive',
                              onPress: () => {
                                void mutate(
                                  () => repo.cancel(item.id),
                                  () => undefined,
                                );
                              },
                            },
                          ],
                        )
                      }
                    />
                  </View>
                </>
              )}
            </AppCard>
          ))}
        </>
      )}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  editor: { gap: spacing.xs },
  field: { gap: spacing.xs },
  input: {
    minHeight: dimensions.minimumTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 16,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  choice: {
    minHeight: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { backgroundColor: colors.secondary, borderColor: colors.accent },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  grow: { flex: 1 },
});
