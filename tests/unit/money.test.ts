import {
  maskBalance,
  MAX_CENTS,
  addCents,
  assertCents,
  formatBRL,
  isCents,
  parseBRL,
  requireNonNegativeCents,
  requirePositiveCents,
  subtractCents,
  sumCents,
} from '../../src/core/money/money';

describe('Representação monetária', () => {
  it('aceita somente números inteiros seguros', () => {
    for (const value of [0, -1, 1290, MAX_CENTS, -MAX_CENTS]) {
      expect(isCents(value)).toBe(true);
      expect(() => assertCents(value)).not.toThrow();
    }
    for (const value of [1.5, NaN, Infinity, -Infinity, MAX_CENTS + 1, '100', null, undefined]) {
      expect(isCents(value)).toBe(false);
      expect(() => assertCents(value)).toThrow(RangeError);
    }
  });

  it('converte os valores exigidos no padrão brasileiro', () => {
    expect(parseBRL('10,00')).toBe(1000);
    expect(parseBRL('12,90')).toBe(1290);
    expect(parseBRL('R$ 1.000,00')).toBe(100000);
    expect(parseBRL('0,01')).toBe(1);
    expect(parseBRL('10')).toBe(1000);
    expect(parseBRL('10,5')).toBe(1050);
    expect(parseBRL('  R$ 2.345.678,09  ')).toBe(234567809);
    expect(parseBRL('R$\u00a01,00')).toBe(100);
  });

  it('preserva valores negativos e normaliza zero', () => {
    expect(parseBRL('-R$ 1.234,56')).toBe(-123456);
    expect(parseBRL('-0,00')).toBe(0);
    expect(formatBRL(-123456)).toBe('-R$ 1.234,56');
    expect(formatBRL(-0)).toBe('R$ 0,00');
  });

  it('rejeita entradas ambíguas, incompletas ou com precisão excessiva', () => {
    for (const input of [
      '',
      'R$',
      '1,',
      ',5',
      '10,999',
      '12.90',
      '1.00,00',
      '1,234.56',
      '1e3',
      'NaN',
      'Infinity',
      '+10',
      '1 000',
      '--1',
      '1.2345',
    ]) {
      expect(() => parseBRL(input)).toThrow(RangeError);
    }
  });

  it('formata centavos sem arredondamento em reais', () => {
    expect(formatBRL(100000)).toBe('R$ 1.000,00');
    expect(formatBRL(15050)).toBe('R$ 150,50');
    expect(formatBRL(0)).toBe('R$ 0,00');
    expect(formatBRL(1)).toBe('R$ 0,01');
    expect(formatBRL(100001)).toBe('R$ 1.000,01');
    expect(() => formatBRL(0.5)).toThrow(RangeError);
  });

  it('preserva exatamente o limite seguro de centavos', () => {
    const max = 'R$ 90.071.992.547.409,91';
    expect(formatBRL(MAX_CENTS)).toBe(max);
    expect(parseBRL(max)).toBe(MAX_CENTS);
    expect(parseBRL(`-${max}`)).toBe(-MAX_CENTS);
    expect(() => parseBRL('90.071.992.547.409,92')).toThrow(RangeError);
    expect(() => parseBRL('-90.071.992.547.409,92')).toThrow(RangeError);
  });

  it('valida a exigência de valor estritamente positivo', () => {
    expect(requirePositiveCents(1)).toBe(1);
    for (const value of [0, -1, 0.5, '1']) {
      expect(() => requirePositiveCents(value)).toThrow(RangeError);
    }
  });

  it('valida a exigência de valor não negativo', () => {
    expect(requireNonNegativeCents(0)).toBe(0);
    expect(requireNonNegativeCents(-0)).toBe(0);
    expect(requireNonNegativeCents(100)).toBe(100);
    expect(() => requireNonNegativeCents(-1)).toThrow(RangeError);
    expect(() => requireNonNegativeCents(NaN)).toThrow(RangeError);
  });

  it('soma e subtrai centavos com precisão', () => {
    expect(addCents(parseBRL('0,10'), parseBRL('0,20'))).toBe(30);
    expect(addCents(-100, 30)).toBe(-70);
    expect(subtractCents(100, 200)).toBe(-100);
    expect(subtractCents(100, -25)).toBe(125);
    expect(sumCents([300000, 20000, 50000])).toBe(370000);
    expect(sumCents([])).toBe(0);
    expect(addCents(-0, -0)).toBe(0);
  });

  it('bloqueia operandos inválidos e resultados inseguros', () => {
    expect(() => addCents(0.5, 1)).toThrow(RangeError);
    expect(() => addCents(1, Infinity)).toThrow(RangeError);
    expect(() => addCents(MAX_CENTS, 1)).toThrow(RangeError);
    expect(() => subtractCents(-MAX_CENTS, 1)).toThrow(RangeError);
    expect(() => subtractCents(100, 0.5)).toThrow(RangeError);
    expect(() => sumCents([MAX_CENTS, 1, -1])).toThrow(RangeError);
    expect(() => sumCents([100, NaN])).toThrow(RangeError);
  });

  it('permite converter valores inteiros para texto e retornar sem perda', () => {
    for (const value of [0, 1, -1, 99, 100, -12345678, 123456789, MAX_CENTS, -MAX_CENTS]) {
      expect(parseBRL(formatBRL(value))).toBe(value);
    }
  });
});

describe('C39 máscara bancária do saldo', () => {
  it('formata dígitos, permite apagar e não arredonda valores acima do limite', () => {
    expect(maskBalance('0,001')).toBe('0,01');
    expect(maskBalance('1.234,5')).toBe('123,45');
    expect(maskBalance('-R$ 1.234,56')).toBe('-1.234,56');
    expect(maskBalance('')).toBe('');
    expect(parseBRL(maskBalance(String(MAX_CENTS)))).toBe(MAX_CENTS);
    expect(() => parseBRL(maskBalance('9007199254740992'))).toThrow();
  });
});
