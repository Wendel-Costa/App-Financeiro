import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { todayLocal } from '../../../core/dates/dates';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import { CategoryRepository } from '../../categories/infrastructure/category-repository';
import { CreditCardRepository } from '../../credit-cards/infrastructure/credit-card-repository';
import { CreditLimitRepository } from '../../credit-cards/infrastructure/credit-limit-repository';
import { CycleRuleRepository } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { CreditInvoiceRepository } from '../infrastructure/credit-invoice-repository';
import { InvoicePaymentRepository } from '../infrastructure/invoice-payment-repository';

function repositories(session: ReturnType<typeof useDatabase>) {
  return {
    cards: new CreditCardRepository(session),
    accounts: new AccountRepository(session),
    categories: new CategoryRepository(session),
    limits: new CreditLimitRepository(session),
    rules: new CycleRuleRepository(session),
    invoices: new CreditInvoiceRepository(session),
    payments: new InvoicePaymentRepository(session),
  };
}
type Sources = ReturnType<typeof repositories>;

export async function readOverview(sources: Sources, today: string) {
  const [cards, accounts, limits, invoices, rules, cash] = await Promise.all([
    sources.cards.list(true),
    sources.accounts.list(true),
    sources.limits.list(),
    sources.invoices.summaries(),
    sources.rules.list(),
    sources.payments.cashAfterPayments(today).catch(() => null),
  ]);
  return { cards, accounts, limits, invoices, rules, cash, today };
}
export async function readDetails(sources: Sources, today: string, id: string) {
  if (!id) throw new Error('Fatura não encontrada.');
  const invoice = await sources.invoices.details(id);
  const [card, accounts, categories, rules] = await Promise.all([
    sources.cards.get(invoice.cardId),
    sources.accounts.list(true),
    sources.categories.list(true),
    sources.rules.list(),
  ]);
  return { invoice, card, accounts, categories, rules, today };
}

// Keep the previous screen mounted on navigation. The request sequence rejects late snapshots.
export function useCreditData<T>(read: (sources: Sources, today: string) => Promise<T>) {
  const session = useDatabase();
  const sources = useMemo(() => repositories(session), [session]);
  const [data, setData] = useState<T | null>(null);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const reload = useRef<(() => void) | null>(null);
  const [version, setVersion] = useState(0);
  const retry = useCallback(() => reload.current?.(), []);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      let date = todayLocal();
      async function load(reconcile: boolean) {
        const request = ++sequence;
        const today = todayLocal();
        date = today;
        let message = '';
        try {
          if (reconcile) {
            try {
              await sources.payments.reconcile(today);
            } catch {
              message = 'Não foi possível verificar os pagamentos automáticos.';
            }
          }
          if (!active || request !== sequence) return;
          const result = await read(sources, today);
          if (active && request === sequence) {
            setData(result);
            setWarning(message);
            setError('');
            setVersion((old) => old + 1);
          }
        } catch (err) {
          if (active && request === sequence) {
            setData(null);
            setError(err instanceof Error ? err.message : 'Não foi possível carregar os dados.');
          }
        }
      }
      reload.current = () => {
        void load(true);
      };
      const unsubscribe = sources.payments.subscribe(() => {
        void load(false);
      });
      const refreshDay = () => {
        if (todayLocal() !== date) void load(true);
      };
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshDay();
      });
      const timer = setInterval(refreshDay, 60000);
      void load(true);
      return () => {
        active = false;
        reload.current = null;
        unsubscribe();
        subscription.remove();
        clearInterval(timer);
      };
    }, [sources, read]),
  );
  return { data, error, warning, retry, payments: sources.payments, version };
}
