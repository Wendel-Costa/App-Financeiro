import { AppText } from '../../../shared/components';
import { formatBRL, parseBRL } from '../../../core/money/money';
import type { CreditLimit } from '../domain/credit-limit';

export function CreditLimitHint({
  limit,
  amount,
  archived = false,
}: {
  limit: CreditLimit | undefined;
  amount: string;
  archived?: boolean;
}) {
  if (!limit || archived) return null;
  let exceeds = false;
  try {
    exceeds = parseBRL(amount) > limit.availableCents;
  } catch {
    /* Incomplete draft. */
  }
  return (
    <AppText variant="caption" tone={exceeds ? 'error' : 'secondary'}>
      Disponível: {formatBRL(limit.availableCents)}
    </AppText>
  );
}
