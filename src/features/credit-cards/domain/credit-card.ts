import { formatBRL, parseBRL, requireNonNegativeCents } from '../../../core/money/money';

export type CreditCardInput = {
  name: string;
  accountId: string;
  paymentAccountId: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  closingInclusive: boolean;
  autoPay: boolean;
  color: string | null;
};
export type CreditCard = CreditCardInput & {
  id: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};
export type CreditCardDraft = Omit<
  CreditCardInput,
  'accountId' | 'paymentAccountId' | 'limitCents' | 'closingDay' | 'dueDay'
> & {
  accountId: string | null;
  paymentAccountId: string | null;
  limit: string;
  closingDay: string;
  dueDay: string;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CARD_COLORS = [
  { color: null, label: 'Sem cor' },
  { color: '#347A53', label: 'Verde' },
  { color: '#42668A', label: 'Azul' },
  { color: '#785F91', label: 'Roxo' },
  { color: '#454B50', label: 'Grafite' },
] as const;

export function cardNameKey(name: string): string {
  return name.toLowerCase().normalize('NFC');
}
export function validateCreditCard(input: CreditCardInput): CreditCardInput {
  const name = input.name.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!name || [...name].length > 80 || /\p{Cc}/u.test(name)) {
    throw new Error('Informe um nome válido de até 80 caracteres.');
  }
  if (!UUID.test(input.accountId)) throw new Error('Selecione a conta vinculada.');
  if (!UUID.test(input.paymentAccountId)) throw new Error('Selecione a conta de pagamento.');
  const limitCents = requireNonNegativeCents(input.limitCents);
  for (const [day, label] of [
    [input.closingDay, 'fechamento'],
    [input.dueDay, 'vencimento'],
  ] as const) {
    if (!Number.isInteger(day) || day < 1 || day > 31)
      throw new Error('Informe um dia de ' + label + ' entre 1 e 31.');
  }
  if (typeof input.closingInclusive !== 'boolean' || typeof input.autoPay !== 'boolean')
    throw new Error('Configuração inválida.');
  if (input.color !== null && !/^#[0-9a-f]{6}$/i.test(input.color))
    throw new Error('Cor inválida.');
  return { ...input, name, limitCents, color: input.color?.toUpperCase() ?? null };
}
export function newCardDraft(): CreditCardDraft {
  return {
    name: '',
    accountId: null,
    paymentAccountId: null,
    limit: '',
    closingDay: '',
    dueDay: '',
    closingInclusive: true,
    autoPay: false,
    color: null,
  };
}
export function cardDraftFromCard(card: CreditCardInput): CreditCardDraft {
  return {
    name: card.name,
    accountId: card.accountId,
    paymentAccountId: card.paymentAccountId,
    limit: formatBRL(card.limitCents).replace('R$ ', ''),
    closingDay: String(card.closingDay),
    dueDay: String(card.dueDay),
    closingInclusive: card.closingInclusive,
    autoPay: card.autoPay,
    color: card.color,
  };
}
export function cardFromDraft(draft: CreditCardDraft): CreditCardInput {
  if (!/^\d{1,2}$/.test(draft.closingDay)) throw new Error('Informe o dia de fechamento.');
  if (!/^\d{1,2}$/.test(draft.dueDay)) throw new Error('Informe o dia de vencimento.');
  return validateCreditCard({
    name: draft.name,
    accountId: draft.accountId ?? '',
    paymentAccountId: draft.paymentAccountId ?? '',
    limitCents: parseBRL(draft.limit),
    closingDay: Number(draft.closingDay),
    dueDay: Number(draft.dueDay),
    closingInclusive: draft.closingInclusive,
    autoPay: draft.autoPay,
    color: draft.color,
  });
}
