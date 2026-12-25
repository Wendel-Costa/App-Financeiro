import {
  attributeCarryoverReserves,
  calculateCycleCarryover,
} from '../../src/core/money/cycle-carryover';

describe('Transporte de saldo entre ciclos', () => {
  it('consome saldo positivo anterior antes dos novos recebimentos', () => {
    const result = calculateCycleCarryover(
      { kind: 'carryover', amountCents: 50000 },
      300000,
      30000,
    );
    expect(result).toMatchObject({
      previousBalanceCents: 50000,
      startingCashCents: 50000,
      priorSurplusUsedCents: 30000,
      priorSurplusRemainingCents: 20000,
      cashChangeCents: 270000,
      closingCashCents: 320000,
    });
    expect(attributeCarryoverReserves(result, 10000)).toEqual({
      reservedFromPriorSurplusCents: 10000,
      priorSurplusAvailableCents: 10000,
    });
  });
  it('limita o consumo e a reserva ao saldo anterior restante', () => {
    const result = calculateCycleCarryover(
      { kind: 'carryover', amountCents: 50000 },
      300000,
      70000,
    );
    expect(result.priorSurplusUsedCents).toBe(50000);
    expect(result.priorSurplusRemainingCents).toBe(0);
    expect(attributeCarryoverReserves(result, 10000).reservedFromPriorSurplusCents).toBe(0);
    expect(result.closingCashCents).toBe(280000);
  });
  it('carrega déficit e abate primeiro os recebimentos efetivos', () => {
    const result = calculateCycleCarryover(
      { kind: 'carryover', amountCents: -50000 },
      20000,
      10000,
    );
    expect(result).toMatchObject({
      priorDeficitCents: 50000,
      priorDeficitCoveredCents: 20000,
      priorDeficitRemainingCents: 30000,
      closingCashCents: -40000,
    });
    const recovered = calculateCycleCarryover(
      { kind: 'carryover', amountCents: result.closingCashCents! },
      50000,
      0,
    );
    expect(recovered.priorDeficitRemainingCents).toBe(0);
    expect(recovered.closingCashCents).toBe(10000);
  });
  it('separa saldo inicial e transporte, inclusive zero conhecido', () => {
    expect(calculateCycleCarryover({ kind: 'opening', amountCents: 0 }, 0, 100)).toMatchObject({
      source: 'opening',
      previousBalanceCents: null,
      openingAppliedCents: 0,
      closingCashCents: -100,
      priorSurplusUsedCents: 0,
      priorDeficitCoveredCents: 0,
    });
    expect(calculateCycleCarryover({ kind: 'carryover', amountCents: 0 }, 0, 0)).toMatchObject({
      source: 'carryover',
      previousBalanceCents: 0,
      openingAppliedCents: null,
      closingCashCents: 0,
    });
  });
  it('não converte saldo desconhecido em zero nem inventa consumo anterior', () => {
    const result = calculateCycleCarryover({ kind: 'unknown' }, 30000, 10000);
    expect(result).toMatchObject({
      startingCashCents: null,
      closingCashCents: null,
      cashChangeCents: 20000,
      priorSurplusUsedCents: null,
      priorDeficitCoveredCents: null,
    });
    expect(attributeCarryoverReserves(result, 100)).toEqual({
      reservedFromPriorSurplusCents: null,
      priorSurplusAvailableCents: null,
    });
  });
  it('mantém centavos seguros, rejeita entradas inválidas e excesso', () => {
    expect(() => calculateCycleCarryover({ kind: 'opening', amountCents: 0.5 }, 0, 0)).toThrow();
    expect(() => calculateCycleCarryover({ kind: 'unknown' }, -1, 0)).toThrow();
    expect(() => calculateCycleCarryover({ kind: 'unknown' }, 0, 0.5)).toThrow();
    expect(() =>
      calculateCycleCarryover({ kind: 'carryover', amountCents: Number.MAX_SAFE_INTEGER }, 1, 0),
    ).toThrow();
    expect(() =>
      attributeCarryoverReserves(calculateCycleCarryover({ kind: 'unknown' }, 0, 0), -1),
    ).toThrow();
  });
});
