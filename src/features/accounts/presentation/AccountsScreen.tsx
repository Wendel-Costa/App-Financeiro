import { useMemo } from 'react';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { NamedRecordsScreen } from '../../../shared/components/NamedRecordsScreen';
import { AccountRepository } from '../infrastructure/account-repository';

export default function AccountsScreen() {
  const session = useDatabase();
  const repository = useMemo(() => new AccountRepository(session), [session]);
  return <NamedRecordsScreen repository={repository} kind="conta" />;
}
