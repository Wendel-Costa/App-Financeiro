import { useState } from 'react';
import type { Account } from '../../features/accounts/domain/account';
import { SelectMenu } from './SelectMenu';

type Props = {
  accounts: readonly Account[];
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  label?: string;
};
export function AccountChoice({
  accounts,
  value,
  onChange,
  disabled = false,
  label = 'Conta (opcional)',
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const selected = accounts.find((account) => account.id === value);
  const options = [
    { id: null, name: 'Sem conta' },
    ...accounts
      .filter((account) => !account.archived || account.id === value)
      .map((account) => ({
        id: account.id,
        name: account.name + (account.archived ? ' (arquivada)' : ''),
      })),
  ];
  return (
    <SelectMenu
      label={label}
      display={
        selected
          ? selected.name + (selected.archived ? ' (arquivada)' : '')
          : value
            ? 'Conta indisponível'
            : 'Sem conta'
      }
      value={value}
      options={options}
      expanded={expanded}
      disabled={disabled}
      onToggle={() => setExpanded((old) => !old)}
      onSelect={(id) => {
        onChange(id);
        setExpanded(false);
      }}
    />
  );
}
