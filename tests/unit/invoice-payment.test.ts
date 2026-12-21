import { checkPayment } from '../../src/features/credit-invoices/domain/invoice-payment';

const input = {
  invoiceId: 'id',
  accountId: 'account',
  effectiveOn: '2028-02-29',
  expectedCents: 2700,
  previousId: null,
};
describe('Data e valor da quitação', () => {
  it('aceita o dia da última compra e a data atual, incluindo ano bissexto', () => {
    expect(checkPayment(input, '2028-02-29', '2028-02-29', 2700)).toBe('2028-02-29');
  });
  it('rejeita datas inexistentes, futuras ou anteriores à última compra', () => {
    expect(() =>
      checkPayment({ ...input, effectiveOn: '2027-02-29' }, '2028-03-01', '2027-02-01', 2700),
    ).toThrow();
    expect(() => checkPayment(input, '2028-02-28', '2028-02-10', 2700)).toThrow(/futura/);
    expect(() => checkPayment(input, '2028-03-02', '2028-03-01', 2700)).toThrow(/última compra/);
  });
  it('exige uma conta e o valor integral atualizado', () => {
    expect(() =>
      checkPayment({ ...input, accountId: '' }, '2028-02-29', '2028-02-10', 2700),
    ).toThrow(/conta/);
    expect(() => checkPayment(input, '2028-02-29', '2028-02-10', 2701)).toThrow(/mudou/);
    expect(() =>
      checkPayment({ ...input, expectedCents: 0 }, '2028-02-29', '2028-02-10', 0),
    ).toThrow();
  });
});
