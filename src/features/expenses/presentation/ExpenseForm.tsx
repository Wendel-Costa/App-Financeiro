import { useState } from 'react';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeDateField } from '../../../shared/components/NativeDateField';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
import { SelectMenu, type SelectOption } from '../../../shared/components/SelectMenu';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import type { CreditLimit } from '../../credit-cards/domain/credit-limit';
import { CreditLimitHint } from '../../credit-cards/presentation/CreditLimitHint';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import { resolveCreditCycle } from '../../credit-invoices/domain/credit-cycle';
import type { Category } from '../../categories/domain/category';
import { PAYMENT_LABELS, PAYMENT_METHODS } from '../domain/expense';
import { formatExpenseAmount, parseExpenseDate, type ExpenseDraft } from '../domain/expense-form';

type NamedItem = { id: string; name: string; archived: boolean };
export function Choice({
  label,
  items,
  value,
  onChange,
  onCreate,
  onPendingChange,
  optional = false,
  busy,
}: {
  label: string;
  items: readonly NamedItem[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreate: (name: string) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  optional?: boolean;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const selected = items.find((item) => item.id === value);
  const singular = label === 'Categoria' ? 'categoria' : 'conta';
  const options: SelectOption[] = items
    .filter((item) => !item.archived || item.id === value)
    .map((item) => ({ id: item.id, name: item.name + (item.archived ? ' (arquivada)' : '') }));
  if (optional) options.unshift({ id: null, name: 'Sem conta' });
  function resetCreation() {
    setCreating(false);
    setName('');
    setError('');
    onPendingChange(false);
  }
  async function create() {
    try {
      setError('');
      await onCreate(name);
      resetCreation();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar.');
    }
  }
  return (
    <SelectMenu
      label={label}
      display={
        selected
          ? selected.name + (selected.archived ? ' (arquivada)' : '')
          : value
            ? 'Indisponível'
            : optional
              ? 'Sem conta'
              : 'Selecionar'
      }
      value={value}
      options={options}
      expanded={open}
      disabled={busy}
      onToggle={() => setOpen(!open)}
      onSelect={(id) => {
        onChange(id);
        setOpen(false);
        resetCreation();
      }}
      footer={
        creating ? (
          <>
            <TextInput
              accessibilityLabel={`Nome da ${singular}`}
              value={name}
              onChangeText={(text) => {
                setName(text);
                onPendingChange(text.length > 0);
              }}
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
                onPress={resetCreation}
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
        )
      }
    />
  );
}
export function DateField({
  value,
  onChange,
  busy,
  label = 'Data',
  allowFuture = false,
}: {
  value: string;
  onChange: (date: string) => void;
  busy: boolean;
  label?: string;
  allowFuture?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => getDateParts(todayLocal()));
  const today = todayLocal();
  if (Platform.OS === 'android')
    return (
      <NativeDateField
        label={label}
        value={value.split('/').reverse().join('-')}
        onChange={(iso) => onChange(formatDateBR(iso))}
        disabled={busy}
        allowFuture={allowFuture}
      />
    );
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
      <AppText variant="label">{label}</AppText>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={label + ' (DD/MM/AAAA)'}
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
          <MaterialCommunityIcons name="calendar-outline" size={22} color={colors.accent} />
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
              disabled={
                busy || (!allowFuture && atPresent) || (month.year === 9999 && month.month === 12)
              }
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
              const disabled = busy || (!allowFuture && day > today);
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
  investment?: boolean;
  simpleContribution?: boolean;
  onChange: (patch: Partial<ExpenseDraft>) => void;
  categories: readonly Category[];
  accounts: readonly Account[];
  cards: readonly CreditCard[];
  limits: readonly CreditLimit[];
  onCreateCategory: (name: string) => Promise<void>;
  onCreateAccount: (name: string) => Promise<void>;
  onSave: () => void;
  onCancel: () => void;
  onPendingCategory: (pending: boolean) => void;
  onPendingAccount: (pending: boolean) => void;
  busy: boolean;
  error: string;
};
export function ExpenseForm({
  draft,
  investment = false,
  simpleContribution = false,
  onChange,
  categories,
  accounts,
  cards,
  limits,
  onCreateCategory,
  onCreateAccount,
  onSave,
  onCancel,
  onPendingCategory,
  onPendingAccount,
  busy,
  error,
}: Props) {
  const [cardOpen, setCardOpen] = useState(false);
  const selectedCard = cards.find((card) => card.id === draft.cardId);
  let duePreview = '';
  if (draft.paymentMethod === 'credit' && selectedCard) {
    try {
      const cycle = resolveCreditCycle(parseExpenseDate(draft.date), selectedCard);
      duePreview = `Fecha ${formatDateBR(cycle.closingDate)} · Vence ${formatDateBR(cycle.dueDate)}`;
    } catch {
      // Invalid or incomplete dates are handled by form validation at save.
    }
  }
  return (
    <View style={styles.form}>
      <DateField value={draft.date} onChange={(date) => onChange({ date })} busy={busy} />
      <View style={styles.field}>
        <AppText variant="label">Nome</AppText>
        <TextInput
          accessibilityLabel={investment ? 'Nome do aporte' : 'Nome do gasto'}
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
      {!simpleContribution ? (
        <>
          <Choice
            label="Categoria"
            items={categories}
            value={draft.categoryId}
            onChange={(categoryId) => onChange({ categoryId })}
            onCreate={onCreateCategory}
            onPendingChange={onPendingCategory}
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
                    disabled: busy,
                  }}
                  disabled={busy}
                  onPress={() =>
                    onChange(
                      method === draft.paymentMethod
                        ? {}
                        : {
                            paymentMethod: method,
                            ...(method === 'credit'
                              ? { accountId: null }
                              : {
                                  cardId: undefined,
                                  ...(draft.paymentMethod === 'credit' ? { accountId: null } : {}),
                                }),
                          },
                    )
                  }
                  style={[styles.chip, draft.paymentMethod === method && styles.selected]}
                >
                  <AppText variant="label">{PAYMENT_LABELS[method]}</AppText>
                </Pressable>
              ))}
            </View>
          </View>
        </>
      ) : null}
      {draft.paymentMethod === 'credit' ? (
        <View style={styles.field}>
          <SelectMenu
            label="Cartão"
            display={
              selectedCard
                ? selectedCard.name + (selectedCard.archived ? ' (arquivado)' : '')
                : 'Selecionar'
            }
            value={draft.cardId ?? null}
            options={cards
              .filter((card) => !card.archived)
              .map((card) => ({ id: card.id, name: card.name }))}
            expanded={cardOpen}
            disabled={busy}
            onToggle={() => setCardOpen(!cardOpen)}
            onSelect={(cardId) => {
              onChange({ cardId: cardId ?? undefined });
              setCardOpen(false);
            }}
          />
          {!cards.some((card) => !card.archived) ? (
            <AppText variant="caption" tone="secondary">
              Cadastre um cartão ativo na aba Crédito.
            </AppText>
          ) : null}
          <CreditLimitHint
            limit={limits.find((item) => item.cardId === draft.cardId)}
            amount={draft.amount}
            archived={selectedCard?.archived}
          />
          {duePreview ? (
            <AppText variant="caption" tone="secondary">
              {duePreview}
            </AppText>
          ) : null}
        </View>
      ) : (
        <Choice
          label="Conta"
          items={accounts}
          value={draft.accountId}
          onChange={(accountId) => onChange({ accountId })}
          onCreate={onCreateAccount}
          onPendingChange={onPendingAccount}
          optional={simpleContribution || draft.paymentMethod === 'cash'}
          busy={busy}
        />
      )}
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
