import { normalizeCategoryName } from '../../src/features/categories/domain/category';

describe('Nome de categoria', () => {
  it('remove espaços excedentes e normaliza a chave', () => {
    expect(normalizeCategoryName('  Ensino   Superior ')).toEqual({
      name: 'Ensino Superior',
      key: 'ensino superior',
    });
  });
  it('normaliza acentos Unicode sem remover os acentos', () => {
    expect(normalizeCategoryName('SAU\u0301DE')).toEqual({ name: 'SAÚDE', key: 'saúde' });
  });
  it('rejeita nome vazio', () => {
    expect(() => normalizeCategoryName('   ')).toThrow();
  });
  it('rejeita nome com mais de 80 caracteres', () => {
    expect(() => normalizeCategoryName('a'.repeat(81))).toThrow();
  });
  it('rejeita caracteres de controle', () => {
    expect(() => normalizeCategoryName('a\u0000b')).toThrow();
  });
});
