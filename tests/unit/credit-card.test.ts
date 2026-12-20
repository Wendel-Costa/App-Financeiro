import {
  cardDraftFromCard,
  cardFromDraft,
  newCardDraft,
  validateCreditCard,
  type CreditCardInput,
} from '../../src/features/credit-cards/domain/credit-card';
const accountId = '00000000-0000-4000-8000-000000000001';
const paymentAccountId = '00000000-0000-4000-8000-000000000002';
const input: CreditCardInput = {
  name: 'Cartão',
  accountId,
  paymentAccountId,
  limitCents: 350050,
  closingDay: 31,
  dueDay: 5,
  closingInclusive: true,
  autoPay: false,
  color: null,
};
describe('Cartões de crédito', () => {
  it('normaliza nome e cor sem arredondar limite', () => {
    expect(validateCreditCard({ ...input, name: '  Meu   Cartão ', color: '#42668a' })).toEqual({
      ...input,
      name: 'Meu Cartão',
      color: '#42668A',
    });
    expect(cardFromDraft(cardDraftFromCard(input))).toEqual(input);
    expect(validateCreditCard({ ...input, limitCents: 0 }).limitCents).toBe(0);
  });
  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejeita limite inválido %s', (limitCents) => {
    expect(() => validateCreditCard({ ...input, limitCents })).toThrow();
  });
  it.each([0, 32, 1.5])('rejeita datas inválidas %s', (day) => {
    expect(() => validateCreditCard({ ...input, closingDay: day })).toThrow();
    expect(() => validateCreditCard({ ...input, dueDay: day })).toThrow();
  });
  it('exige nome e contas válidas e rejeita cor inválida', () => {
    expect(() => validateCreditCard({ ...input, name: '' })).toThrow();
    expect(() => validateCreditCard({ ...input, accountId: '' })).toThrow();
    expect(() => validateCreditCard({ ...input, paymentAccountId: '1' })).toThrow();
    expect(() => validateCreditCard({ ...input, color: 'red' })).toThrow();
    expect(() => cardFromDraft(newCardDraft())).toThrow();
  });
});
