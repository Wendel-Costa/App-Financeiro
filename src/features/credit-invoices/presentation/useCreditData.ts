import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import {
  automationFailure,
  getAutomationService,
} from '../../automations/infrastructure/financial-automation-service';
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
  const automation = useMemo(() => getAutomationService(session), [session]);
  const sources = useMemo(() => repositories(session), [session]);
  const [data, setData] = useState<T | null>(null);
  const lastData = useRef<string | null>(null);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const reload = useRef<(() => void) | null>(null);
  const [version, setVersion] = useState(0);
  const retry = useCallback(() => reload.current?.(), []);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let sequence = 0;
      let forceRefresh = false;
      async function load(reconcile: boolean, force = false) {
        forceRefresh ||= force;
        const request = ++sequence;
        const today = todayLocal();
        try {
          const report = reconcile ? await automation.reconcile(today) : automation.latest;
          const message = automationFailure(report);
          if (!active || request !== sequence) return;
          const result = await read(sources, today);
          if (active && request === sequence) {
            // Periodic reconciliations with no changes must not remount a
            // payment form or discard an in-progress correction.
            const fingerprint = JSON.stringify(result);
            if (forceRefresh || lastData.current !== fingerprint) {
              forceRefresh = false;
              lastData.current = fingerprint;
              setData(result);
              setVersion((old) => old + 1);
            }
            setWarning(message);
            setError('');
          }
        } catch (err) {
          if (active && request === sequence) {
            lastData.current = null;
            setData(null);
            setError(err instanceof Error ? err.message : 'Não foi possível carregar os dados.');
          }
        }
      }
      reload.current = () => {
        void load(true, true);
      };
      const unsubscribe = sources.payments.subscribe(() => {
        void load(false, true);
      });
      const unsubscribeAutomation = automation.subscribe(() => {
        void load(false);
      });
      void load(true);
      return () => {
        active = false;
        reload.current = null;
        unsubscribe();
        unsubscribeAutomation();
      };
    }, [sources, read, automation]),
  );
  return { data, error, warning, retry, payments: sources.payments, version };
}
