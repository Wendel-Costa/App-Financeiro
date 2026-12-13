import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, TextInput, View } from 'react-native';

import { useDatabase } from '../../../core/database/DatabaseProvider';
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
import {
  DEFAULT_CYCLE_START_DAY,
  resolveFinancialCycle,
} from '../../financial-cycles/domain/financial-cycle';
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
  const [snapshot, setSnapshot] = useState<FinancialSettingsSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [cycleDay, setCycleDay] = useState(String(DEFAULT_CYCLE_START_DAY));
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryDay, setSalaryDay] = useState('20');
  const [salaryAuto, setSalaryAuto] = useState(true);
  const [automations, setAutomations] = useState<AutomationPreferences>(DEFAULT_AUTOMATIONS);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState<{ section: Section; text: string; error: boolean } | null>(
    null,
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
        setCycleDay(String(cycle?.startDay ?? DEFAULT_CYCLE_START_DAY));
        setSalaryAmount(salary ? formatBRL(salary.amountCents).replace('R$ ', '') : '');
        setSalaryDay(String(salary?.receiptDay ?? 20));
        setSalaryAuto(salary?.autoGenerate ?? true);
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
      setMessage({ section, text: success, error: false });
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
      const input = parseSalaryInput(salaryAmount, salaryDay, salaryAuto);
      void save(
        'salary',
        async () => {
          const rules = await repository.saveSalary(input, todayLocal());
          setSnapshot((old) => (old ? { ...old, salaryRules: rules } : old));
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

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <AppText tone="secondary">Personalize sua experiência no Financeiro.</AppText>
      <AppText variant="heading">Preferências financeiras</AppText>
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
            <AppText tone="secondary">
              {currentCycle
                ? `Ciclo atual: ${formatDateBR(currentCycle.start)} a ${formatDateBR(currentCycle.endInclusive)}`
                : 'Escolha o dia de início para configurar seu primeiro ciclo.'}
            </AppText>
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
              disabled={busy || !!pendingCycle}
            />
            <AppText variant="caption" tone="secondary">
              Alterações entram em vigor no próximo ciclo. Dias inexistentes são ajustados ao último
              dia do mês.
            </AppText>
            <AppButton title="Salvar ciclo" onPress={saveCycle} disabled={busy || !!pendingCycle} />
            {message?.section === 'cycle' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          <AppCard style={styles.card}>
            <AppText variant="heading">Salário mensal</AppText>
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
            {latestSalary ? (
              <AppText variant="caption" tone="secondary">
                Última configuração: vigência em {formatDateBR(latestSalary.effectiveFrom)}.
              </AppText>
            ) : null}
            <AppText variant="caption" tone="secondary">
              A primeira configuração vale a partir de hoje. Alterações posteriores valem a partir
              de amanhã. Nenhuma entrada é criada nesta etapa.
            </AppText>
            <AppButton title="Salvar salário" onPress={saveSalary} disabled={busy} />
            {message?.section === 'salary' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          <AppCard style={styles.card}>
            <AppText variant="heading">Automações</AppText>
            <Toggle
              label="Pagamento automático de faturas"
              value={automations.autoPayInvoices}
              onChange={(v) => setAutomations((old) => ({ ...old, autoPayInvoices: v }))}
              disabled={busy}
            />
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
            <AppText variant="caption" tone="secondary">
              Preferências serão usadas pelos módulos de automação. Não movimentam dinheiro no
              banco.
            </AppText>
            <AppButton
              title="Salvar automações"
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
            {message?.section === 'automations' ? (
              <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
                {message.text}
              </AppText>
            ) : null}
          </AppCard>
          {busy ? (
            <ActivityIndicator color={colors.accent} accessibilityLabel="Salvando configurações" />
          ) : null}
        </>
      )}
      <AppCard style={styles.card}>
        <AppText variant="heading">Categorias</AppText>
        <AppText tone="secondary">Organize as categorias dos seus gastos.</AppText>
        <AppButton title="Gerenciar categorias" onPress={() => router.push('/categorias')} />
      </AppCard>
      <AppCard style={styles.card}>
        <AppText variant="heading">Privacidade</AppText>
        <AppText tone="secondary">
          O Financeiro armazena suas configurações localmente, sem integração bancária.
        </AppText>
      </AppCard>
      <AppCard style={styles.about}>
        <AppText variant="heading">Sobre o aplicativo</AppText>
        <BrandLogo size={80} />
        <AppText variant="title">{APP_INFO.name}</AppText>
        <AppText tone="secondary">Versão {APP_INFO.version}</AppText>
        <AppText tone="secondary" style={styles.centered}>
          {APP_INFO.description}
        </AppText>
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
  card: { gap: spacing.md },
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
  centered: { textAlign: 'center' },
  footer: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl },
});
