import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { todayLocal } from '../../../core/dates/dates';
import type { Expense } from '../../expenses/domain/expense';
import type { InvestmentRepository } from '../../investments/infrastructure/investment-repository';
import type { ExpenseRepository } from '../../expenses/infrastructure/expense-repository';
import { publishSavedExpenseDate } from '../../expenses/presentation/expense-navigation';
import {
  initialQuickDraft,
  needsQuickForm,
  type ExpenseTemplate,
} from '../domain/expense-template';
import { consumeQuickNotice } from './quick-notice';

export function useQuickActions(
  repo: ExpenseRepository,
  onRefresh: () => void,
  investments: InvestmentRepository,
) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Expense | null>(null);
  const locked = useRef(false);
  const cooldown = useRef<{ id: string; until: number } | null>(null);
  const receiveNotice = useCallback(() => {
    const expense = consumeQuickNotice();
    if (expense) {
      setNotice(expense);
      setError('');
    }
  }, []);
  async function activate(template: ExpenseTemplate) {
    if (
      locked.current ||
      (cooldown.current?.id === template.id && Date.now() < cooldown.current.until)
    )
      return;
    locked.current = true;
    setBusy(true);
    setError('');
    cooldown.current = { id: template.id, until: Date.now() + 900 };
    try {
      if (needsQuickForm(template)) {
        router.push({ pathname: '/gasto-rapido', params: { id: template.id } });
      } else {
        const today = todayLocal();
        const expense = await repo.createFromTemplate(
          template.id,
          initialQuickDraft(template, today),
          today,
        );
        // A second tap immediately after the first completed is also ignored.
        cooldown.current = { id: template.id, until: Date.now() + 900 };
        setNotice(expense);
        if (expense.paymentMethod !== 'credit') publishSavedExpenseDate(expense.date);
        onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar o gasto rápido.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function undo() {
    if (!notice || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      if (notice.kind === 'investment')
        await investments.cancelContribution(notice.id, notice.updatedAt);
      else await repo.cancel(notice.id);
      setNotice(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível desfazer o gasto.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return { busy, error, notice, receiveNotice, activate, undo, dismiss: () => setNotice(null) };
}
