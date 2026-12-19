import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  daysInMonth,
  formatDateBR,
  getDateParts,
  makeFinancialDate,
  shiftMonth,
  todayLocal,
} from '../../../core/dates/dates';
import { AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import type { Category } from '../../categories/domain/category';
import { PAYMENT_LABELS, PAYMENT_METHODS } from '../domain/expense';
import { formatExpenseAmount, parseExpenseDate, type ExpenseDraft } from '../domain/expense-form';

type NamedItem = { id: string; name: string; archived: boolean };
function Choice({
  label,
  items,
  value,
  onChange,
  onCreate,
  optional = false,
  busy,
}: {
  label: string;
  items: readonly NamedItem[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreate: (name: string) => Promise<void>;
  optional?: boolean;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const selected = items.find((item) => item.id === value);
  const singular = label === 'Categoria' ? 'categoria' : 'conta';
  async function create() {
    try {
      setError('');
      await onCreate(name);
      setCreating(false);
      setOpen(false);
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar.');
    }
  }
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open, disabled: busy }}
        disabled={busy}
        onPress={() => {
          setOpen(!open);
          setCreating(false);
          setError('');
        }}
        style={styles.choice}
      >
        <AppText style={styles.grow}>
          {selected?.name ?? (optional ? 'Sem conta' : 'Selecionar')}
        </AppText>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textSecondary}
        />
      </Pressable>
      {open ? (
        <View style={styles.field}>
          {optional ? (
            <CompactAction
              title="Sem conta"
              disabled={busy}
              onPress={() => {
                onChange(null);
                setOpen(false);
              }}
            />
          ) : null}
          {items
            .filter((item) => !item.archived)
            .map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: item.id === value, disabled: busy }}
                disabled={busy}
                onPress={() => {
                  onChange(item.id);
                  setOpen(false);
                  setCreating(false);
                }}
                style={styles.choice}
              >
                <AppText style={styles.grow}>{item.name}</AppText>
                {item.id === value ? (
                  <Ionicons name="checkmark" size={18} color={colors.accent} />
                ) : null}
              </Pressable>
            ))}
          {creating ? (
            <>
              <TextInput
                accessibilityLabel={`Nome da ${singular}`}
                value={name}
                onChangeText={setName}
                editable={!busy}
                maxLength={80}
                style={styles.input}
              />
              <View style={styles.row}>
                <CompactAction
                  title="Salvar"
                  accessibilityLabel={`Salvar ${singular}`}
                  filled
                  accent
                  disabled={busy}
                  onPress={() => {
                    void create();
                  }}
                />
                <CompactAction
                  title="Cancelar"
                  accessibilityLabel={`Cancelar ${singular}`}
                  filled
                  disabled={busy}
                  onPress={() => {
                    setCreating(false);
                    setError('');
                    setName('');
                  }}
                />
              </View>
              {error ? (
                <AppText tone="error" variant="caption">
                  {error}
                </AppText>
              ) : null}
            </>
          ) : (
            <CompactAction
              title={`+ Nova ${singular}`}
              disabled={busy}
              accent
              onPress={() => setCreating(true)}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}
function DateField({
  value,
  onChange,
  busy,
}: {
  value: string;
  onChange: (date: string) => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => getDateParts(todayLocal()));
  const today = todayLocal();
  function toggle() {
    if (!open) {
      try {
        setMonth(getDateParts(parseExpenseDate(value)));
      } catch {
        setMonth(getDateParts(today));
      }
    }
    setOpen(!open);
  }
  const first = new Date(0);
  first.setUTCFullYear(month.year, month.month - 1, 1);
  const offset = first.getUTCDay();
  const maxMonth = getDateParts(today);
  const atPresent =
    month.year > maxMonth.year || (month.year === maxMonth.year && month.month >= maxMonth.month);
  function move(step: number) {
    const next = shiftMonth(month.year, month.month, step);
    setMonth({ ...next, day: 1 });
  }
  return (
    <View style={styles.field}>
      <AppText variant="label">Data</AppText>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Data (DD/MM/AAAA)"
          value={value}
          onChangeText={onChange}
          editable={!busy}
          placeholder="DD/MM/AAAA"
          placeholderTextColor={colors.textSecondary}
          maxLength={10}
          style={[styles.input, styles.grow]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir calendário"
          accessibilityState={{ expanded: open, disabled: busy }}
          disabled={busy}
          onPress={toggle}
          style={styles.icon}
        >
          <Ionicons name="calendar-outline" size={22} color={colors.accent} />
        </Pressable>
      </View>
      {open ? (
        <View style={styles.field}>
          <View style={styles.row}>
            <CompactAction
              title="‹"
              accessibilityLabel="Mês anterior"
              disabled={busy || (month.year === 1 && month.month === 1)}
              onPress={() => move(-1)}
            />
            <AppText variant="label" style={[styles.grow, styles.center]}>
              {String(month.month).padStart(2, '0')}/{month.year}
            </AppText>
            <CompactAction
              title="›"
              accessibilityLabel="Próximo mês"
              disabled={busy || atPresent}
              onPress={() => move(1)}
            />
          </View>
          <View style={styles.calendar}>
            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((label, i) => (
              <View key={`weekday-${i}`} style={styles.day}>
                <AppText variant="caption" tone="secondary">
                  {label}
                </AppText>
              </View>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <View key={`empty-${i}`} style={styles.day} />
            ))}
            {Array.from({ length: daysInMonth(month.year, month.month) }, (_, i) => {
              const day = makeFinancialDate(month.year, month.month, i + 1);
              const formatted = formatDateBR(day);
              const disabled = busy || day > today;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={formatted}
                  accessibilityState={{ selected: value === formatted, disabled }}
                  disabled={disabled}
                  onPress={() => {
                    onChange(formatted);
                    setOpen(false);
                  }}
                  style={[
                    styles.day,
                    value === formatted && styles.selected,
                    disabled && styles.disabled,
                  ]}
                >
                  <AppText variant="label">{i + 1}</AppText>
                </Pressable>
              );
            })}
          </View>
          <CompactAction
            title="Hoje"
            accent
            disabled={busy}
            onPress={() => {
              onChange(formatDateBR(today));
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
type Props = {
  draft: ExpenseDraft;
  onChange: (patch: Partial<ExpenseDraft>) => void;
  categories: readonly Category[];
  accounts: readonly Account[];
  onCreateCategory: (name: string) => Promise<void>;
  onCreateAccount: (name: string) => Promise<void>;
  onSave: () => void;
  onCancel: () => void;
  busy: boolean;
  error: string;
};
export function ExpenseForm({
  draft,
  onChange,
  categories,
  accounts,
  onCreateCategory,
  onCreateAccount,
  onSave,
  onCancel,
  busy,
  error,
}: Props) {
  return (
    <View style={styles.form}>
      <DateField value={draft.date} onChange={(date) => onChange({ date })} busy={busy} />
      <View style={styles.field}>
        <AppText variant="label">Nome</AppText>
        <TextInput
          accessibilityLabel="Nome do gasto"
          value={draft.name}
          onChangeText={(name) => onChange({ name })}
          editable={!busy}
          maxLength={160}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <AppText variant="label">Valor (R$)</AppText>
        <TextInput
          accessibilityLabel="Valor (R$)"
          value={draft.amount}
          onChangeText={(amount) => onChange({ amount })}
          onBlur={() => onChange({ amount: formatExpenseAmount(draft.amount) })}
          editable={!busy}
          keyboardType="decimal-pad"
          maxLength={32}
          placeholder="0,00"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
        />
      </View>
      <Choice
        label="Categoria"
        items={categories}
        value={draft.categoryId}
        onChange={(categoryId) => onChange({ categoryId })}
        onCreate={onCreateCategory}
        busy={busy}
      />
      <View style={styles.field}>
        <AppText variant="label">Forma de pagamento</AppText>
        <View style={styles.wrap}>
          {PAYMENT_METHODS.map((method) => (
            <Pressable
              key={method}
              accessibilityRole="button"
              accessibilityState={{
                selected: draft.paymentMethod === method,
                disabled: busy || method === 'credit',
              }}
              disabled={busy || method === 'credit'}
              onPress={() => onChange({ paymentMethod: method })}
              style={[
                styles.chip,
                draft.paymentMethod === method && styles.selected,
                method === 'credit' && styles.disabled,
              ]}
            >
              <AppText variant="label">{PAYMENT_LABELS[method]}</AppText>
            </Pressable>
          ))}
        </View>
        <AppText variant="caption" tone="secondary">
          Crédito disponível em uma próxima etapa.
        </AppText>
      </View>
      <Choice
        key={draft.paymentMethod === 'cash' ? 'optional' : 'required'}
        label="Conta"
        items={accounts}
        value={draft.accountId}
        onChange={(accountId) => onChange({ accountId })}
        onCreate={onCreateAccount}
        optional={draft.paymentMethod === 'cash'}
        busy={busy}
      />
      <View style={styles.field}>
        <AppText variant="label">Descrição (opcional)</AppText>
        <TextInput
          accessibilityLabel="Descrição"
          value={draft.description}
          onChangeText={(description) => onChange({ description })}
          editable={!busy}
          maxLength={500}
          style={styles.input}
        />
      </View>
      {error ? (
        <AppText tone="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <CompactAction title="Salvar" filled accent disabled={busy} onPress={onSave} />
        <CompactAction title="Cancelar" filled disabled={busy} onPress={onCancel} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  form: { gap: spacing.md },
  field: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 16,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  chip: {
    minHeight: dimensions.minimumTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  selected: { backgroundColor: colors.secondary, borderColor: colors.accent },
  disabled: { opacity: 0.45 },
  icon: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendar: { flexDirection: 'row', flexWrap: 'wrap' },
  day: {
    width: '14.2857%',
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
});
