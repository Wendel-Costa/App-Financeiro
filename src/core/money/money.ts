/** Monetary amounts are signed integer cents, never decimal reais. */
export type Cents = number;

export const MAX_CENTS = Number.MAX_SAFE_INTEGER;

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertCents(value: unknown): asserts value is Cents {
  if (!isCents(value)) {
    throw new RangeError('O valor monetário deve ser um número inteiro seguro de centavos.');
  }
}

export function requirePositiveCents(value: unknown): Cents {
  assertCents(value);
  if (value <= 0) {
    throw new RangeError('O valor deve ser maior que zero.');
  }
  return value;
}

export function requireNonNegativeCents(value: unknown): Cents {
  assertCents(value);
  if (value < 0) {
    throw new RangeError('O valor não pode ser negativo.');
  }
  return value === 0 ? 0 : value;
}

/** Accepts Brazilian decimal notation, with optional R$ and leading minus sign. */
export function parseBRL(input: string): Cents {
  const match = /^(-)?(?:R\$[ \u00a0]*)?(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(
    input.trim(),
  );
  const whole = match?.[2];
  if (!match || whole === undefined) {
    throw new RangeError('Informe um valor em reais válido, com até duas casas decimais.');
  }
  const fraction = (match[3] ?? '').padEnd(2, '0');
  const magnitude = Number(whole.replace(/\./g, '') + fraction);
  assertCents(magnitude);
  return match[1] && magnitude !== 0 ? -magnitude : magnitude;
}

/** Formats cents without converting to a floating-point amount in reais. */
export function formatBRL(value: Cents): string {
  assertCents(value);
  const digits = Math.abs(value).toString().padStart(3, '0');
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${value < 0 ? '-' : ''}R$ ${whole},${digits.slice(-2)}`;
}

export function addCents(left: Cents, right: Cents): Cents {
  assertCents(left);
  assertCents(right);
  const result = left + right;
  assertCents(result);
  return result === 0 ? 0 : result;
}

export function subtractCents(left: Cents, right: Cents): Cents {
  assertCents(left);
  assertCents(right);
  return addCents(left, -right);
}

/** Rejects an unsafe intermediate total instead of silently losing cents. */
export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce(addCents, 0);
}

// Digital banks shift one cent per digit. Never truncate an oversized paste.
export function maskBalance(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return text.startsWith('-') ? '-' : '';
  const padded = digits.padStart(3, '0');
  return (
    (text.trim().startsWith('-') ? '-' : '') +
    padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.') +
    ',' +
    padded.slice(-2)
  );
}
