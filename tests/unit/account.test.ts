import { normalizeAccountName } from '../../src/features/accounts/domain/account';

describe('Nome de conta', () => {
  it('remove espaços excedentes e normaliza a chave', () => {
    expect(normalizeAccountName('  Ensino   Superior ')).toEqual({
      name: 'Ensino Superior',
      key: 'ensino superior',
    });
  });
  it('normaliza acentos Unicode sem remover os acentos', () => {
    expect(normalizeAccountName('SAU\u0301DE')).toEqual({ name: 'SAÚDE', key: 'saúde' });
  });
  it('rejeita nome vazio', () => {
    expect(() => normalizeAccountName('   ')).toThrow();
  });
  it('rejeita nome com mais de 80 caracteres', () => {
    expect(() => normalizeAccountName('a'.repeat(81))).toThrow();
  });
  it('rejeita caracteres de controle', () => {
    expect(() => normalizeAccountName('a\u0000b')).toThrow();
  });
});
