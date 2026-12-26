import { cycleNeighbors } from '../../financial-cycles/infrastructure/cycle-navigation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import {
  automationFailure,
  getAutomationService,
} from '../../automations/infrastructure/financial-automation-service';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { InvoicePaymentRepository } from '../../credit-invoices/infrastructure/invoice-payment-repository';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { FinancialSettingsRepository } from '../../settings/infrastructure/financial-settings-repository';
import { salaryRuleOn } from '../../settings/domain/financial-settings';
import { PAYMENT_LABELS } from '../../expenses/domain/expense';
import { summarizeRecurring } from '../domain/fixed-expense-form';
import { occurrenceStatus } from '../domain/fixed-occurrence';
import { FixedExpenseRepository } from '../infrastructure/fixed-expense-repository';
import { FixedOccurrenceRepository } from '../infrastructure/fixed-occurrence-repository';
import { fixedStyles as styles } from './FixedFields';

const stateLabels = {
  pending: 'Pendente',
  overdue: 'Em atraso',
  paid: 'Registrada',
  cancelled: 'Cancelada',
  withdrawn: 'Retirada',
};
type Filter = 'all' | 'pending' | 'paid' | 'cancelled';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'pending', label: 'Pendentes' },
  { id: 'paid', label: 'Registradas' },
  { id: 'cancelled', label: 'Canceladas' },
];
function sources(session: ReturnType<typeof useDatabase>) {
  return {
    fixed: new FixedExpenseRepository(session),
    occurrences: new FixedOccurrenceRepository(session),
    settings: new FinancialSettingsRepository(session),
    payments: new InvoicePaymentRepository(session),
  };
}
async function read(
  session: ReturnType<typeof useDatabase>,
  data: ReturnType<typeof sources>,
  anchor: string | null,
) {
  const today = todayLocal();
  const settings = await data.settings.load();
  if (!settings.cycleRules.length) return null;
  const target = anchor ?? today;
  const cycle = resolveFinancialCycle(target, settings.cycleRules);
  const future = cycle.start > today;
  const recurring = await data.fixed.list(true);
  const neighbors = await cycleNeighbors(session, 'fixed', cycle, today, recurring);
  const monthly = summarizeRecurring(
    recurring,
    today,
    salaryRuleOn(settings.salaryRules, today)?.amountCents ?? null,
  );
  if (future) {
    const preview = await data.occurrences.previewForCycle(target, today);
    return { neighbors, today, recurring, monthly, cycle, future: true as const, preview };
  }
  const actual = await data.occurrences.listForCycle(target, today, false);
  return { neighbors, today, recurring, monthly, cycle, future: false as const, actual };
}

export default function FixedExpensesScreen() {
  const router = useRouter();
  const session = useDatabase();
  const automation = useMemo(() => getAutomationService(session), [session]);
  const repos = useMemo(() => sources(session), [session]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof read>>>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const paying = useRef(false);
  const [posting, setPosting] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  async function pay(item: { id: number; version: number }) {
    if (paying.current) return;
    paying.current = true;
    setPosting(true);
    setPaymentError('');
    try {
      const today = todayLocal();
      await repos.occurrences.pay({ id: item.id, version: item.version }, today, today);
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : 'Não foi possível pagar. Atualize e tente novamente.',
      );
    } finally {
      refresh.current?.();
      paying.current = false;
      setPosting(false);
    }
  }
  const refresh = useRef<(() => void) | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      let day = todayLocal();
      async function load(reconcile: boolean) {
        const request = ++sequence;
        day = todayLocal();
        if (reconcile) setLoading(true);
        setError('');
        try {
          // Browsing future cycles never reconciles or materializes their predictions.
          const report =
            reconcile && (!anchor || anchor <= day)
              ? await automation.reconcile(day)
              : automation.latest;
          const message = automationFailure(report);
          if (!active || request !== sequence) return;
          const result = await read(session, repos, anchor);
          if (active && request === sequence) {
            if (
              result &&
              !result.future &&
              !result.neighbors.present &&
              result.neighbors.previous
            ) {
              setAnchor(result.neighbors.previous);
              return;
            }
            setSnapshot(result);
            setWarning(message);
          }
        } catch (err) {
          if (active && request === sequence)
            setError(
              err instanceof Error ? err.message : 'Não foi possível carregar os gastos fixos.',
            );
        } finally {
          if (active && request === sequence) setLoading(false);
        }
      }
      refresh.current = () => {
        void load(true);
      };
      const unsubscribe = repos.payments.subscribe(() => {
        void load(false);
      });
      const unsubscribeAutomation = automation.subscribe(() => {
        void load(false);
      });
      void load(true);
      return () => {
        active = false;
        refresh.current = null;
        unsubscribe();
        unsubscribeAutomation();
      };
    }, [repos, anchor, automation, session]),
  );
  function move(target: string | null) {
    setLoading(true);
    setAnchor(target);
  }
  const actual = snapshot && !snapshot.future ? snapshot.actual : null;
  const nextDue = actual?.items.find(
    (item) => item.state === 'pending' && snapshot && item.dueDate >= snapshot.today,
  );
  const visible =
    actual?.items
      .filter((item) => filter === 'all' || item.state === filter)
      .sort(
        (a, b) =>
          Number(a.state !== 'pending') - Number(b.state !== 'pending') ||
          a.dueDate.localeCompare(b.dueDate),
      ) ?? [];
  return (
    <ScreenContainer>
      <View style={styles.split}>
        <AppText variant="title" style={styles.grow}>
          Gastos Fixos
        </AppText>
        {!loading && !error && snapshot ? (
          <CompactAction
            title="+ Novo fixo"
            filled
            accent
            onPress={() => router.push('/fixo-formulario')}
          />
        ) : null}
      </View>
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando gastos fixos" color={colors.accent} />
      ) : null}
      {error || warning ? (
        <AppCard style={styles.group}>
          <AppText tone={error ? 'error' : 'warning'}>{error || warning}</AppText>
          <CompactAction title="Tentar novamente" onPress={() => refresh.current?.()} />
        </AppCard>
      ) : null}
      {!loading && !error && !snapshot ? (
        <AppCard style={styles.group}>
          <AppText>Configure o ciclo financeiro para gerenciar gastos fixos.</AppText>
          <CompactAction
            title="Configurar ciclo"
            accent
            onPress={() => router.push('/configuracoes')}
          />
        </AppCard>
      ) : null}
      {!loading && !error && snapshot ? (
        <>
          <AppCard style={styles.group}>
            <View style={styles.split}>
              <CompactAction
                title="‹"
                accessibilityLabel="Ciclo anterior"
                disabled={!snapshot.neighbors.previous}
                onPress={() => move(snapshot.neighbors.previous)}
              />
              <View style={styles.grow}>
                <AppText variant="label" style={styles.center}>
                  {String(snapshot.cycle.referenceMonth.month).padStart(2, '0')}/
                  {snapshot.cycle.referenceMonth.year}
                </AppText>
                <AppText variant="caption" tone="secondary" style={styles.center}>
                  {formatDateBR(snapshot.cycle.start)} – {formatDateBR(snapshot.cycle.endInclusive)}
                </AppText>
              </View>
              <CompactAction
                title="›"
                accessibilityLabel="Próximo ciclo"
                disabled={!snapshot.neighbors.next}
                onPress={() => move(snapshot.neighbors.next)}
              />
            </View>
            {snapshot.today < snapshot.cycle.start ||
            snapshot.today >= snapshot.cycle.endExclusive ? (
              <CompactAction title="Voltar ao ciclo atual" onPress={() => move(null)} />
            ) : null}
            <AppText variant="caption" tone="secondary">
              {snapshot.future ? 'Previsão do ciclo (sem reservas)' : 'Previsto no ciclo'}
            </AppText>
            <AppText variant="title">
              {formatBRL(
                snapshot.future ? snapshot.preview.plannedCents : snapshot.actual.plannedCents,
              )}
            </AppText>
            {actual ? (
              <>
                <Metric label="Pago / registrado" amount={actual.paidCents} />
                <Metric label="Pendente" amount={actual.pendingCents} />
                <Metric label="Reservado em dinheiro" amount={actual.reservedCents} />
                <Metric label="Em atraso" amount={actual.overdueCents} />
                {nextDue ? (
                  <AppText variant="caption" tone="secondary">
                    Próximo vencimento: {formatDateBR(nextDue.dueDate)} · {nextDue.name}
                  </AppText>
                ) : null}
                {actual.pendingCreditCents > 0 ? (
                  <Metric label="Pendente no crédito" amount={actual.pendingCreditCents} />
                ) : null}
              </>
            ) : null}
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="caption" tone="secondary">
              Total vigente · {snapshot.monthly.count} ativas
            </AppText>
            <AppText variant="title">{formatBRL(snapshot.monthly.monthlyCents)}</AppText>
            <AppText variant="caption" tone="secondary">
              {snapshot.monthly.salaryPercent === null
                ? 'Salário não configurado'
                : snapshot.monthly.salaryPercent.toFixed(1).replace('.', ',') +
                  '% do salário previsto'}
            </AppText>
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="heading">Cobranças do ciclo</AppText>
            {snapshot.future ? (
              <>
                {snapshot.preview.charges.length === 0 ? (
                  <AppText tone="secondary">Nenhuma cobrança prevista.</AppText>
                ) : null}
                {snapshot.preview.charges.map((item) => (
                  <View key={item.fixedExpenseId + item.month} style={styles.group}>
                    <View style={styles.split}>
                      <AppText style={styles.grow}>{item.input.name}</AppText>
                      <AppText variant="label">{formatBRL(item.input.amountCents)}</AppText>
                    </View>
                    <AppText variant="caption" tone="secondary">
                      {formatDateBR(item.dueDate)} · {PAYMENT_LABELS[item.input.paymentMethod]}
                    </AppText>
                  </View>
                ))}
              </>
            ) : (
              <>
                <View style={styles.row}>
                  {filters.map((item) => (
                    <CompactAction
                      key={item.id}
                      title={item.label}
                      filled={filter === item.id}
                      accent={filter === item.id}
                      onPress={() => setFilter(item.id)}
                    />
                  ))}
                </View>
                {visible.length === 0 ? (
                  <AppText tone="secondary">Nenhuma cobrança neste filtro.</AppText>
                ) : null}
                {paymentError ? (
                  <AppText tone="error" accessibilityLiveRegion="polite">
                    {paymentError}
                  </AppText>
                ) : null}
                {visible.map((item) => {
                  const status = occurrenceStatus(item, snapshot.today);
                  return (
                    <View key={item.id}>
                      <FixedRow
                        name={item.name}
                        amount={item.amountCents}
                        label={'Cobrança de ' + item.name}
                        detail={
                          formatDateBR(item.dueDate) +
                          ' · ' +
                          stateLabels[status] +
                          ' · ' +
                          PAYMENT_LABELS[item.paymentMethod]
                        }
                        warning={item.warning}
                        overdue={status === 'overdue'}
                        onPress={() =>
                          router.push({
                            pathname: '/fixo-cobranca',
                            params: { id: String(item.id) },
                          })
                        }
                      />
                      {item.state === 'pending' ? (
                        <CompactAction
                          title="Pagar"
                          accessibilityLabel={'Pagar ' + item.name}
                          disabled={posting}
                          accent
                          filled
                          onPress={() => void pay(item)}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </>
            )}
          </AppCard>
          <AppCard style={styles.group}>
            <AppText variant="heading">Recorrências</AppText>
            {snapshot.recurring
              .filter((item) => showArchived || item.state !== 'archived')
              .map((item) => (
                <FixedRow
                  key={item.id}
                  name={item.name}
                  amount={item.amountCents}
                  label={'Recorrência de ' + item.name}
                  detail={
                    'Dia ' +
                    item.billingDay +
                    ' · ' +
                    (item.state === 'archived'
                      ? 'Arquivada'
                      : item.state === 'inactive'
                        ? 'Inativa'
                        : item.startDate > snapshot.today
                          ? 'Início futuro'
                          : item.endDate && item.endDate < snapshot.today
                            ? 'Encerrada'
                            : 'Ativa')
                  }
                  archived={item.state === 'archived'}
                  onPress={() =>
                    router.push({ pathname: '/fixo-formulario', params: { id: item.id } })
                  }
                />
              ))}
            {!snapshot.recurring.some((item) => item.state !== 'archived') ? (
              <AppText tone="secondary">Nenhuma recorrência ativa ou inativa.</AppText>
            ) : null}
            {snapshot.recurring.some((item) => item.state === 'archived') ? (
              <CompactAction
                title={showArchived ? 'Ocultar arquivadas' : 'Ver arquivadas'}
                onPress={() => setShowArchived((v) => !v)}
              />
            ) : null}
          </AppCard>
        </>
      ) : null}
    </ScreenContainer>
  );
}
function Metric({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.split}>
      <AppText variant="label" tone="secondary" style={styles.grow}>
        {label}
      </AppText>
      <AppText variant="label">{formatBRL(amount)}</AppText>
    </View>
  );
}

function FixedRow({
  name,
  amount,
  label,
  detail,
  warning,
  overdue,
  archived,
  onPress,
}: {
  name: string;
  amount: number;
  label: string;
  detail: string;
  warning?: string | null;
  overdue?: boolean;
  archived?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail + ' · ' + formatBRL(amount) + (warning ? ' · ' + warning : '')}
      style={({ pressed }) => [
        rowStyles.item,
        archived && rowStyles.archived,
        pressed && rowStyles.pressed,
      ]}
      onPress={onPress}
    >
      <View style={styles.split}>
        <AppText variant="label" tone={archived ? 'secondary' : 'primary'} style={styles.grow}>
          {name}
        </AppText>
        <AppText variant="label" tone={archived ? 'secondary' : 'primary'}>
          {formatBRL(amount)}
        </AppText>
        <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textSecondary} />
      </View>
      <AppText variant="caption" tone={overdue ? 'error' : 'secondary'}>
        {detail}
      </AppText>
      {warning ? (
        <AppText tone="warning" variant="caption">
          {warning}
        </AppText>
      ) : null}
    </Pressable>
  );
}
const rowStyles = StyleSheet.create({
  item: {
    minHeight: dimensions.minimumTouchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  archived: { backgroundColor: colors.background, paddingVertical: spacing.xs },
  pressed: { backgroundColor: colors.secondary },
});
