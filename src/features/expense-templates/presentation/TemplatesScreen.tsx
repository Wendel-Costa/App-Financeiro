import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { ExpenseRepository } from '../../expenses/infrastructure/expense-repository';
import { InvestmentRepository } from '../../investments/infrastructure/investment-repository';
import { needsQuickForm, type ExpenseTemplate } from '../domain/expense-template';
import { ExpenseTemplateRepository } from '../infrastructure/expense-template-repository';
import { QuickNotice } from './QuickNotice';
import { useQuickActions } from './useQuickActions';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
function IconAction({
  name,
  label,
  disabled,
  onPress,
  favorite,
}: {
  name: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
  favorite?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, ...(favorite === undefined ? {} : { selected: favorite }) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <MaterialCommunityIcons
        name={name}
        size={favorite === undefined ? 20 : 18}
        color={colors.textSecondary}
      />
    </Pressable>
  );
}
export default function TemplatesScreen() {
  const router = useRouter();
  const session = useDatabase();
  const repo = useMemo(() => new ExpenseTemplateRepository(session), [session]);
  const expenseRepo = useMemo(() => new ExpenseRepository(session), [session]);
  const [models, setModels] = useState<ExpenseTemplate[]>([]);
  const [loadingState, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [orderingId, setOrderingId] = useState<string | null>(null);
  const locked = useRef(false);
  const confirming = useRef(false);
  const investments = useMemo(() => new InvestmentRepository(session), [session]);
  const quick = useQuickActions(expenseRepo, () => setRevision((old) => old + 1), investments);
  const loading = loadingState || loadedRevision !== revision;
  const blocked = busy || quick.busy;
  const receiveNotice = quick.receiveNotice;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      receiveNotice();
      async function load() {
        try {
          const models = await repo.list();
          if (active) setModels(models);
        } catch (err) {
          if (active)
            setError(err instanceof Error ? err.message : 'Não foi possível carregar os modelos.');
        } finally {
          if (active) {
            setLoadedRevision(revision);
            setLoading(false);
          }
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [repo, revision, receiveNotice]),
  );
  async function mutate(action: () => Promise<unknown>) {
    if (locked.current || quick.busy) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      setModels(await repo.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o modelo.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function confirmRemove(model: ExpenseTemplate) {
    if (confirming.current || blocked) return;
    confirming.current = true;
    Alert.alert(
      'Excluir modelo?',
      'Os gastos registrados serão mantidos.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
          onPress: () => {
            confirming.current = false;
          },
        },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            confirming.current = false;
            void mutate(() => repo.remove(model.id));
          },
        },
      ],
      { cancelable: false },
    );
  }
  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <CompactAction
        title="+ Novo modelo"
        filled
        accent
        disabled={blocked || loading}
        onPress={() => router.push('/gasto-modelo-formulario')}
      />
      <QuickNotice
        notice={quick.notice}
        error={quick.error}
        busy={blocked}
        onUndo={() => {
          void quick.undo();
        }}
        onDismiss={quick.dismiss}
      />
      {error ? (
        <>
          <AppText tone="error">{error}</AppText>
          <CompactAction
            title="Tentar novamente"
            disabled={blocked}
            onPress={() => setRevision((old) => old + 1)}
          />
        </>
      ) : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel="Carregando modelos" color={colors.accent} />
      ) : null}
      {!loading && !error && models.length === 0 ? (
        <AppText tone="secondary">Nenhum modelo cadastrado.</AppText>
      ) : null}
      {!loading
        ? models.map((model, index) => (
            <AppCard key={model.id} style={styles.card}>
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ordenar ${model.name}`}
                  accessibilityState={{ expanded: orderingId === model.id, disabled: blocked }}
                  disabled={blocked}
                  onPress={() => setOrderingId((old) => (old === model.id ? null : model.id))}
                  onLongPress={() => setOrderingId(model.id)}
                  delayLongPress={450}
                  style={({ pressed }) => [
                    styles.grow,
                    styles.modelTouch,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText variant="label">{model.name}</AppText>
                  <AppText variant="caption" tone="secondary">
                    {model.amount.mode === 'fixed' && model.amount.value !== null
                      ? formatBRL(model.amount.value)
                      : 'Valor variável'}{' '}
                    · {needsQuickForm(model) ? 'Preencher campos' : 'Um toque'}
                  </AppText>
                </Pressable>
                <IconAction
                  name={model.favorite ? 'star' : 'star-outline'}
                  label={(model.favorite ? 'Desfavoritar ' : 'Favoritar ') + model.name}
                  favorite={model.favorite}
                  disabled={blocked}
                  onPress={() => {
                    void mutate(() => repo.setFavorite(model.id, !model.favorite));
                  }}
                />
              </View>
              <View style={styles.row}>
                <CompactAction
                  title="Registrar"
                  accessibilityLabel={`Registrar ${model.name}`}
                  accent
                  disabled={blocked}
                  onPress={() => {
                    void quick.activate(model);
                  }}
                />
                <IconAction
                  name="pencil-outline"
                  label={`Editar ${model.name}`}
                  disabled={blocked}
                  onPress={() =>
                    router.push({ pathname: '/gasto-modelo-formulario', params: { id: model.id } })
                  }
                />
                <IconAction
                  name="content-copy"
                  label={`Duplicar ${model.name}`}
                  disabled={blocked}
                  onPress={() => {
                    void mutate(() => repo.duplicate(model.id));
                  }}
                />
                <IconAction
                  name="trash-can-outline"
                  label={`Excluir ${model.name}`}
                  disabled={blocked}
                  onPress={() => confirmRemove(model)}
                />
              </View>
              {orderingId === model.id ? (
                <View style={styles.orderRow}>
                  <IconAction
                    name="chevron-up"
                    label={`Subir ${model.name}`}
                    disabled={blocked || index === 0}
                    onPress={() => {
                      void mutate(() => repo.move(model.id, -1));
                    }}
                  />
                  <IconAction
                    name="chevron-down"
                    label={`Descer ${model.name}`}
                    disabled={blocked || index === models.length - 1}
                    onPress={() => {
                      void mutate(() => repo.move(model.id, 1));
                    }}
                  />
                  <IconAction
                    name="close"
                    label={`Ocultar ordenação de ${model.name}`}
                    disabled={blocked}
                    onPress={() => setOrderingId(null)}
                  />
                </View>
              ) : null}
            </AppCard>
          ))
        : null}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  grow: { flex: 1 },
  modelTouch: {
    minHeight: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  icon: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  pressed: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.35 },
});
