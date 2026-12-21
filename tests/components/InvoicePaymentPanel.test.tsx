import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { parseFinancialDate, todayLocal } from '../../src/core/dates/dates';
import { resolveCreditCycle } from '../../src/features/credit-invoices/domain/credit-cycle';
import type { PaymentEvent } from '../../src/features/credit-invoices/domain/invoice-payment';
import { InvoicePaymentPanel } from '../../src/features/credit-invoices/presentation/InvoicePaymentPanel';

const accounts = [
  { id: 'main', name: 'Conta principal', archived: false },
  { id: 'other', name: 'Reserva', archived: false },
  { id: 'old', name: 'Antiga', archived: true },
];
const invoice = {
  ...resolveCreditCycle('2026-01-05', { closingDay: 20, dueDay: 25, closingInclusive: true }),
  id: 'invoice',
  cardId: 'card',
  paidOn: null,
  purchases: [],
  totalCents: 2940,
};
const payment: PaymentEvent = {
  id: 1,
  invoiceId: invoice.id,
  action: 'automatic',
  accountId: 'main',
  amountCents: 2940,
  effectiveOn: '2026-01-25',
  cycleStart: '2026-01-20',
  recordedAt: '2026-01-26T10:00:00.000Z',
};
function setup(paid = false) {
  const repo = {
    history: jest.fn().mockResolvedValue(paid ? [payment] : []),
    pay: jest.fn().mockResolvedValue(payment),
    correct: jest.fn().mockResolvedValue(payment),
    undo: jest.fn().mockResolvedValue(payment),
  };
  const open = async () => {
    await render(
      <InvoicePaymentPanel
        repo={repo}
        invoice={{ ...invoice, paidOn: paid ? parseFinancialDate(payment.effectiveOn) : null }}
        accounts={accounts}
        defaultAccountId="main"
      />,
    );
  };
  return { repo, open };
}
async function press(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}
describe('Registro de pagamentos', () => {
  it('abre sob demanda, troca a conta e envia a data efetiva e o total integral', async () => {
    const { repo, open } = setup();
    await open();
    expect(screen.queryByLabelText('Data (DD/MM/AAAA)')).toBeNull();
    await press('Registrar pagamento');
    await fireEvent.changeText(screen.getByLabelText('Data (DD/MM/AAAA)'), '22/01/2026');
    await press('Conta de pagamento');
    expect(screen.queryByText('Antiga')).toBeNull();
    await press('Reserva');
    await press('Salvar');
    expect(repo.pay).toHaveBeenCalledWith(
      {
        invoiceId: 'invoice',
        accountId: 'other',
        expectedCents: 2940,
        effectiveOn: '2026-01-22',
        previousId: null,
      },
      todayLocal(),
    );
  });
  it('mantém o formulário aberto em caso de erro e permite cancelar', async () => {
    const { repo, open } = setup();
    repo.pay.mockRejectedValueOnce(new Error('A fatura mudou.'));
    await open();
    await press('Registrar pagamento');
    await press('Salvar');
    expect(await screen.findByText('A fatura mudou.')).toBeOnTheScreen();
    await press('Cancelar');
    expect(screen.queryByLabelText('Data (DD/MM/AAAA)')).toBeNull();
    expect(repo.pay).toHaveBeenCalledTimes(1);
  });
  it('exibe a origem e o histórico e permite corrigir uma quitação automática', async () => {
    const { repo, open } = setup(true);
    await open();
    await press('Histórico');
    expect(screen.getByText(/Registrado em/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Registrar pagamento' })).toBeNull();
    await press('Corrigir');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Data (DD/MM/AAAA)'), '24/01/2026');
    await press('Salvar');
    expect(repo.correct).toHaveBeenCalledWith(
      expect.objectContaining({ previousId: 1, effectiveOn: '2026-01-24' }),
      todayLocal(),
    );
    expect(repo.pay).not.toHaveBeenCalled();
  });
  it('pede confirmação antes de desfazer uma quitação', async () => {
    const { repo, open } = setup(true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      await open();
      await press('Desfazer');
      expect(repo.undo).not.toHaveBeenCalled();
      await act(async () => {
        alert.mock.calls[0]?.[2]?.find((b) => b.text === 'Desfazer')?.onPress?.();
      });
      await waitFor(() => expect(repo.undo).toHaveBeenCalledWith('invoice', 1));
    } finally {
      alert.mockRestore();
    }
  });
});
