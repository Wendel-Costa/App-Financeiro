import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { SelectMenu, type SelectOption } from '../../../shared/components/SelectMenu';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import type { Category } from '../../categories/domain/category';
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from '../domain/expense';
import {
  DEFAULT_EXPENSE_FILTERS,
  EXPENSE_SORTS,
  hasExpenseFilters,
  NO_ACCOUNT,
  SORT_LABELS,
  type ExpenseFilters as FilterState,
  type ExpenseSort,
} from '../domain/expense-filters';

function FilterChoice({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string | null;
  options: SelectOption[];
  onSelect: (id: string | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <SelectMenu
      label={label}
      display={options.find((option) => option.id === value)?.name ?? 'Indisponível'}
      value={value}
      options={options}
      expanded={expanded}
      onToggle={() => setExpanded((old) => !old)}
      onSelect={(id) => {
        onSelect(id);
        setExpanded(false);
      }}
    />
  );
}

type Props = {
  value: FilterState;
  onChange: (next: FilterState) => void;
  categories: Category[];
  accounts: Account[];
};
export function ExpenseFilters({ value, onChange, categories, accounts }: Props) {
  const [expanded, setExpanded] = useState(false);
  const active = hasExpenseFilters(value);
  const count =
    Number(value.categoryId !== null) +
    Number(value.accountId !== null) +
    Number(value.paymentMethod !== null) +
    Number(value.sort !== 'recent');
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <View style={styles.search}>
          <MaterialCommunityIcons name="magnify" size={18} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Buscar gastos"
            placeholder="Buscar gastos"
            placeholderTextColor={colors.textSecondary}
            value={value.query}
            onChangeText={(query) => onChange({ ...value, query })}
            style={styles.input}
          />
          {value.query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
              onPress={() => onChange({ ...value, query: '' })}
              style={styles.clear}
            >
              <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Filtros"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((old) => !old)}
          style={[styles.filter, count > 0 && styles.active]}
        >
          <MaterialCommunityIcons name="tune-variant" size={19} color={colors.text} />
          <AppText variant="label">{count ? `Filtros (${count})` : 'Filtros'}</AppText>
        </Pressable>
      </View>
      {expanded ? (
        <View style={styles.panel}>
          <FilterChoice
            label="Filtrar categoria"
            value={value.categoryId}
            options={[
              { id: null, name: 'Todas' },
              ...categories.map((item) => ({
                id: item.id,
                name: item.name + (item.archived ? ' (arquivada)' : ''),
              })),
            ]}
            onSelect={(categoryId) => onChange({ ...value, categoryId })}
          />
          <FilterChoice
            label="Filtrar conta"
            value={value.accountId}
            options={[
              { id: null, name: 'Todas' },
              { id: NO_ACCOUNT, name: 'Sem conta' },
              ...accounts.map((item) => ({
                id: item.id,
                name: item.name + (item.archived ? ' (arquivada)' : ''),
              })),
            ]}
            onSelect={(accountId) => onChange({ ...value, accountId })}
          />
          <FilterChoice
            label="Filtrar pagamento"
            value={value.paymentMethod}
            options={[
              { id: null, name: 'Todos' },
              ...PAYMENT_METHODS.filter((method) => method !== 'credit').map((method) => ({
                id: method,
                name: PAYMENT_LABELS[method],
              })),
            ]}
            onSelect={(id) => onChange({ ...value, paymentMethod: id as PaymentMethod | null })}
          />
          <FilterChoice
            label="Ordenar por"
            value={value.sort}
            options={EXPENSE_SORTS.map((sort) => ({ id: sort, name: SORT_LABELS[sort] }))}
            onSelect={(id) => {
              if (id !== null) onChange({ ...value, sort: id as ExpenseSort });
            }}
          />
        </View>
      ) : null}
      {active ? (
        <CompactAction
          title="Limpar filtros"
          onPress={() => onChange({ ...DEFAULT_EXPENSE_FILTERS })}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: dimensions.minimumTouchTarget,
    color: colors.text,
    fontSize: 16,
    paddingVertical: spacing.xs,
  },
  clear: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: dimensions.minimumTouchTarget,
  },
  active: { backgroundColor: colors.secondary, borderColor: colors.accent },
  panel: {
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
});
