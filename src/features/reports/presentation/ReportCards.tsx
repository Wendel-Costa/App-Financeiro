import { useState } from 'react';
import { StyleSheet, View, Pressable } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL, sumCents } from '../../../core/money/money';
import { AppCard, AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, radius, spacing } from '../../../theme';
import { PAYMENT_LABELS } from '../../expenses/domain/expense';
import type { FinancialReport } from '../infrastructure/financial-report-repository';
import { barPercent, chartScale, consumptionShare, seriesPage } from './report-chart';

const palette = [
  '#246C49',
  '#BA794B',
  '#4D769B',
  '#8B6598',
  '#A49C42',
  '#448B8B',
  '#BC656B',
  '#64756C',
];
const tint = (i: number) => palette[i % palette.length] ?? colors.accent;
const money = (value: number | null) => (value === null ? 'Não informado' : formatBRL(value));
function MoneyRow({ label, value }: { label: string; value: number | null }) {
  return (
    <View accessible accessibilityLabel={label + ': ' + money(value)} style={styles.row}>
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
export function ReportTotals({ report }: { report: FinancialReport }) {
  const { flows, spending, availableCents, creditFreeCents } = report;
  return (
    <AppCard variant="highlight" style={styles.group}>
      <AppText variant="heading">Dinheiro no fim do período</AppText>
      <AppText
        variant="display"
        adjustsFontSizeToFit
        numberOfLines={1}
        minimumFontScale={0.55}
        tone={availableCents !== null && availableCents < 0 ? 'error' : 'primary'}
      >
        {money(availableCents)}
      </AppText>
      <MoneyRow label="Salário" value={flows.salaryCents} />
      {flows.otherIncomeCents > 0 ? (
        <MoneyRow label="Entradas de dinheiro" value={flows.otherIncomeCents} />
      ) : null}
      <MoneyRow label="Gastos fixos" value={spending.fixedCents} />
      <MoneyRow label="Total gasto" value={spending.totalSpentCents} />
      <MoneyRow label="Total investido" value={flows.contributionCents} />
      {flows.redemptionCents > 0 ? (
        <MoneyRow label="Resgates" value={flows.redemptionCents} />
      ) : null}
      {creditFreeCents !== null ? <MoneyRow label="Crédito livre" value={creditFreeCents} /> : null}
    </AppCard>
  );
}
type ChartMode = 'bars' | 'pie' | 'columns';
type Datum = {
  id: string;
  name: string;
  amount: number;
};
const modes = [
  { id: 'bars', label: 'Barras', icon: 'chart-bar' },
  { id: 'pie', label: 'Pizza', icon: 'chart-pie' },
  { id: 'columns', label: 'Colunas', icon: 'chart-box-outline' },
] as const;
function ChartOptions({
  mode,
  onChange,
  section,
}: {
  mode: ChartMode;
  onChange: (mode: ChartMode) => void;
  section: string;
}) {
  return (
    <View style={styles.options}>
      {modes.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={item.label + ' de ' + section}
          accessibilityState={{ selected: mode === item.id }}
          onPress={() => onChange(item.id)}
          style={[styles.option, mode === item.id && styles.selected]}
        >
          <MaterialCommunityIcons
            name={item.icon}
            size={19}
            color={mode === item.id ? colors.textOnAccent : colors.accent}
          />
          <AppText variant="caption" tone={mode === item.id ? 'inverse' : 'secondary'}>
            {item.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
function Pie({ data }: { data: readonly Datum[] }) {
  const total = sumCents(data.map((d) => d.amount));
  const shares = data.map((item, i) => {
    const start = sumCents(data.slice(0, i).map((d) => d.amount)) / total;
    const end = start + item.amount / total;
    return { item, start, end };
  });
  const point = (fraction: number) => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return [160 + 90 * Math.cos(angle), 100 + 90 * Math.sin(angle)];
  };
  return (
    <Svg
      width="100%"
      height={200}
      viewBox="0 0 320 200"
      accessible
      accessibilityLabel="Gráfico de pizza"
    >
      {shares.map(({ item, start, end }, i) => {
        if (item.amount === total)
          return <Circle key={item.id} cx={160} cy={100} r={90} fill={tint(i)} />;
        const [x1, y1] = point(start);
        const [x2, y2] = point(end);
        return (
          <Path
            key={item.id}
            d={`M160 100 L${x1} ${y1} A90 90 0 ${end - start > 0.5 ? 1 : 0} 1 ${x2} ${y2} Z`}
            fill={tint(i)}
          />
        );
      })}
    </Svg>
  );
}

const W = 320,
  H = 176,
  LEFT = 52,
  RIGHT = 8,
  TOP = 12,
  BOTTOM = 32;
const innerW = W - LEFT - RIGHT,
  innerH = H - TOP - BOTTOM;
function shortMoney(cents: number) {
  const v = cents / 100;
  return Math.abs(v) >= 1000000
    ? (v / 1000000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi'
    : Math.abs(v) >= 1000
      ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
      : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}
function Plot({
  data,
  kind,
  scale,
  minScale,
  label,
}: {
  data: readonly { id: string; label: string; value: number | null; color?: string }[];
  kind: 'columns' | 'line';
  scale?: number;
  minScale?: number;
  label: string;
}) {
  if (!data.length) return null;
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const max = scale ?? Math.max(0, ...values);
  const min = kind === 'line' ? (minScale ?? Math.min(0, ...values)) : 0;
  const upper = max === min ? min + 100 : max;
  const y = (v: number) => TOP + ((upper - v) / (upper - min)) * innerH;
  const cell = innerW / data.length;
  const x = (i: number) => LEFT + cell * (i + 0.5);
  const bw = Math.max(2, Math.min(28, cell * 0.62));
  const ticks = [upper, upper - (upper - min) / 2, min];
  const segments: string[][] = [];
  let segment: string[] = [];
  for (const [i, d] of data.entries()) {
    if (d.value === null) {
      if (segment.length) segments.push(segment);
      segment = [];
      continue;
    }
    segment.push(x(i) + ',' + y(d.value));
  }
  if (segment.length) segments.push(segment);
  return (
    <Svg width="100%" height={190} viewBox={`0 0 ${W} ${H}`} accessible accessibilityLabel={label}>
      {ticks.map((v, i) => (
        <G key={i}>
          <Line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke={colors.border} />
          <SvgText
            x={LEFT - 5}
            y={y(v) + 3}
            fontSize={9}
            textAnchor="end"
            fill={colors.textSecondary}
          >
            {shortMoney(v)}
          </SvgText>
        </G>
      ))}
      {min < 0 ? (
        <Line
          x1={LEFT}
          x2={W - RIGHT}
          y1={y(0)}
          y2={y(0)}
          stroke={colors.textSecondary}
          strokeDasharray="3 3"
        />
      ) : null}
      {kind === 'columns' ? (
        data.map((d, i) =>
          d.value !== null && d.value > 0 ? (
            <Rect
              key={d.id}
              x={x(i) - bw / 2}
              y={y(d.value)}
              width={bw}
              height={Math.max(1, y(0) - y(d.value))}
              fill={d.color ?? colors.accent}
              rx={3}
            />
          ) : null,
        )
      ) : (
        <>
          {segments
            .filter((seg) => seg.length > 1)
            .map((seg, i) => (
              <Polyline
                key={i}
                testID="saldo-linha"
                points={seg.join(' ')}
                fill="none"
                stroke={colors.accent}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            ))}
          {data.map((d, i) => {
            if (d.value === null) return null;
            // A line needs two consecutive measured values. A singleton
            // (including the last page or a gap) is drawn from the zero axis.
            const isolated = data[i - 1]?.value == null && data[i + 1]?.value == null;
            const fill = d.value < 0 ? colors.error : colors.accent;
            if (isolated) {
              if (d.value === 0)
                return (
                  <Line
                    key={d.id}
                    testID={`saldo-isolado-zero-${d.id}`}
                    x1={x(i) - bw / 2}
                    x2={x(i) + bw / 2}
                    y1={y(0)}
                    y2={y(0)}
                    stroke={fill}
                    strokeWidth={2}
                  />
                );
              return (
                <Rect
                  key={d.id}
                  testID={`saldo-isolado-coluna-${d.id}`}
                  x={x(i) - bw / 2}
                  y={Math.min(y(0), y(d.value))}
                  width={bw}
                  height={Math.abs(y(0) - y(d.value))}
                  fill={fill}
                  rx={3}
                />
              );
            }
            return <Circle key={d.id} cx={x(i)} cy={y(d.value)} r={3} fill={fill} />;
          })}
        </>
      )}
      {data.map((d, i) => (
        <SvgText
          key={d.id}
          x={x(i)}
          y={H - 12}
          textAnchor="middle"
          fill={colors.textSecondary}
          fontSize={9}
        >
          {d.label}
        </SvgText>
      ))}
    </Svg>
  );
}
function Distribution({
  data,
  section,
  title,
  empty,
  expandLabel,
}: {
  data: readonly Datum[];
  section: string;
  title: string;
  empty: string;
  expandLabel?: boolean;
}) {
  const [mode, setMode] = useState<ChartMode>('bars');
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const total = sumCents(data.map((d) => d.amount));
  const pagination = seriesPage(data, page);
  const visible =
    mode === 'columns'
      ? pagination.points
      : mode === 'pie'
        ? data
        : expanded
          ? data
          : data.slice(0, expandLabel ? 5 : data.length);
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">{title}</AppText>
      <ChartOptions mode={mode} onChange={setMode} section={section} />
      {!data.length ? (
        <AppText tone="secondary">{empty}</AppText>
      ) : (
        <>
          {mode === 'pie' ? <Pie data={data} /> : null}
          {mode === 'columns' ? (
            <Plot
              kind="columns"
              scale={chartScale(data.map((d) => d.amount))}
              label={'Gráfico de colunas de ' + section}
              data={visible.map((d, i) => ({
                id: d.id,
                label: String(pagination.start + i + 1),
                value: d.amount,
                color: tint(pagination.start + i),
              }))}
            />
          ) : null}
          {visible.map((item, i) => (
            <View key={item.id} style={styles.legend}>
              <View style={styles.row}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: tint(mode === 'columns' ? pagination.start + i : i) },
                  ]}
                />
                <AppText variant="label" style={styles.grow}>
                  {mode === 'columns' ? String(pagination.start + i + 1) + '. ' : ''}
                  {item.name}
                </AppText>
                <AppText variant="label">{money(item.amount)}</AppText>
              </View>
              {mode === 'bars' ? (
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { backgroundColor: tint(i), width: barPercent(item.amount, total) },
                    ]}
                  />
                </View>
              ) : null}
              <AppText tone="secondary" variant="caption">
                {consumptionShare(item.amount, total)}
              </AppText>
            </View>
          ))}
          {mode === 'bars' && expandLabel && data.length > 5 ? (
            <CompactAction
              title={expanded ? 'Mostrar menos categorias' : 'Ver todas as categorias'}
              onPress={() => setExpanded((v) => !v)}
            />
          ) : null}
          {mode === 'columns' ? (
            <Pager {...pagination} length={data.length} onPage={setPage} section={section} />
          ) : null}
        </>
      )}
    </AppCard>
  );
}
export function CategoryChart({ report }: { report: FinancialReport }) {
  return (
    <Distribution
      title="Consumo por categoria"
      section="categorias"
      data={report.categories
        .filter((c) => c.amountCents > 0)
        .map((c) => ({ id: c.id, name: c.name, amount: c.amountCents }))}
      expandLabel
      empty="Nenhum consumo registrado no período."
    />
  );
}
export function PaymentChart({ report }: { report: FinancialReport }) {
  const data = report.paymentMethods
    .map((p) => ({
      id: p.method,
      name: PAYMENT_LABELS[p.method],
      amount: sumCents([p.consumptionCents, p.contributionCents]),
    }))
    .filter((p) => p.amount > 0);
  return (
    <Distribution
      title="Compras por forma de pagamento"
      section="pagamentos"
      data={data}
      empty="Nenhuma compra registrada no período."
    />
  );
}
function Pager({
  index,
  pageCount,
  start,
  points,
  length,
  onPage,
  section,
}: {
  index: number;
  pageCount: number;
  start: number;
  points: readonly unknown[];
  length: number;
  onPage: (page: number) => void;
  section?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <View style={styles.row}>
      <CompactAction
        title="‹"
        accessibilityLabel={section ? 'Pontos anteriores de ' + section : 'Pontos anteriores'}
        disabled={index === 0}
        onPress={() => onPage(index - 1)}
      />
      <AppText variant="caption" style={styles.center}>
        {start + 1}–{start + points.length} de {length}
      </AppText>
      <CompactAction
        title="›"
        accessibilityLabel={section ? 'Próximos pontos de ' + section : 'Próximos pontos'}
        disabled={index + 1 >= pageCount}
        onPress={() => onPage(index + 1)}
      />
    </View>
  );
}
function intervalLabel(point: FinancialReport['series'][number]) {
  return point.from === point.through
    ? formatDateBR(point.from)
    : formatDateBR(point.from) + ' – ' + formatDateBR(point.through);
}
export function SeriesChart({ report }: { report: FinancialReport }) {
  const [page, setPage] = useState(0);
  const { series } = report;
  const pagination = seriesPage(series, page);
  const { points } = pagination;
  const [selection, setSelection] = useState<string | null>(null);
  const selected = points.find((p) => p.from === selection) ?? points[points.length - 1];
  const data = points.map((p) => ({
    id: p.from,
    label: formatDateBR(p.through).slice(0, 5),
    value: p.totalSpentCents,
  }));
  return (
    <AppCard style={styles.group}>
      <AppText variant="heading">Evolução no período</AppText>
      {!series.length ? (
        <AppText tone="secondary">Nenhum ciclo com movimentação no período.</AppText>
      ) : (
        <>
          <AppText variant="label">Total gasto (R$)</AppText>
          <Plot
            kind="columns"
            data={data}
            scale={chartScale(series.map((p) => p.totalSpentCents))}
            label="Evolução do total gasto em colunas"
          />
          <AppText variant="label">Dinheiro disponível (R$)</AppText>
          <Plot
            kind="line"
            data={data.map((p, i) => ({ ...p, value: points[i]?.availableCents ?? null }))}
            scale={Math.max(0, ...series.map((p) => p.availableCents ?? 0))}
            minScale={Math.min(0, ...series.map((p) => p.availableCents ?? 0))}
            label="Evolução do dinheiro disponível"
          />
          <View style={styles.options}>
            {points.map((p) => (
              <Pressable
                key={p.from}
                accessibilityRole="button"
                accessibilityLabel={'Detalhar ' + intervalLabel(p)}
                accessibilityState={{ selected: selected?.from === p.from }}
                onPress={() => setSelection(p.from)}
                style={[styles.day, selected?.from === p.from && styles.selected]}
              >
                <AppText
                  variant="caption"
                  tone={selected?.from === p.from ? 'inverse' : 'secondary'}
                >
                  {formatDateBR(p.through).slice(0, 5)}
                </AppText>
              </Pressable>
            ))}
          </View>
          {selected ? (
            <>
              <AppText variant="caption" tone="secondary">
                {intervalLabel(selected)}
              </AppText>
              <MoneyRow label="Total gasto" value={selected.totalSpentCents} />
              <MoneyRow label="Dinheiro disponível" value={selected.availableCents} />
            </>
          ) : null}
          <Pager {...pagination} length={series.length} onPage={setPage} />
        </>
      )}
      {report.upcomingFixedCents > 0 ? (
        <MoneyRow label="Fixos a vencer no período" value={report.upcomingFixedCents} />
      ) : null}
    </AppCard>
  );
}
const styles = StyleSheet.create({
  group: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  value: { maxWidth: '62%', textAlign: 'right' },
  center: { flex: 1, textAlign: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  option: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  day: {
    minHeight: 48,
    minWidth: 44,
    paddingHorizontal: spacing.xs,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  legend: { gap: spacing.xs },
  dot: { width: 12, height: 12, borderRadius: 6 },
  track: { backgroundColor: colors.border, height: 9, borderRadius: radius.sm, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.sm },
});
