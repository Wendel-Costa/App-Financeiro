import { useMemo } from 'react';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { NamedRecordsScreen } from '../../../shared/components/NamedRecordsScreen';
import { CategoryRepository } from '../infrastructure/category-repository';

export default function CategoriesScreen() {
  const session = useDatabase();
  const repository = useMemo(() => new CategoryRepository(session), [session]);
  return <NamedRecordsScreen repository={repository} kind="categoria" />;
}
