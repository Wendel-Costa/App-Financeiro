import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import { useDiscardGuard } from '../../../shared/hooks/useDiscardGuard';
import { CompactAction } from '../../../shared/components/CompactAction';
import { AccountChoice } from '../../../shared/components/AccountChoice';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { Account } from '../../accounts/domain/account';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { getAutomationService } from '../../automations/infrastructure/financial-automation-service';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import {
  AppButton,
  AppCard,
  AppText,
  BrandLogo,
  ScreenContainer,
} from '../../../shared/components';
import { APP_INFO } from '../../../shared/constants/app-info';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import {
  DEFAULT_AUTOMATIONS,
  parseDayInput,
  parseSalaryInput,
  type AutomationPreferences,
} from '../domain/financial-settings';
import {
  FinancialSettingsRepository,
  type FinancialSettingsSnapshot,
} from '../infrastructure/financial-settings-repository';

type Section = 'cycle' | 'salary' | 'automations';

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  disabled: boolean;
  money?: boolean;
};
function Field({ label, value, onChangeText, disabled, money = false }: FieldProps) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        editable={!disabled}
        keyboardType={money ? 'decimal-pad' : 'number-pad'}
        maxLength={money ? 32 : 2}
        style={styles.input}
        placeholder={money ? '0,00' : '20'}
        placeholderTextColor={colors.textSecondary}
      />
    </View>
  );
}

function Toggle({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.toggle}>
      <AppText style={styles.toggleLabel}>{label}</AppText>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: colors.border, true: colors.accent }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repository = useMemo(() => new FinancialSettingsRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountError, setAccountError] = useState(false);
  const [salaryAccount, setSalaryAccount] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<FinancialSettingsSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [cycleDay, setCycleDay] = useState('');
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryDay, setSalaryDay] = useState('20');
  const [salaryAuto, setSalaryAuto] = useState(true);
  const [automations, setAutomations] = useState<AutomationPreferences>(DEFAULT_AUTOMATIONS);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState<{ section: Section; text: string; error: boolean } | null>(
    null,
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      accountRepo
        .list(true)
        .then((result) => {
          if (active) {
            setAccounts(result);
            setAccountError(false);
          }
        })
        .catch(() => {
          if (active) setAccountError(true);
        });
      return () => {
        active = false;
      };
    }, [accountRepo]),
  );

  useEffect(() => {
    let active = true;
    repository
      .load()
      .then((data) => {
        if (!active) return;
        setSnapshot(data);
        const cycle = data.cycleRules[data.cycleRules.length - 1];
        const salary = data.salaryRules[data.salaryRules.length - 1];
        setCycleDay(cycle ? String(cycle.startDay) : '');
        setSalaryAmount(salary ? formatBRL(salary.amountCents).replace('R$ ', '') : '');
        setSalaryDay(String(salary?.receiptDay ?? 20));
        setSalaryAuto(salary?.autoGenerate ?? true);
        setSalaryAccount(salary?.accountId ?? null);
        setAutomations(data.automations);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [repository, attempt]);

  async function save(section: Section, action: () => Promise<void>, success: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await action();
      const report = await getAutomationService(session).reconcile(todayLocal(), true);
      setMessage({
        section,
        text:
          report.status === 'error'
            ? success + ' Não foi possível conferir as automações; tente novamente ao retornar.'
            : success,
        error: false,
      });
    } catch {
      setMessage({
        section,
        text: 'Não foi possível salvar. Confira os dados e tente novamente.',
        error: true,
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function saveCycle() {
    try {
      const day = parseDayInput(cycleDay);
      void save(
        'cycle',
        async () => {
          const rules = await repository.saveCycle(day, todayLocal());
          setSnapshot((old) => (old ? { ...old, cycleRules: rules } : old));
          setCycleDay(String(day));
        },
        'Ciclo financeiro salvo.',
      );
    } catch (error) {
      setMessage({
        section: 'cycle',
        text: error instanceof Error ? error.message : 'Dia inválido.',
        error: true,
      });
    }
  }

  function saveSalary() {
    try {
      const input = {
        ...parseSalaryInput(salaryAmount, salaryDay, salaryAuto),
        ...(salaryAccount ? { accountId: salaryAccount } : {}),
      };
      void save(
        'salary',
        async () => {
          const rules = await repository.saveSalary(input, todayLocal());
          setSnapshot((old) => (old ? { ...old, salaryRules: rules } : old));
          setSalaryAmount(formatBRL(input.amountCents).replace('R$ ', ''));
          setSalaryDay(String(input.receiptDay));
        },
        'Configuração salarial salva.',
      );
    } catch (error) {
      setMessage({
        section: 'salary',
        text: error instanceof Error ? error.message : 'Salário inválido.',
        error: true,
      });
    }
  }

  const today = todayLocal();
  const currentCycle =
    snapshot && snapshot.cycleRules.length > 0
      ? resolveFinancialCycle(today, snapshot.cycleRules)
      : null;
  const lastCycle = snapshot?.cycleRules[snapshot.cycleRules.length - 1];
  const pendingCycle =
    lastCycle?.effectiveFrom && lastCycle.effectiveFrom > today ? lastCycle : null;
  const latestSalary = snapshot?.salaryRules[snapshot.salaryRules.length - 1];

  const cycleChanged = cycleDay.trim() !== (lastCycle ? String(lastCycle.startDay) : '');
  let salaryChanged =
    salaryAmount.trim() !==
      (latestSalary ? formatBRL(latestSalary.amountCents).replace('R$ ', '') : '') ||
    salaryDay.trim() !== String(latestSalary?.receiptDay ?? 20) ||
    salaryAuto !== (latestSalary?.autoGenerate ?? true) ||
    salaryAccount !== (latestSalary?.accountId ?? null);
  if (latestSalary) {
    try {
      const input = parseSalaryInput(salaryAmount, salaryDay, salaryAuto);
      salaryChanged =
        input.amountCents !== latestSalary.amountCents ||
        input.receiptDay !== latestSalary.receiptDay ||
        input.autoGenerate !== latestSalary.autoGenerate ||
        salaryAccount !== (latestSalary.accountId ?? null);
    } catch {
      /* Invalid edits remain visible for validation on save. */
    }
  }
  const automationsChanged =
    !!snapshot &&
    (automations.autoPayInvoices !== snapshot.automations.autoPayInvoices ||
      automations.reserveFixedExpenses !== snapshot.automations.reserveFixedExpenses ||
      automations.autoPayFixedExpenses !== snapshot.automations.autoPayFixedExpenses);

  const dirty = !!snapshot && (cycleChanged || salaryChanged || automationsChanged);
  useDiscardGuard(dirty, busy);

  function discardEdits() {
    if (!snapshot || busyRef.current) return;
    setCycleDay(lastCycle ? String(lastCycle.startDay) : '');
    setSalaryAmount(latestSalary ? formatBRL(latestSalary.amountCents).replace('R$ ', '') : '');
    setSalaryDay(String(latestSalary?.receiptDay ?? 20));
    setSalaryAuto(latestSalary?.autoGenerate ?? true);
    setSalaryAccount(latestSalary?.accountId ?? null);
    setAutomations(snapshot.automations);
    setMessage(null);
  }

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {!snapshot ? (
        <AppCard style={styles.card}>
          {loadError ? (
            <>
              <AppText tone="error">Não foi possível carregar as configurações.</AppText>
              <AppButton
                title="Tentar novamente"
                onPress={() => {
                  setLoadError(false);
                  setAttempt((n) => n + 1);
                }}
              />
            </>
          ) : (
            <ActivityIndicator
              color={colors.accent}
              accessibilityLabel="Carregando configurações"
            />
          )}
        </AppCard>
      ) : (
        <>
          <AppCard style={styles.card}>
            <AppText variant="heading">Ciclo financeiro</AppText>
            <AppText variant="caption" tone="secondary">
              Escolha o dia em que começa seu período de controle. O ciclo não depende do
              recebimento do salário.
            </AppText>
            {currentCycle ? (
              <AppText
                variant="caption"
                tone="secondary"
              >{`Ciclo atual: ${formatDateBR(currentCycle.start)} a ${formatDateBR(currentCycle.endInclusive)}`}</AppText>
            ) : null}
            {pendingCycle && pendingCycle.effectiveFrom ? (
              <AppText tone="accent">
                Mudança para o dia {pendingCycle.startDay} programada para{' '}
                {formatDateBR(pendingCycle.effectiveFrom)}.
              </AppText>
            ) : null}
            <Field
              label="Dia de início do ciclo"
              value={cycleDay}
              onChangeText={setCycleDay}
              disabled={busy}
            />
            {cycleChanged ? (
              <CompactAction
                filled
                accent
                title="Salvar"
                accessibilityLabel="Salvar ciclo"
                onPress={saveCycle}
                disabled={busy}
              />
            ) : null}
            {message?.section === 'cycle' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          <AppCard style={styles.card}>
            <AppText variant="heading">Salário mensal</AppText>
            <AppText variant="caption" tone="secondary">
              Opcional. O salário previsto não é dinheiro recebido.
            </AppText>
            <Field
              label="Valor do salário (R$)"
              value={salaryAmount}
              onChangeText={setSalaryAmount}
              disabled={busy}
              money
            />
            <Field
              label="Dia de recebimento"
              value={salaryDay}
              onChangeText={setSalaryDay}
              disabled={busy}
            />
            <Toggle
              label="Geração automática do salário"
              value={salaryAuto}
              onChange={setSalaryAuto}
              disabled={busy}
            />
            <AccountChoice
              label="Conta de recebimento"
              accounts={accounts}
              value={salaryAccount}
              onChange={setSalaryAccount}
              disabled={busy || accountError}
            />
            {accountError ? (
              <AppText tone="error" variant="caption">
                Não foi possível carregar as contas.
              </AppText>
            ) : null}
            {latestSalary ? (
              <AppText variant="caption" tone="secondary">
                Última configuração: {formatDateBR(latestSalary.effectiveFrom)}.
              </AppText>
            ) : null}
            {salaryChanged ? (
              <CompactAction
                filled
                accent
                title="Salvar"
                accessibilityLabel="Salvar salário"
                onPress={saveSalary}
                disabled={busy}
              />
            ) : null}
            {message?.section === 'salary' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          <AppCard style={styles.card}>
            <AppText variant="heading">Automações</AppText>
            <AppText variant="caption" tone="secondary">
              Os registros automáticos são locais e não movimentam contas bancárias.
            </AppText>
            <Toggle
              label="Pagamento automático de faturas"
              value={automations.autoPayInvoices}
              onChange={(v) => setAutomations((old) => ({ ...old, autoPayInvoices: v }))}
              disabled={busy}
            />
            {automations.autoPayInvoices && !snapshot.automations.autoPayInvoices ? (
              <AppText variant="caption" tone="secondary">
                Inclui faturas vencidas dos cartões com automação ativa.
              </AppText>
            ) : null}
            <Toggle
              label="Considerar gastos fixos na virada do ciclo"
              value={automations.reserveFixedExpenses}
              onChange={(v) => setAutomations((old) => ({ ...old, reserveFixedExpenses: v }))}
              disabled={busy}
            />
            <Toggle
              label="Registro automático de pagamentos de gastos fixos"
              value={automations.autoPayFixedExpenses}
              onChange={(v) => setAutomations((old) => ({ ...old, autoPayFixedExpenses: v }))}
              disabled={busy}
            />
            {automationsChanged ? (
              <CompactAction
                filled
                accent
                title="Salvar"
                accessibilityLabel="Salvar automações"
                onPress={() => {
                  void save(
                    'automations',
                    async () => {
                      const result = await repository.saveAutomations(automations);
                      setSnapshot((old) => (old ? { ...old, automations: result } : old));
                    },
                    'Automações salvas.',
                  );
                }}
                disabled={busy}
              />
            ) : null}
            {message?.section === 'automations' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          {dirty ? (
            <AppButton
              title="Descartar alterações"
              variant="secondary"
              disabled={busy}
              onPress={discardEdits}
            />
          ) : null}
          {busy ? (
            <ActivityIndicator color={colors.accent} accessibilityLabel="Salvando configurações" />
          ) : null}
        </>
      )}
      <AppCard style={styles.card}>
        <AppText variant="heading">Gerenciamento</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Saldo inicial e entradas"
          disabled={busy}
          accessibilityState={{ disabled: busy }}
          onPress={() => router.push('/entradas')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Saldo inicial e entradas</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gerenciar categorias"
          onPress={() => router.push('/categorias')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Gerenciar categorias</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contas e bancos"
          onPress={() => router.push('/contas')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Contas e bancos</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cartões de crédito"
          onPress={() => router.push('/cartoes')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Cartões de crédito</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Modelos de gastos rápidos"
          onPress={() => router.push('/gastos-rapidos')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Modelos de gastos rápidos</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      </AppCard>
      <AppCard style={styles.card}>
        <AppText variant="heading">Dados e backup</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Exportar backup"
          disabled={busy || dirty}
          accessibilityState={{ disabled: busy || dirty }}
          onPress={() => router.push('/backup')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Exportar backup TXT</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restaurar backup"
          disabled={busy || dirty}
          accessibilityState={{ disabled: busy || dirty }}
          onPress={() => router.push('/restaurar-backup')}
          style={styles.link}
        >
          <AppText style={styles.toggleLabel}>Restaurar backup TXT</AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        {dirty ? (
          <AppText variant="caption" tone="secondary">
            Salve ou descarte as alterações antes de acessar os backups.
          </AppText>
        ) : (
          <AppText tone="secondary" variant="caption">
            A restauração substitui os dados atuais e exige uma cópia de segurança.
          </AppText>
        )}
      </AppCard>
      <AppCard style={styles.about}>
        <AppText variant="heading">Sobre o aplicativo</AppText>
        <BrandLogo size={80} />
        <AppText variant="title">{APP_INFO.name}</AppText>
        <AppText tone="secondary">Versão {APP_INFO.version}</AppText>
      </AppCard>
      <View style={styles.footer}>
        <AppText variant="caption" tone="secondary">
          {APP_INFO.name} © {APP_INFO.copyrightYear}
        </AppText>
        <AppText variant="caption" tone="secondary">
          Feito por {APP_INFO.developer}
        </AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: dimensions.minimumTouchTarget,
    gap: spacing.sm,
  },
  field: { gap: spacing.xs },
  input: {
    minHeight: dimensions.minimumTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
  },
  toggleLabel: { flex: 1 },
  about: { alignItems: 'center', gap: spacing.md },
  footer: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl },
});
