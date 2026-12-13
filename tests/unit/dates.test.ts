import {
  addDays,
  addMonths,
  compareDates,
  dateInMonth,
  daysBetween,
  daysInMonth,
  formatDateBR,
  getDateParts,
  isFinancialDate,
  isLeapYear,
  makeFinancialDate,
  parseFinancialDate,
  shiftMonth,
  todayLocal,
} from '../../src/core/dates/dates';

describe('Datas financeiras', () => {
  it('reconhece a regra gregoriana de anos bissextos', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(() => isLeapYear(0)).toThrow(RangeError);
  });

  it('identifica corretamente a duração de todos os meses', () => {
    expect(Array.from({ length: 12 }, (_, i) => daysInMonth(2027, i + 1))).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(() => daysInMonth(2027, 13)).toThrow(RangeError);
  });

  it('cria e extrai datas no formato ISO civil', () => {
    expect(makeFinancialDate(2027, 1, 9)).toBe('2027-01-09');
    expect(makeFinancialDate(1, 1, 1)).toBe('0001-01-01');
    expect(parseFinancialDate('2028-02-29')).toBe('2028-02-29');
    expect(getDateParts('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('rejeita datas inexistentes e formatos não canônicos', () => {
    for (const value of [
      '2027-02-29',
      '2027-04-31',
      '2027-00-01',
      '2027-13-01',
      '2027-01-00',
      '0000-01-01',
      '10000-01-01',
      '2027-1-09',
      '09/01/2027',
      '2027-01-09T00:00:00Z',
      '2027-01-09\n',
      '',
    ]) {
      expect(isFinancialDate(value)).toBe(false);
      expect(() => parseFinancialDate(value)).toThrow(RangeError);
    }
    expect(isFinancialDate(null)).toBe(false);
    expect(isFinancialDate(20270109)).toBe(false);
    expect(isFinancialDate('2028-02-29')).toBe(true);
    expect(() => makeFinancialDate(2027, 1, 1.5)).toThrow(RangeError);
  });

  it('formata datas para apresentação no Brasil', () => {
    expect(formatDateBR('2027-01-09')).toBe('09/01/2027');
    expect(() => formatDateBR('2027-02-30')).toThrow(RangeError);
  });

  it('obtém a data local sem transformar o instante em UTC', () => {
    expect(todayLocal(new Date(2027, 0, 9, 23, 59))).toBe('2027-01-09');
    expect(todayLocal(new Date(2027, 0, 9, 0, 1))).toBe('2027-01-09');
    expect(isFinancialDate(todayLocal())).toBe(true);
    expect(() => todayLocal(new Date(NaN))).toThrow(RangeError);
  });

  it('compara datas validadas', () => {
    expect(compareDates('2026-12-31', '2027-01-01')).toBe(-1);
    expect(compareDates('2027-01-01', '2026-12-31')).toBe(1);
    expect(compareDates('2027-01-01', '2027-01-01')).toBe(0);
    expect(() => compareDates('2027-01-01', '2027-02-30')).toThrow(RangeError);
  });

  it('avança e retrocede dias nas fronteiras de meses e anos', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-04-30', 1)).toBe('2027-05-01');
    expect(addDays('0099-12-31', 1)).toBe('0100-01-01');
    expect(addDays('2027-01-01', 0)).toBe('2027-01-01');
  });

  it('calcula diferenças em dias civis sem efeitos de horário de verão', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-03-01', '2027-02-28')).toBe(-1);
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
    expect(daysBetween('2027-01-01', '2027-01-01')).toBe(0);
  });

  it('desloca meses positivos e negativos inclusive na virada do ano', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth(2027, 1, 25)).toEqual({ year: 2029, month: 2 });
    expect(shiftMonth(2027, 1, 0)).toEqual({ year: 2027, month: 1 });
  });

  it('limita a ocorrência ao último dia válido sem alterar a configuração', () => {
    expect(dateInMonth(2027, 4, 31)).toBe('2027-04-30');
    expect(dateInMonth(2027, 2, 30)).toBe('2027-02-28');
    expect(dateInMonth(2027, 2, 31)).toBe('2027-02-28');
    expect(dateInMonth(2028, 2, 31)).toBe('2028-02-29');
    expect(dateInMonth(2027, 3, 31)).toBe('2027-03-31');
    expect(dateInMonth(2027, 3, 20)).toBe('2027-03-20');
    expect(dateInMonth(2027, 3, 1)).toBe('2027-03-01');
  });

  it('permite preservar explicitamente o dia original em recorrências', () => {
    const february = addMonths('2027-01-31', 1, 31);
    expect(february).toBe('2027-02-28');
    expect(addMonths(february, 1, 31)).toBe('2027-03-31');
    expect(addMonths(february, 1)).toBe('2027-03-28');
    expect(addMonths('2028-03-31', -1, 31)).toBe('2028-02-29');
  });

  it('bloqueia deslocamentos e dias configurados inválidos', () => {
    expect(() => addDays('2027-01-01', 0.5)).toThrow(RangeError);
    expect(() => addDays('0001-01-01', -1)).toThrow(RangeError);
    expect(() => addDays('9999-12-31', 1)).toThrow(RangeError);
    expect(() => addDays('2027-01-01', Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    expect(() => shiftMonth(1, 1, -1)).toThrow(RangeError);
    expect(() => shiftMonth(9999, 12, 1)).toThrow(RangeError);
    expect(() => shiftMonth(2027, 1, 1.5)).toThrow(RangeError);
    expect(() => dateInMonth(2027, 1, 0)).toThrow(RangeError);
    expect(() => dateInMonth(2027, 1, 32)).toThrow(RangeError);
  });
});
