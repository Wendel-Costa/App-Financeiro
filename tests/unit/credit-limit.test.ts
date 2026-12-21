import {
  assertAvailableCredit,
  creditLimit,
  InsufficientCreditError,
} from '../../src/features/credit-cards/domain/credit-limit';

describe('Limite de crédito', () => {
  it('calcula em centavos e aceita a compra que consome exatamente o restante', () => {
    expect(creditLimit('id', 10000, 2500)).toEqual({
      cardId: 'id',
      limitCents: 10000,
      usedCents: 2500,
      availableCents: 7500,
      utilizationPercent: 25,
    });
    expect(() => assertAvailableCredit(10000, 2500, 7500)).not.toThrow();
    expect(() => assertAvailableCredit(10000, 2500, 7501)).toThrow(InsufficientCreditError);
  });
  it('trata limite zero e valor utilizado superior ao limite', () => {
    expect(creditLimit('id', 0, 0).utilizationPercent).toBeNull();
    expect(creditLimit('id', 100, 200).availableCents).toBe(0);
    expect(() => assertAvailableCredit(0, 0, 1)).toThrow(/Limite insuficiente/);
    expect(() => creditLimit('id', -1, 0)).toThrow();
    expect(() => creditLimit('id', 100, 1.5)).toThrow();
  });
});
