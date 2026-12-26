import {
  cycleNeighbors,
  type Neighbors,
} from '../../financial-cycles/infrastructure/cycle-navigation';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { NativeDateField } from '../../../shared/components/NativeDateField';
import { Platform, ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, isFinancialDate, todayLocal } from '../../../core/dates/dates';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing, typography } from '../../../theme';
import {
  automationFailure,
  getAutomationService,
} from '../../automations/infrastructure/financial-automation-service';
import { reportPeriod, type ReportGrouping } from '../domain/financial-report';
import {
  FinancialReportRepository,
  type FinancialReport,
} from '../infrastructure/financial-report-repository';
import {
  CategoryChart,
  ForecastCard,
  PaymentChart,
  ReportTotals,
  SeriesChart,
} from './ReportCards';

type CycleQuery = { mode: 'cycle'; anchor: string | null; grouping: ReportGrouping };
type PeriodQuery = { mode: 'period'; from: string; through: string; grouping: ReportGrouping };
type Query = CycleQuery | PeriodQuery;
type Gate = { today: string; retry: number };
type Result = {
  neighbors?: Neighbors | null;
  query: Query;
  gate: Gate;
  report: FinancialReport | null;
  error: string;
};
const GROUPS: { value: ReportGrouping; label: string }[] = [
  { value: 'day', label: 'Dias' },
  { value: 'month', label: 'Meses' },
  { value: 'cycle', label: 'Ciclos' },
];

function Choice({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <AppText variant="label" tone={selected ? 'inverse' : 'secondary'}>
        {title}
      </AppText>
    </Pressable>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  if (Platform.OS === 'android')
    return <NativeDateField label={label} value={value} onChange={onChange} />;
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder="AAAA-MM-DD"
        placeholderTextColor={colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={10}
        style={styles.input}
      />
    </View>
  );
}

function queryError(error: unknown) {
  if (
    error instanceof Error &&
    [
      'Configure o ciclo financeiro para agrupar por ciclos.',
      'O período produz muitos pontos. Reduza o intervalo ou use um agrupamento maior.',
      'O período futuro ainda não possui valores realizados.',
      'A data inicial deve ser anterior ou igual à final.',
    ].includes(error.message)
  )
    return error.message;
  return 'Não foi possível carregar o relatório financeiro.';
}

export default function ReportsScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repository = useMemo(() => new FinancialReportRepository(session), [session]);
  const automation = useMemo(() => getAutomationService(session), [session]);
  const [query, setQuery] = useState<Query>({ mode: 'cycle', anchor: null, grouping: 'day' });
  const [from, setFrom] = useState(() => `${todayLocal().slice(0, 7)}-01`);
  const [through, setThrough] = useState<string>(() => todayLocal());
  const [draftGrouping, setDraftGrouping] = useState<ReportGrouping>('month');
  const [filterError, setFilterError] = useState('');
  const [retry, setRetry] = useState(0);
  const [gate, setGate] = useState<Gate | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [automationError, setAutomationError] = useState('');

  // Reconcile only on focus or explicit retry, not for every change of filter.
  // Each committed coordinator notification invalidates the displayed snapshot.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let reconciling = true;
      setGate(null);
      setAutomationError('');
      const publish = () => setGate({ today: todayLocal(), retry });
      const unsubscribe = automation.subscribe((report) => {
        if (!active) return;
        setAutomationError(automationFailure(report));
        if (!reconciling) publish();
      });
      void (async () => {
        try {
          const report = await automation.reconcile(todayLocal());
          if (active) setAutomationError(automationFailure(report));
        } catch {
          if (active)
            setAutomationError(
              'Não foi possível conferir as automações financeiras. Tente novamente.',
            );
        } finally {
          reconciling = false;
          if (active) publish();
        }
      })();
      return () => {
        active = false;
        unsubscribe();
        setGate(null);
      };
    }, [automation, retry]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!gate || gate.retry !== retry) return;
      let active = true;
      void (async () => {
        try {
          const report =
            query.mode === 'cycle'
              ? await repository.forCycle(query.anchor ?? gate.today, gate.today, query.grouping)
              : await repository.forPeriod(query.from, query.through, gate.today, query.grouping);
          const neighbors = report?.period.cycle
            ? await cycleNeighbors(session, 'report', report.period.cycle, gate.today)
            : null;
          if (!active) return;
          if (
            query.mode === 'cycle' &&
            neighbors &&
            !neighbors.present &&
            (neighbors.previous || neighbors.next)
          ) {
            setQuery({ ...query, anchor: neighbors.previous ?? neighbors.next });
            return;
          }
          setResult({ query, gate, report, neighbors, error: '' });
        } catch (error) {
          if (active) setResult({ query, gate, report: null, error: queryError(error) });
        }
      })();
      return () => {
        active = false;
      };
    }, [repository, query, gate, retry, session]),
  );

  const loaded =
    result?.query === query && result.gate === gate && gate?.retry === retry ? result : null;
  const report = loaded?.report ?? null;
  const cycle = report?.period.cycle;
  const neighbors = loaded?.neighbors;
  const closed = cycle && cycle.endExclusive <= report.period.today;
  const isDraft =
    query.mode === 'period' &&
    (query.from !== from || query.through !== through || query.grouping !== draftGrouping);
  const refresh = () => setRetry((value) => value + 1);

  function changeMode(mode: Query['mode']) {
    if (query.mode === mode) return;
    setFilterError('');
    if (mode === 'cycle') {
      setQuery({ mode, anchor: null, grouping: 'day' });
    } else {
      const start = cycle?.start ?? `${todayLocal().slice(0, 7)}-01`;
      const end = report?.period.through ?? todayLocal();
      setFrom(start);
      setThrough(end);
      setDraftGrouping('month');
      setQuery({ mode, from: start, through: end, grouping: 'month' });
    }
  }

  function applyPeriod() {
    if (!isFinancialDate(from) || !isFinancialDate(through)) {
      setFilterError('Informe datas válidas no formato AAAA-MM-DD.');
      return;
    }
    try {
      reportPeriod(from, through, todayLocal());
    } catch (error) {
      setFilterError(queryError(error));
      return;
    }
    setFilterError('');
    setQuery({ mode: 'period', from, through, grouping: draftGrouping });
  }

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <AppCard style={styles.group}>
        <AppText variant="heading">Período do relatório</AppText>
        <View style={styles.choices}>
          <Choice
            title="Ciclo financeiro"
            selected={query.mode === 'cycle'}
            onPress={() => changeMode('cycle')}
          />
          <Choice
            title="Período personalizado"
            selected={query.mode === 'period'}
            onPress={() => changeMode('period')}
          />
        </View>
        {query.mode === 'cycle' ? (
          <>
            {cycle ? (
              <View style={styles.navigation}>
                <CompactAction
                  title="‹"
                  accessibilityLabel="Ciclo anterior"
                  disabled={!neighbors?.previous}
                  onPress={() => setQuery({ ...query, anchor: neighbors?.previous ?? null })}
                />
                <View style={styles.grow}>
                  <AppText variant="label" style={styles.center}>
                    {String(cycle.referenceMonth.month).padStart(2, '0')}/
                    {cycle.referenceMonth.year} · {closed ? 'Encerrado' : 'Atual'}
                  </AppText>
                  <AppText variant="caption" tone="secondary" style={styles.center}>
                    {formatDateBR(cycle.start)} – {formatDateBR(cycle.endInclusive)}
                  </AppText>
                </View>
                <CompactAction
                  title="›"
                  accessibilityLabel="Próximo ciclo"
                  disabled={!neighbors?.next}
                  onPress={() => setQuery({ ...query, anchor: neighbors?.next ?? null })}
                />
              </View>
            ) : null}
            {(closed && neighbors?.next) || (query.anchor !== null && !report) ? (
              <CompactAction
                title="Voltar ao ciclo atual"
                accent
                onPress={() => setQuery({ ...query, anchor: null })}
              />
            ) : null}
          </>
        ) : (
          <>
            <DateField
              label="Data inicial"
              value={from}
              onChange={(value) => {
                setFrom(value);
                setFilterError('');
              }}
            />
            <DateField
              label="Data final"
              value={through}
              onChange={(value) => {
                setThrough(value);
                setFilterError('');
              }}
            />
          </>
        )}
        <AppText variant="label">Agrupar evolução por</AppText>
        <View style={styles.choices}>
          {GROUPS.map((group) => (
            <Choice
              key={group.value}
              title={group.label}
              selected={(query.mode === 'cycle' ? query.grouping : draftGrouping) === group.value}
              onPress={() => {
                if (query.mode === 'cycle') setQuery({ ...query, grouping: group.value });
                else {
                  setDraftGrouping(group.value);
                  setFilterError('');
                }
              }}
            />
          ))}
        </View>
        {query.mode === 'period' ? (
          <>
            <CompactAction title="Aplicar período" accent filled onPress={applyPeriod} />
            {isDraft ? (
              <AppText variant="caption" tone="secondary">
                Alterações ainda não aplicadas.
              </AppText>
            ) : null}
            {filterError ? (
              <AppText tone="error" accessibilityLiveRegion="polite">
                {filterError}
              </AppText>
            ) : null}
          </>
        ) : null}
      </AppCard>
      {automationError ? (
        <AppCard style={styles.group}>
          <AppText tone="warning" accessibilityLiveRegion="polite">
            {automationError} Os valores podem estar desatualizados.
          </AppText>
          <CompactAction title="Reconciliar novamente" onPress={refresh} />
        </AppCard>
      ) : null}
      {!loaded ? (
        <ActivityIndicator accessibilityLabel="Carregando relatório" color={colors.accent} />
      ) : null}
      {loaded?.error ? (
        <AppCard style={styles.group}>
          <AppText tone="error" accessibilityLiveRegion="polite">
            {loaded.error}
          </AppText>
          <CompactAction title="Tentar novamente" onPress={refresh} />
        </AppCard>
      ) : null}
      {loaded && !loaded.error && !report ? (
        <AppCard style={styles.group}>
          <AppText>Configure o ciclo financeiro ou consulte um período personalizado.</AppText>
          <CompactAction
            title="Configurar ciclo"
            accent
            onPress={() => router.push('/configuracoes')}
          />
          <CompactAction
            title="Consultar período personalizado"
            onPress={() => changeMode('period')}
          />
        </AppCard>
      ) : null}
      {report ? (
        <View
          style={styles.content}
          key={`${report.period.from}/${report.period.through}/${report.grouping}/${query.mode}`}
        >
          <AppText variant="label" tone="secondary" accessibilityLiveRegion="polite">
            Realizado: {formatDateBR(report.period.from)} – {formatDateBR(report.period.through)}
          </AppText>
          {report.period.truncated ? (
            <AppText variant="caption" tone="secondary">
              Fim solicitado: {formatDateBR(report.period.requestedThrough)}. Valores realizados
              somente até hoje.
            </AppText>
          ) : null}
          <ReportTotals report={report} />
          <SeriesChart report={report} />
          <CategoryChart report={report} />
          <PaymentChart report={report} />
          {report.forecast ? <ForecastCard forecast={report.forecast} /> : null}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  content: { gap: spacing.lg },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    minHeight: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  pressed: { opacity: 0.8 },
  field: { gap: spacing.xs },
  input: {
    ...typography.body,
    color: colors.text,
    borderRadius: radius.md,
    borderColor: colors.border,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    minHeight: dimensions.minimumTouchTarget,
  },
  navigation: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
});
