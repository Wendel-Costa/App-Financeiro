import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import { formatBRL } from '../../../core/money/money';
import { AppText } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { SelectMenu } from '../../../shared/components/SelectMenu';
import { colors, spacing } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { parseExpenseDate } from '../../expenses/domain/expense-form';
import { DateField } from '../../expenses/presentation/ExpenseForm';
import type { InvoiceSummary } from '../domain/credit-cycle';
import { PAYMENT_ACTIONS, type PaymentEvent } from '../domain/invoice-payment';
import type { InvoicePaymentRepository } from '../infrastructure/invoice-payment-repository';

type Props = {
  repo: Pick<InvoicePaymentRepository, 'history' | 'pay' | 'correct' | 'undo'>;
  invoice: InvoiceSummary;
  accounts: Account[];
  defaultAccountId?: string;
};

export function InvoicePaymentPanel({ repo, invoice, accounts, defaultAccountId }: Props) {
  const [events, setEvents] = useState<PaymentEvent[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [date, setDate] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const current = events?.[0];
  const paid = invoice.paidOn !== null;
  const options = accounts.filter((a) => !a.archived);
  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'Conta indisponível';

  useEffect(() => {
    let active = true;
    void repo
      .history(invoice.id)
      .then((rows) => {
        if (active) setEvents(rows);
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar o pagamento. Reabra a fatura.');
      });
    return () => {
      active = false;
    };
  }, [repo, invoice.id]);
  function start() {
    const id = paid ? current?.accountId : defaultAccountId;
    setDate(formatDateBR(invoice.paidOn ?? todayLocal()));
    setSelected(options.find((a) => a.id === id)?.id ?? null);
    setExpanded(false);
    setShowHistory(false);
    setError('');
    setEditing(true);
  }
  async function submit(undo = false) {
    if (lock.current || !events) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (undo && current) {
        await repo.undo(invoice.id, current.id);
      } else {
        if (!selected) throw new Error('Selecione a conta de pagamento.');
        const input = {
          invoiceId: invoice.id,
          accountId: selected,
          effectiveOn: parseExpenseDate(date),
          expectedCents: invoice.totalCents,
          previousId: current?.id ?? null,
        };
        if (paid) await repo.correct(input, todayLocal());
        else await repo.pay(input, todayLocal());
      }
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar o pagamento.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function confirmUndo() {
    Alert.alert(
      'Desfazer pagamento?',
      'A fatura voltará a consumir limite e ficará pendente até o registro manual.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desfazer',
          style: 'destructive',
          onPress: () => {
            void submit(true);
          },
        },
      ],
    );
  }
  const unchanged =
    paid &&
    current?.accountId === selected &&
    date === formatDateBR(invoice.paidOn ?? todayLocal());
  return (
    <View style={styles.panel}>
      {paid && current ? (
        <AppText variant="caption" tone="secondary">
          {PAYMENT_ACTIONS[current.action]} · {formatDateBR(current.effectiveOn)} ·{' '}
          {name(current.accountId)}
        </AppText>
      ) : null}
      {!paid && current?.action === 'undo' ? (
        <AppText variant="caption" tone="secondary">
          Aguardando registro manual
        </AppText>
      ) : null}
      {paid && events && !current ? (
        <AppText variant="caption" tone="secondary">
          Paga em {formatDateBR(invoice.paidOn ?? todayLocal())}
        </AppText>
      ) : null}
      {editing ? (
        <>
          <DateField value={date} onChange={setDate} busy={busy} />
          <SelectMenu
            label="Conta de pagamento"
            display={selected ? name(selected) : 'Selecionar'}
            value={selected}
            options={options.map(({ id, name }) => ({ id, name }))}
            expanded={expanded}
            disabled={busy}
            onToggle={() => setExpanded((old) => !old)}
            onSelect={(id) => {
              setSelected(id);
              setExpanded(false);
            }}
          />
          {!options.length ? <AppText tone="error">Ative ou cadastre uma conta.</AppText> : null}
          {!paid && todayLocal() < invoice.endExclusive ? (
            <AppText variant="caption" tone="secondary">
              Fatura aberta. Ao quitar, novas compras neste período exigirão desfazer o pagamento.
            </AppText>
          ) : null}
          <AppText variant="caption" tone="secondary">
            Registro no app, sem transferência bancária.
          </AppText>
          <View style={styles.row}>
            <CompactAction
              title="Salvar"
              filled
              accent
              disabled={busy || unchanged || !selected}
              onPress={() => {
                void submit();
              }}
            />
            <CompactAction
              title="Cancelar"
              filled
              disabled={busy}
              onPress={() => {
                setEditing(false);
                setError('');
              }}
            />
          </View>
        </>
      ) : events ? (
        <View style={styles.row}>
          {!paid ? (
            <CompactAction title="Registrar pagamento" accent disabled={busy} onPress={start} />
          ) : current ? (
            <>
              <CompactAction title="Corrigir" disabled={busy} onPress={start} />
              <CompactAction title="Desfazer" disabled={busy} onPress={confirmUndo} />
            </>
          ) : null}
          {events.length ? (
            <CompactAction
              title={showHistory ? 'Ocultar histórico' : 'Histórico'}
              disabled={busy}
              onPress={() => setShowHistory((old) => !old)}
            />
          ) : null}
        </View>
      ) : null}
      {showHistory
        ? events?.map((event) => (
            <View key={event.id} style={styles.entry}>
              <AppText variant="label">
                {PAYMENT_ACTIONS[event.action]} · {formatBRL(event.amountCents)}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {formatDateBR(event.effectiveOn)} · {name(event.accountId)}
              </AppText>
              <AppText variant="caption" tone="secondary">
                Registrado em {new Date(event.recordedAt).toLocaleString('pt-BR')}
              </AppText>
            </View>
          ))
        : null}
      {error ? (
        <AppText accessibilityLiveRegion="polite" tone="error">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  panel: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  entry: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingVertical: spacing.xs,
  },
});
