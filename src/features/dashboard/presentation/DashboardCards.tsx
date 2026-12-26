import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDateBR } from '../../../core/dates/dates';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cycleSpending } from '../../../core/money/financial-movements';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, spacing } from '../../../theme';
import type { DashboardSnapshot } from '../../financial-summary/infrastructure/financial-summary-repository';

export function displayMoney(value: number | null) {
  return value === null ? 'Não informado' : formatBRL(value);
}

function MoneyRow({
  label,
  amount,
  icon,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  amount: number | null;
}) {
  return (
    <View accessible accessibilityLabel={label + ', ' + displayMoney(amount)} style={styles.line}>
      {icon ? <Ionicons name={icon} size={18} color={colors.accent} /> : null}
      <AppText variant="caption" tone="secondary" style={styles.grow}>
        {label}
      </AppText>
      <AppText variant="label" tone={amount !== null && amount < 0 ? 'error' : 'primary'}>
        {displayMoney(amount)}
      </AppText>
    </View>
  );
}

type Props = {
  data: DashboardSnapshot;
  busy: boolean;
  onIncome: () => void;
  onFixed: () => void;
  onCredit: () => void;
  onInvestments: () => void;
  onInvoice: (id: string) => void;
};

export function PositionCard({ data, busy, onIncome }: Pick<Props, 'data' | 'busy' | 'onIncome'>) {
  const { current, carryover } = data;
  const amount = current ? current.budget.availableCashCents : carryover.closingCashCents;
  return (
    <AppCard variant="highlight" style={styles.group}>
      <AppText variant="label" tone="secondary">
        {current ? 'Disponível em dinheiro' : 'Caixa no fechamento'}
      </AppText>
      <AppText
        variant="display"
        adjustsFontSizeToFit
        numberOfLines={1}
        minimumFontScale={0.55}
        tone={amount !== null && amount < 0 ? 'error' : 'primary'}
      >
        {displayMoney(amount)}
      </AppText>
      {amount === null ? (
        <>
          <AppText variant="caption" tone="secondary">
            Sem saldo inicial efetivo neste período.
          </AppText>
          <CompactAction
            title="Consultar saldo inicial"
            accent
            disabled={busy}
            onPress={onIncome}
          />
        </>
      ) : null}
      <View style={styles.divider} />
      <MoneyRow icon="wallet-outline" label="Salário" amount={data.flows.salaryCents} />
      {current ? (
        <MoneyRow
          icon="calendar-outline"
          label="Gastos fixos"
          amount={current.fixed.plannedCents}
        />
      ) : null}
      <MoneyRow
        icon="arrow-up-circle-outline"
        label="Total gasto"
        amount={cycleSpending(data.flows)}
      />
      <MoneyRow
        icon="trending-up-outline"
        label="Total investido"
        amount={data.flows.contributionCents}
      />
      {current ? (
        <MoneyRow
          icon="card-outline"
          label="Crédito livre"
          amount={current.credit.availableCents}
        />
      ) : null}
      {carryover.previousBalanceCents !== null ? (
        <MoneyRow label="Saldo do ciclo anterior" amount={carryover.startingCashCents} />
      ) : null}
      {carryover.previousBalanceCents !== null && carryover.previousBalanceCents > 0 ? (
        <MoneyRow label="Saldo anterior consumido" amount={carryover.priorSurplusUsedCents} />
      ) : null}
      {carryover.previousBalanceCents !== null && carryover.previousBalanceCents < 0 ? (
        <MoneyRow label="Déficit anterior compensado" amount={carryover.priorDeficitCoveredCents} />
      ) : null}
    </AppCard>
  );
}

export function CategoriesCard({ data }: Pick<Props, 'data'>) {
  const [expanded, setExpanded] = useState(false);
  const { categories } = data;
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Consumo por categoria</AppText>
      {categories.length === 0 ? (
        <AppText tone="secondary">Nenhum consumo neste ciclo.</AppText>
      ) : null}
      {(expanded ? categories : categories.slice(0, 3)).map((item) => (
        <MoneyRow key={item.id} label={item.name} amount={item.amountCents} />
      ))}
      {categories.length > 3 ? (
        <CompactAction
          title={expanded ? 'Mostrar menos' : 'Ver todas as categorias'}
          onPress={() => setExpanded((value) => !value)}
        />
      ) : null}
    </AppCard>
  );
}

export function CurrentCards({
  data,
  busy,
  onFixed,
  onCredit,
  onInvestments,
  onInvoice,
}: Omit<Props, 'onIncome'>) {
  const current = data.current;
  if (!current) return null;
  const nextInvoice = data.invoices?.pending[0];
  return (
    <>
      <AppCard style={styles.group}>
        <View style={styles.line}>
          <AppText variant="heading" style={styles.grow}>
            Gastos fixos
          </AppText>
          <CompactAction title="Ver fixos" disabled={busy} onPress={onFixed} />
        </View>
        <MoneyRow label="Previsto no ciclo" amount={current.fixed.plannedCents} />
        <MoneyRow label="Pago" amount={current.fixed.paidCents} />
        <MoneyRow label="Pendente" amount={current.fixed.pendingCents} />
        {current.fixed.overdueCents > 0 ? (
          <MoneyRow label="Em atraso" amount={current.fixed.overdueCents} />
        ) : null}
      </AppCard>
      <AppCard style={styles.group}>
        <View style={styles.line}>
          <AppText variant="heading" style={styles.grow}>
            Crédito
          </AppText>
          <CompactAction title="Ver crédito" disabled={busy} onPress={onCredit} />
        </View>
        <MoneyRow label="Limite dos cartões ativos" amount={current.credit.limitCents} />
        <MoneyRow label="Dívida em cartões" amount={current.credit.debtCents} />
        {current.credit.archivedDebtCents > 0 ? (
          <MoneyRow
            label="Dívida em cartões arquivados"
            amount={current.credit.archivedDebtCents}
          />
        ) : null}
        {current.credit.excessCents > 0 ? (
          <MoneyRow label="Limite excedido" amount={current.credit.excessCents} />
        ) : null}
        <MoneyRow
          label="Faturas pendentes com vencimento no ciclo"
          amount={data.invoices?.currentCents ?? 0}
        />
        {data.invoices && data.invoices.overdueCents > 0 ? (
          <MoneyRow
            label="Faturas vencidas (todos os ciclos)"
            amount={data.invoices.overdueCents}
          />
        ) : null}
        {nextInvoice ? (
          <>
            <View style={styles.divider} />
            <AppText variant="caption" tone="secondary">
              Primeiro vencimento pendente · {formatDateBR(nextInvoice.dueDate)}
            </AppText>
            <MoneyRow label={nextInvoice.card.name} amount={nextInvoice.totalCents} />
            <CompactAction
              title="Ver fatura"
              disabled={busy}
              onPress={() => onInvoice(nextInvoice.id)}
            />
          </>
        ) : (
          <AppText variant="caption" tone="secondary">
            Nenhuma fatura pendente.
          </AppText>
        )}
      </AppCard>
      <AppCard style={styles.group}>
        <View style={styles.line}>
          <AppText variant="heading" style={styles.grow}>
            Investimentos
          </AppText>
          <CompactAction title="Ver investimentos" disabled={busy} onPress={onInvestments} />
        </View>
        <MoneyRow label="Capital líquido investido" amount={current.investments.netCapitalCents} />
      </AppCard>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  grow: { flexGrow: 1, flexShrink: 1 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
});
