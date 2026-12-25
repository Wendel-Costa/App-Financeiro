import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, spacing } from '../../../theme';
import type { DashboardSnapshot } from '../../financial-summary/infrastructure/financial-summary-repository';

export function displayMoney(value: number | null) {
  return value === null ? 'Não informado' : formatBRL(value);
}

function MoneyRow({ label, amount }: { label: string; amount: number | null }) {
  return (
    <View style={styles.line}>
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
      <AppText variant="display" tone={amount !== null && amount < 0 ? 'error' : 'primary'}>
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
      {current ? (
        <>
          <MoneyRow label="Caixa antes das reservas" amount={current.budget.cashCents} />
          <MoneyRow label="Reservado para fixos" amount={current.budget.reservedCents} />
          <MoneyRow label="Crédito livre" amount={current.credit.availableCents} />
          <MoneyRow
            label="Capacidade de compra (dinheiro + crédito)"
            amount={current.budget.purchasingCapacityCents}
          />
          <AppText variant="caption" tone="secondary">
            Crédito é limite, não renda nem dinheiro em conta.
          </AppText>
        </>
      ) : null}
      <View style={styles.divider} />
      <MoneyRow
        label={
          carryover.source === 'opening' ? 'Saldo inicial informado' : 'Saldo do ciclo anterior'
        }
        amount={carryover.startingCashCents}
      />
      {carryover.previousBalanceCents !== null && carryover.previousBalanceCents > 0 ? (
        <MoneyRow label="Saldo anterior consumido" amount={carryover.priorSurplusUsedCents} />
      ) : null}
      {carryover.previousBalanceCents !== null && carryover.previousBalanceCents < 0 ? (
        <MoneyRow label="Déficit anterior compensado" amount={carryover.priorDeficitCoveredCents} />
      ) : null}
    </AppCard>
  );
}

export function ActivityCard({ data, busy, onIncome }: Pick<Props, 'data' | 'busy' | 'onIncome'>) {
  const { flows, current } = data;
  const [details, setDetails] = useState(false);
  return (
    <AppCard style={styles.group}>
      <View style={styles.line}>
        <AppText variant="heading" style={styles.grow}>
          Movimentos do ciclo
        </AppText>
        <CompactAction
          title="Entradas"
          accessibilityLabel="Ver entradas"
          disabled={busy}
          onPress={onIncome}
        />
      </View>
      <MoneyRow label="Receitas recebidas" amount={flows.incomeCents} />
      {current ? (
        <MoneyRow label="Salário previsto no ciclo" amount={current.salary.plannedCents} />
      ) : null}
      <MoneyRow label="Consumo total" amount={flows.consumptionCents} />
      <MoneyRow label="Aportes do ciclo" amount={flows.contributionCents} />
      <MoneyRow label="Resgates do ciclo" amount={flows.redemptionCents} />
      <MoneyRow label="Saídas efetivas de caixa" amount={flows.outflowsCents} />
      <CompactAction
        title={details ? 'Ocultar composição' : 'Ver composição dos movimentos'}
        onPress={() => setDetails((value) => !value)}
      />
      {details ? (
        <>
          <MoneyRow label="Salário recebido" amount={flows.salaryCents} />
          <MoneyRow label="Outras entradas" amount={flows.otherIncomeCents} />
          <MoneyRow label="Consumo fora do crédito" amount={flows.cashConsumptionCents} />
          <MoneyRow label="Consumo no crédito" amount={flows.creditConsumptionCents} />
          <MoneyRow label="Aportes fora do crédito" amount={flows.cashContributionCents} />
          <MoneyRow label="Aportes no crédito" amount={flows.creditContributionCents} />
          <MoneyRow label="Faturas quitadas no ciclo" amount={flows.invoicePaymentCents} />
        </>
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
      <AppText variant="caption" tone="secondary">
        Compras à vista e no crédito, sem aportes nem quitações.
      </AppText>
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
  const activeGoals = current.investments.goals.filter((item) => item.goal.state === 'active');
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
            Investimentos e metas
          </AppText>
          <CompactAction title="Ver investimentos" disabled={busy} onPress={onInvestments} />
        </View>
        <MoneyRow label="Capital líquido investido" amount={current.investments.netCapitalCents} />
        <MoneyRow label="Vinculado a metas" amount={current.investments.allocatedCents} />
        <MoneyRow label="Sem alocação" amount={current.investments.unallocatedCents} />
        <MoneyRow label="Patrimônio acompanhado" amount={current.netWorthCents} />
        <AppText variant="caption" tone="secondary">
          Sem estimar rentabilidade.
        </AppText>
        <View style={styles.divider} />
        <AppText variant="label">Metas ativas ({activeGoals.length})</AppText>
        {!activeGoals.length ? (
          <AppText variant="caption" tone="secondary">
            Nenhuma meta ativa.
          </AppText>
        ) : null}
        {activeGoals.slice(0, 3).map(({ goal, allocatedCents, percent, status }) => (
          <View key={goal.id} style={styles.goal}>
            <MoneyRow label={goal.name} amount={allocatedCents} />
            <View
              accessible
              accessibilityLabel={`${goal.name}: ${percent}%`}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: percent }}
              style={styles.track}
            >
              <View style={[styles.fill, { width: `${percent}%` }]} />
            </View>
            <AppText variant="caption" tone="secondary">
              {percent}% · {status} · Meta: {formatBRL(goal.targetCents)}
            </AppText>
          </View>
        ))}
        {activeGoals.length > 3 ? (
          <AppText variant="caption" tone="secondary">
            Mais {activeGoals.length - 3} metas em Investimentos.
          </AppText>
        ) : null}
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
  goal: { gap: spacing.xs },
  track: {
    height: spacing.sm,
    backgroundColor: colors.secondary,
    borderRadius: spacing.sm,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: colors.accent },
});
