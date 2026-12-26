import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../../shared/components';
import { SelectMenu, type SelectOption } from '../../../shared/components/SelectMenu';
import { colors, dimensions, radius, spacing } from '../../../theme';
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from '../../expenses/domain/expense';
import { DateField } from '../../expenses/presentation/ExpenseForm';
import { formatExpenseAmount } from '../../expenses/domain/expense-form';
import type { Category } from '../../categories/domain/category';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import type { CreditLimit } from '../../credit-cards/domain/credit-limit';
import { CreditLimitHint } from '../../credit-cards/presentation/CreditLimitHint';
import type { Account } from '../../accounts/domain/account';
import {
  FIELD_MODES,
  type Field,
  type FieldMode,
  type QuickDraft,
  type TemplateDraft,
  type TemplateInput,
} from '../domain/expense-template';

const MODE_LABELS: Record<FieldMode, string> = {
  fixed: 'Fixo',
  variable: 'Variável',
  suggested: 'Sugerido',
};

export function TextField({
  label,
  value,
  onChange,
  busy,
  maxLength = 160,
  money = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  maxLength?: number;
  money?: boolean;
}) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        editable={!busy}
        maxLength={maxLength}
        style={styles.input}
        keyboardType={money ? 'decimal-pad' : 'default'}
        placeholder={money ? '0,00' : undefined}
        placeholderTextColor={colors.textSecondary}
        onBlur={money ? () => onChange(formatExpenseAmount(value)) : undefined}
      />
    </View>
  );
}
function ChoiceField({
  label,
  value,
  options,
  onSelect,
  busy,
  placeholder = 'Selecionar',
}: {
  label: string;
  value: string | null;
  options: SelectOption[];
  onSelect: (id: string | null) => void;
  busy: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SelectMenu
      label={label}
      display={
        options.find((item) => item.id === value)?.name ?? (value ? 'Indisponível' : placeholder)
      }
      value={value}
      options={options}
      expanded={open}
      disabled={busy}
      onToggle={() => setOpen(!open)}
      onSelect={(id) => {
        onSelect(id);
        setOpen(false);
      }}
    />
  );
}
function NamedChoice({
  label,
  items,
  value,
  onSelect,
  busy,
  optional = false,
}: {
  label: string;
  items: readonly (Category | Account)[];
  value: string | null;
  onSelect: (id: string | null) => void;
  busy: boolean;
  optional?: boolean;
}) {
  // Show archived defaults so the user can repair them, but do not choose an archived reference.
  const active = items
    .filter((item) => !item.archived)
    .map((item) => ({ id: item.id, name: item.name }));
  const archived = items.find((item) => item.id === value && item.archived);
  const options: SelectOption[] = [
    ...(optional ? [{ id: null, name: 'Sem conta' }] : []),
    ...active,
  ];
  const [open, setOpen] = useState(false);
  return (
    <SelectMenu
      label={label}
      display={
        archived
          ? `${archived.name} (arquivada)`
          : (options.find((item) => item.id === value)?.name ??
            (value ? 'Indisponível' : 'Selecionar'))
      }
      value={value}
      options={options}
      expanded={open}
      disabled={busy}
      onToggle={() => setOpen(!open)}
      onSelect={(id) => {
        onSelect(id);
        setOpen(false);
      }}
    />
  );
}
function PaymentChoice({
  value,
  onSelect,
  busy,
}: {
  value: PaymentMethod | null;
  onSelect: (value: PaymentMethod | null) => void;
  busy: boolean;
}) {
  return (
    <ChoiceField
      label="Forma de pagamento"
      value={value}
      onSelect={(id) => onSelect(id as PaymentMethod | null)}
      busy={busy}
      options={PAYMENT_METHODS.map((method) => ({
        id: method,
        name: PAYMENT_LABELS[method],
      }))}
    />
  );
}
function ModeField<T>({
  label,
  field,
  onChange,
  busy,
  children,
}: {
  label: string;
  field: Field<T>;
  onChange: (value: Field<T>) => void;
  busy: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.wrap}>
        {FIELD_MODES.map((mode) => (
          <Pressable
            key={mode}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${MODE_LABELS[mode]}`}
            accessibilityState={{ selected: field.mode === mode, disabled: busy }}
            disabled={busy}
            style={[styles.chip, field.mode === mode && styles.selected]}
            onPress={() => onChange({ mode, value: mode === 'variable' ? null : field.value })}
          >
            <AppText variant="caption">{MODE_LABELS[mode]}</AppText>
          </Pressable>
        ))}
      </View>
      {field.mode !== 'variable' ? children : null}
    </View>
  );
}

type Context = {
  categories: readonly Category[];
  accounts: readonly Account[];
  cards: readonly CreditCard[];
  busy: boolean;
};
export function TemplateEditorFields({
  draft,
  onChange,
  categories,
  accounts,
  cards,
  busy,
}: { draft: TemplateDraft; onChange: (patch: Partial<TemplateDraft>) => void } & Context) {
  return (
    <View style={styles.form}>
      <TextField
        label="Nome do gasto"
        value={draft.name}
        onChange={(name) => onChange({ name })}
        busy={busy}
      />
      <ModeField
        label="Valor"
        field={draft.amount}
        onChange={(amount) => onChange({ amount })}
        busy={busy}
      >
        <TextField
          label="Valor (R$)"
          value={draft.amount.value ?? ''}
          onChange={(value) => onChange({ amount: { ...draft.amount, value } })}
          busy={busy}
          money
          maxLength={32}
        />
      </ModeField>
      <ModeField
        label="Categoria do gasto"
        field={draft.category}
        onChange={(category) => onChange({ category })}
        busy={busy}
      >
        <NamedChoice
          label="Categoria"
          items={categories}
          value={draft.category.value}
          onSelect={(value) => onChange({ category: { ...draft.category, value } })}
          busy={busy}
        />
      </ModeField>
      <ModeField
        label="Pagamento"
        field={draft.payment}
        onChange={(payment) => onChange({ payment })}
        busy={busy}
      >
        <PaymentChoice
          value={draft.payment.value}
          onSelect={(value) => onChange({ payment: { ...draft.payment, value } })}
          busy={busy}
        />
      </ModeField>
      {draft.payment.mode !== 'fixed' || draft.payment.value !== 'credit' ? (
        <ModeField
          label="Conta do gasto"
          field={draft.account}
          onChange={(account) => onChange({ account })}
          busy={busy}
        >
          <NamedChoice
            label="Conta"
            items={accounts}
            value={draft.account.value}
            onSelect={(value) => onChange({ account: { ...draft.account, value } })}
            busy={busy}
            optional={
              draft.account.mode === 'suggested' ||
              (draft.payment.mode === 'fixed' && draft.payment.value === 'cash')
            }
          />
        </ModeField>
      ) : null}
      {draft.payment.mode !== 'fixed' || draft.payment.value === 'credit' ? (
        <ModeField
          label="Cartão de crédito"
          field={draft.card}
          onChange={(card) => onChange({ card })}
          busy={busy}
        >
          <NamedChoice
            label="Cartão"
            items={cards}
            value={draft.card.value}
            onSelect={(value) => onChange({ card: { ...draft.card, value } })}
            busy={busy}
          />
        </ModeField>
      ) : null}
      <ModeField
        label="Descrição do gasto"
        field={draft.description}
        onChange={(description) => onChange({ description })}
        busy={busy}
      >
        <TextField
          label="Descrição"
          value={draft.description.value ?? ''}
          onChange={(value) => onChange({ description: { ...draft.description, value } })}
          busy={busy}
          maxLength={500}
        />
      </ModeField>
      <View style={styles.section}>
        <AppText variant="label">Data</AppText>
        <View style={styles.wrap}>
          {(['today', 'manual'] as const).map((mode) => (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ selected: draft.dateMode === mode, disabled: busy }}
              disabled={busy}
              onPress={() => onChange({ dateMode: mode })}
              style={[styles.chip, draft.dateMode === mode && styles.selected]}
            >
              <AppText variant="label">{mode === 'today' ? 'Data atual' : 'Informar data'}</AppText>
            </Pressable>
          ))}
        </View>
      </View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="Favorito"
        accessibilityState={{ checked: draft.favorite, disabled: busy }}
        disabled={busy}
        onPress={() => onChange({ favorite: !draft.favorite })}
        style={({ pressed }) => [styles.favorite, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons
          name={draft.favorite ? 'star' : 'star-outline'}
          size={18}
          color={colors.textSecondary}
        />
        <AppText variant="caption" tone="secondary">
          Favorito
        </AppText>
      </Pressable>
    </View>
  );
}
export function QuickFields({
  template,
  draft,
  onChange,
  categories,
  accounts,
  cards,
  limits,
  busy,
}: {
  template: TemplateInput;
  draft: QuickDraft;
  limits: readonly CreditLimit[];
  onChange: (patch: Partial<QuickDraft>) => void;
} & Context) {
  const visible = (field: { mode: FieldMode }) => field.mode !== 'fixed';
  const payment = template.payment.mode === 'fixed' ? template.payment.value : draft.paymentMethod;
  const cardId = template.card.mode === 'fixed' ? template.card.value : draft.cardId;
  const card = cards.find((item) => item.id === cardId);
  return (
    <View style={styles.form}>
      {visible(template.amount) ? (
        <TextField
          label="Valor (R$)"
          value={draft.amount}
          onChange={(amount) => onChange({ amount })}
          busy={busy}
          money
          maxLength={32}
        />
      ) : null}
      {visible(template.category) ? (
        <NamedChoice
          label="Categoria"
          items={categories}
          value={draft.categoryId}
          onSelect={(categoryId) => onChange({ categoryId })}
          busy={busy}
        />
      ) : null}
      {visible(template.payment) ? (
        <PaymentChoice
          value={draft.paymentMethod}
          onSelect={(paymentMethod) => onChange({ paymentMethod })}
          busy={busy}
        />
      ) : null}
      {payment !== null && payment !== 'credit' && visible(template.account) ? (
        <NamedChoice
          label="Conta"
          items={accounts}
          value={draft.accountId}
          onSelect={(accountId) => onChange({ accountId })}
          busy={busy}
          optional={payment === 'cash'}
        />
      ) : null}
      {payment === 'credit' ? (
        <View style={styles.field}>
          {visible(template.card) ? (
            <NamedChoice
              label="Cartão"
              items={cards}
              value={draft.cardId ?? null}
              onSelect={(cardId) => onChange({ cardId: cardId ?? undefined })}
              busy={busy}
            />
          ) : (
            <AppText variant="caption" tone="secondary">
              {card ? card.name : 'Cartão indisponível'}
            </AppText>
          )}
          {!cards.some((c) => !c.archived) ? (
            <AppText variant="caption" tone="secondary">
              Cadastre um cartão ativo na aba Crédito.
            </AppText>
          ) : null}
          <CreditLimitHint
            limit={limits.find((item) => item.cardId === cardId)}
            amount={draft.amount}
            archived={card?.archived}
          />
        </View>
      ) : null}
      {template.dateMode === 'manual' ? (
        <DateField value={draft.date} onChange={(date) => onChange({ date })} busy={busy} />
      ) : null}
      {visible(template.description) ? (
        <TextField
          label="Descrição"
          value={draft.description}
          onChange={(description) => onChange({ description })}
          busy={busy}
          maxLength={500}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  form: { gap: spacing.md },
  field: { gap: spacing.xs },
  section: {
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 16,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingHorizontal: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  favorite: {
    alignSelf: 'flex-start',
    minHeight: dimensions.minimumTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.secondary },
  selected: { backgroundColor: colors.secondary, borderColor: colors.accent },
});
