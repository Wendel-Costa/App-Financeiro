export type Category = Readonly<{ id: string; name: string; archived: boolean }>;

export function normalizeCategoryName(input: string): { name: string; key: string } {
  const name = input.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!name || [...name].length > 80) {
    throw new Error('Informe um nome de categoria com 1 a 80 caracteres.');
  }
  if (/\p{Cc}/u.test(name)) {
    throw new Error('O nome contém caracteres inválidos.');
  }
  return { name, key: name.toLowerCase().normalize('NFC') };
}
