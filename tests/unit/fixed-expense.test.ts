import {
  planFixedExpenseCharges,
  sameFixedExpense,
  validateFixedExpense,
  type FixedExpenseInput,
  type FixedExpenseRevision,
} from '../../src/features/fixed-expenses/domain/fixed-expense';

const id = '00000000-0000-4000-8000-000000000001';
const input: FixedExpenseInput = {
  name: 'Academia',
  amountCents: 10000,
  categoryId: id,
  paymentMethod: 'pix',
  accountId: id,
  cardId: null,
  billingDay: 31,
  startDate: '2027-01-01',
  endDate: null,
  notes: '',
  autoPay: false,
};
function revision(overrides: Partial<FixedExpenseRevision> = {}): FixedExpenseRevision {
  return {
    ...input,
    id,
    revisionId: 1,
    effectiveFrom: '2027-01-01',
    state: 'active',
    createdAt: '2027-01-01T13:00:00Z',
    recordedAt: '2027-01-01T13:00:00Z',
    ...overrides,
  };
}
const plan = (history: FixedExpenseRevision[], start = '2027-01-01', end = '2027-05-01') =>
  planFixedExpenseCharges(history, start, end);

describe('cadastro de gastos fixos', () => {
  it('normaliza texto e preserva o valor em centavos', () => {
    expect(
      validateFixedExpense({ ...input, name: '  Academia  ', notes: ' plano anual ' }),
    ).toEqual({ ...input, notes: 'plano anual' });
  });

  it.each([
    { amountCents: 0 },
    { amountCents: 100.5 },
    { amountCents: Number.MAX_SAFE_INTEGER + 1 },
    { billingDay: 0 },
    { billingDay: 32 },
    { billingDay: 1.5 },
    { name: ' ' },
    { name: 'a'.repeat(161) },
    { notes: 'a'.repeat(501) },
    { categoryId: '' },
    { accountId: null },
    { cardId: id },
    { startDate: '2027-02-29' },
    { endDate: '2026-12-31' },
    { paymentMethod: 'credit', cardId: id },
    { paymentMethod: 'credit', accountId: null },
    { autoPay: 'true' },
  ] as Partial<FixedExpenseInput>[])('rejeita configuração inválida %p', (patch) => {
    expect(() => validateFixedExpense({ ...input, ...patch })).toThrow();
  });

  it('aceita dinheiro sem conta e crédito somente com cartão', () => {
    expect(
      validateFixedExpense({ ...input, paymentMethod: 'cash', accountId: null }),
    ).toMatchObject({ accountId: null, cardId: null });
    expect(
      validateFixedExpense({ ...input, paymentMethod: 'credit', accountId: null, cardId: id }),
    ).toMatchObject({ accountId: null, cardId: id });
  });

  it('identifica alterações reais sem considerar espaços externos', () => {
    expect(sameFixedExpense(input, { ...input, name: ' Academia ' })).toBe(true);
    expect(sameFixedExpense(input, { ...input, amountCents: 10100 })).toBe(false);
  });
});

describe('calendário mensal de gastos fixos', () => {
  it('utiliza o último dia em meses curtos sem perder o dia configurado', () => {
    expect(plan([revision()]).map((c) => c.dueDate)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('considera fevereiro bissexto e cruza a mudança de ano', () => {
    expect(plan([revision()], '2027-12-01', '2028-04-01').map((c) => c.dueDate)).toEqual([
      '2027-12-31',
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
    ]);
  });

  it('respeita início e término inclusivos e intervalo de consulta exclusivo', () => {
    const r = revision({ startDate: '2027-01-31', endDate: '2027-03-31' });
    expect(plan([r], '2027-01-31', '2027-03-31').map((c) => c.dueDate)).toEqual([
      '2027-01-31',
      '2027-02-28',
    ]);
    expect(plan([r], '2027-03-31', '2027-05-01').map((c) => c.dueDate)).toEqual(['2027-03-31']);
  });

  it('não cobra antes do início ou depois do término', () => {
    expect(
      plan([revision({ billingDay: 5, startDate: '2027-01-06', endDate: '2027-03-04' })]),
    ).toMatchObject([{ dueDate: '2027-02-05' }]);
  });

  it('preserva valores anteriores à vigência de uma edição', () => {
    const r2 = revision({ revisionId: 2, effectiveFrom: '2027-03-01', amountCents: 12000 });
    expect(plan([revision(), r2]).map((c) => [c.month, c.input.amountCents, c.revisionId])).toEqual(
      [
        ['2027-01', 10000, 1],
        ['2027-02', 10000, 1],
        ['2027-03', 12000, 2],
        ['2027-04', 12000, 2],
      ],
    );
  });

  it('não gera duas cobranças no mês se o vencimento mudar após a primeira', () => {
    const history = [
      revision({ billingDay: 5 }),
      revision({ revisionId: 2, effectiveFrom: '2027-02-10', billingDay: 25 }),
    ];
    expect(plan(history).map((c) => c.dueDate)).toEqual([
      '2027-01-05',
      '2027-02-05',
      '2027-03-25',
      '2027-04-25',
    ]);
    expect(plan(history, '2027-02-10', '2027-03-01')).toEqual([]);
  });

  it('não cria cobrança retroativa ao alterar para dia já passado', () => {
    const changed = revision({ revisionId: 2, effectiveFrom: '2027-02-10', billingDay: 5 });
    expect(plan([revision(), changed]).map((c) => c.dueDate)).toEqual([
      '2027-01-31',
      '2027-03-05',
      '2027-04-05',
    ]);
  });

  it('aplica a revisão mais recente no mesmo dia e admite cobrança no próprio dia', () => {
    const first = revision({ revisionId: 2, effectiveFrom: '2027-02-10', billingDay: 10 });
    const second = revision({ ...first, revisionId: 3, amountCents: 8000 });
    expect(plan([revision(), first, second], '2027-02-01', '2027-03-01')).toMatchObject([
      { dueDate: '2027-02-10', revisionId: 3, input: { amountCents: 8000 } },
    ]);
  });

  it('interrompe e retoma cobranças sem preencher meses inativos', () => {
    const disabled = revision({ revisionId: 2, effectiveFrom: '2027-02-01', state: 'inactive' });
    const resumed = revision({ revisionId: 3, effectiveFrom: '2027-04-01' });
    expect(plan([revision(), disabled, resumed]).map((c) => c.dueDate)).toEqual([
      '2027-01-31',
      '2027-04-30',
    ]);
  });

  it.each(['archived', 'deleted'] as const)(
    'preserva cobranças anteriores ao estado %s',
    (state) => {
      const changed = revision({ revisionId: 2, effectiveFrom: '2027-02-01', state });
      expect(plan([revision(), changed]).map((c) => c.dueDate)).toEqual(['2027-01-31']);
    },
  );

  it('não inventa cobranças para um histórico vazio e rejeita intervalos inválidos', () => {
    expect(plan([])).toEqual([]);
    expect(() => plan([], '2027-01-01', '2027-01-01')).toThrow();
  });

  it('rejeita histórico fora de ordem, de identidades diferentes ou após exclusão', () => {
    const later = revision({ revisionId: 2, effectiveFrom: '2027-02-01' });
    expect(() => plan([later, revision()])).toThrow();
    expect(() =>
      plan([revision(), { ...later, id: '00000000-0000-4000-8000-000000000002' }]),
    ).toThrow();
    expect(() => plan([revision({ state: 'deleted' }), later])).toThrow();
  });

  it('trata corretamente o último mês suportado sem avançar para o ano 10000', () => {
    expect(plan([revision({ billingDay: 1 })], '9999-12-01', '9999-12-31')).toMatchObject([
      { dueDate: '9999-12-01' },
    ]);
  });
});
