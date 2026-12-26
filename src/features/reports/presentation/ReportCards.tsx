import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, radius, spacing } from '../../../theme';
import { PAYMENT_LABELS } from '../../expenses/domain/expense';
import type { FinancialReport } from '../infrastructure/financial-report-repository';
import { barPercent, chartScale, consumptionShare, seriesPage } from './report-chart';

const chartColors = {
  income: colors.accent,
  consumption: '#996037',
  contribution: '#56748B',
  negative: colors.error,
};

function money(value: number | null) {
  return value === null ? 'Não informado' : formatBRL(value);
}

function MoneyRow({ label, value }: { label: string; value: number | null }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" tone="secondary" style={styles.grow}>
        {label}
      </AppText>
      <AppText
        variant="label"
        tone={value !== null && value < 0 ? 'error' : 'primary'}
        style={styles.value}
      >
        {money(value)}
      </AppText>
    </View>
  );
}

function Bar({ value, scale, color }: { value: number; scale: number; color: string }) {
  return (
    <View style={styles.track} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: barPercent(value, scale), backgroundColor: color }]} />
    </View>
  );
}

function LabeledBar({
  label,
  value,
  scale,
  color,
}: {
  label: string;
  value: number;
  scale: number;
  color: string;
}) {
  return (
    <View style={styles.barGroup}>
      <MoneyRow label={label} value={value} />
      <Bar value={value} scale={scale} color={color} />
    </View>
  );
}

function BalanceBar({ value, scale }: { value: number | null; scale: number }) {
  if (value === null) return null;
  return (
    <View
      style={styles.balanceTrack}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.half, styles.leftHalf]}>
        {value < 0 ? (
          <View
            style={[
              styles.fill,
              { width: barPercent(value, scale), backgroundColor: chartColors.negative },
            ]}
          />
        ) : null}
      </View>
      <View style={styles.axis} />
      <View style={styles.half}>
        {value > 0 ? (
          <View
            style={[
              styles.fill,
              { width: barPercent(value, scale), backgroundColor: chartColors.income },
            ]}
          />
        ) : null}
      </View>
    </View>
  );
}

export function ReportTotals({ report }: { report: FinancialReport }) {
  const { flows, cash, period } = report;
  const [details, setDetails] = useState(false);
  return (
    <>
      <AppCard style={styles.group} variant="highlight">
        <AppText variant="heading">Caixa no fim do período</AppText>
        <AppText
          variant="title"
          tone={cash.closingCents !== null && cash.closingCents < 0 ? 'error' : 'primary'}
        >
          {money(cash.closingCents)}
        </AppText>
        <MoneyRow label="Caixa na abertura" value={cash.openingCents} />
        {cash.trackedFrom ? (
          <>
            {cash.trackedFrom !== period.from ? (
              <AppText variant="caption" tone="secondary">
                Controle de caixa iniciado em {formatDateBR(cash.trackedFrom)}.
              </AppText>
            ) : null}
            <MoneyRow label="Base do trecho acompanhado" value={cash.trackedOpeningCents} />
            <MoneyRow label="Entradas efetivas no trecho" value={cash.trackedInflowsCents} />
            <MoneyRow label="Saídas efetivas no trecho" value={cash.trackedOutflowsCents} />
            <MoneyRow label="Variação de caixa no trecho" value={cash.trackedChangeCents} />
          </>
        ) : (
          <AppText variant="caption" tone="secondary">
            Sem saldo inicial efetivo neste período. Os movimentos registrados continuam disponíveis
            abaixo.
          </AppText>
        )}
      </AppCard>
      <AppCard style={styles.group}>
        <AppText variant="heading">Movimentos realizados</AppText>
        <MoneyRow label="Receitas recebidas" value={flows.incomeCents} />
        <MoneyRow label="Consumo total" value={flows.consumptionCents} />
        <MoneyRow label="Aportes" value={flows.contributionCents} />
        <MoneyRow label="Resgates" value={flows.redemptionCents} />
        <MoneyRow label="Saídas efetivas de caixa" value={flows.outflowsCents} />
        <AppText variant="caption" tone="secondary">
          Consumo usa a data da compra, inclusive no crédito. Quitações entram nas saídas de caixa,
          não no consumo novamente.
        </AppText>
        <CompactAction
          title={details ? 'Ocultar composição' : 'Ver composição dos movimentos'}
          onPress={() => setDetails((value) => !value)}
        />
        {details ? (
          <>
            <MoneyRow label="Salário recebido" value={flows.salaryCents} />
            <MoneyRow label="Outras receitas" value={flows.otherIncomeCents} />
            <MoneyRow label="Consumo fora do crédito" value={flows.cashConsumptionCents} />
            <MoneyRow label="Consumo no crédito" value={flows.creditConsumptionCents} />
            <MoneyRow label="Aportes fora do crédito" value={flows.cashContributionCents} />
            <MoneyRow label="Aportes no crédito" value={flows.creditContributionCents} />
            <MoneyRow label="Faturas quitadas" value={flows.invoicePaymentCents} />
          </>
        ) : null}
      </AppCard>
    </>
  );
}

export function CategoryChart({ report }: { report: FinancialReport }) {
  const [expanded, setExpanded] = useState(false);
  const { categories, flows } = report;
  const visible = expanded ? categories : categories.slice(0, 5);
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Consumo por categoria</AppText>
      {!categories.length ? (
        <AppText tone="secondary">Nenhum consumo registrado no período.</AppText>
      ) : null}
      {visible.map((category) => (
        <View key={category.id} style={styles.barGroup}>
          <MoneyRow label={category.name} value={category.amountCents} />
          <Bar
            value={category.amountCents}
            scale={flows.consumptionCents}
            color={chartColors.consumption}
          />
          <AppText variant="caption" tone="secondary">
            {consumptionShare(category.amountCents, flows.consumptionCents)} do consumo
          </AppText>
        </View>
      ))}
      {categories.length > 5 ? (
        <CompactAction
          title={expanded ? 'Mostrar menos categorias' : 'Ver todas as categorias'}
          onPress={() => setExpanded((value) => !value)}
        />
      ) : null}
    </AppCard>
  );
}

export function PaymentChart({ report }: { report: FinancialReport }) {
  const scale = chartScale(
    report.paymentMethods.flatMap((item) => [item.consumptionCents, item.contributionCents]),
  );
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Compras por forma de pagamento</AppText>
      {scale === 0 ? (
        <AppText tone="secondary">Nenhuma compra registrada no período.</AppText>
      ) : null}
      {report.paymentMethods.map((item) => (
        <View key={item.method} style={styles.point}>
          <AppText variant="label">{PAYMENT_LABELS[item.method]}</AppText>
          <LabeledBar
            label="Consumo"
            value={item.consumptionCents}
            color={chartColors.consumption}
            scale={scale}
          />
          <LabeledBar
            label="Aportes"
            value={item.contributionCents}
            color={chartColors.contribution}
            scale={scale}
          />
        </View>
      ))}
      <AppText variant="caption" tone="secondary">
        Compras e aportes por data de registro, sem quitações, receitas ou resgates.
      </AppText>
    </AppCard>
  );
}

function intervalLabel(point: FinancialReport['series'][number]) {
  return point.from === point.through
    ? formatDateBR(point.from)
    : `${formatDateBR(point.from)} – ${formatDateBR(point.through)}`;
}

export function SeriesChart({ report }: { report: FinancialReport }) {
  const [page, setPage] = useState(0);
  const { series } = report;
  const { index, pageCount, start, points } = seriesPage(series, page);
  const flowScale = chartScale(
    series.flatMap((item) => [item.flows.incomeCents, item.flows.consumptionCents]),
  );
  const balanceScale = chartScale(series.map((item) => item.cash.closingCents));
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Evolução no período</AppText>
      {!series.length ? (
        <AppText tone="secondary">Nenhum ciclo com movimentação no período.</AppText>
      ) : null}
      <AppText variant="caption" tone="secondary">
        Receitas e consumo na mesma escala; saldo de fechamento com zero no centro. O consumo não
        representa diretamente as saídas de caixa.
      </AppText>
      {points.map((point) => (
        <View key={point.from} style={styles.point}>
          <AppText variant="label">{intervalLabel(point)}</AppText>
          <LabeledBar
            label="Receitas"
            value={point.flows.incomeCents}
            scale={flowScale}
            color={chartColors.income}
          />
          <LabeledBar
            label="Consumo"
            value={point.flows.consumptionCents}
            scale={flowScale}
            color={chartColors.consumption}
          />
          <MoneyRow label="Saldo de fechamento" value={point.cash.closingCents} />
          <BalanceBar value={point.cash.closingCents} scale={balanceScale} />
        </View>
      ))}
      {pageCount > 1 ? (
        <View style={styles.navigation}>
          <CompactAction
            title="‹"
            accessibilityLabel="Pontos anteriores"
            disabled={index === 0}
            onPress={() => setPage(index - 1)}
          />
          <AppText variant="caption" tone="secondary" style={styles.center}>
            {start + 1}–{start + points.length} de {series.length}
          </AppText>
          <CompactAction
            title="›"
            accessibilityLabel="Próximos pontos"
            disabled={index + 1 >= pageCount}
            onPress={() => setPage(index + 1)}
          />
        </View>
      ) : null}
    </AppCard>
  );
}

export function ForecastCard({ forecast }: { forecast: NonNullable<FinancialReport['forecast']> }) {
  const { salary, fixed } = forecast;
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Previsões do ciclo atual</AppText>
      <AppText variant="caption" tone="secondary">
        Posição em {formatDateBR(forecast.asOf)}. Valores previstos não são receitas ou despesas
        realizadas.
      </AppText>
      <MoneyRow label="Salário previsto" value={salary.plannedCents} />
      <MoneyRow label="Salário pendente" value={salary.pendingCents} />
      <MoneyRow label="Fixos previstos" value={fixed.plannedCents} />
      <MoneyRow label="Fixos pendentes" value={fixed.pendingCents} />
      <MoneyRow label="Fixos em atraso" value={fixed.overdueCents} />
      <MoneyRow label="Reservado para fixos" value={fixed.reservedCents} />
      <MoneyRow label="Fixos pendentes no crédito" value={fixed.pendingCreditCents} />
    </AppCard>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  value: { maxWidth: '62%', textAlign: 'right' },
  barGroup: { gap: spacing.xs },
  track: { backgroundColor: colors.border, height: 9, borderRadius: radius.sm, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.sm },
  balanceTrack: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: 10,
    backgroundColor: colors.border,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  half: { flex: 1 },
  leftHalf: { alignItems: 'flex-end' },
  axis: { width: 2, backgroundColor: colors.textSecondary },
  point: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  navigation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  center: { flex: 1, textAlign: 'center' },
});
