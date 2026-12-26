import type { DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { reconcileSalaryEntries } from '../../income/infrastructure/income-repository';
import { reconcileScheduledPayments } from '../../credit-invoices/infrastructure/invoice-payment-repository';

export type AutomationReport =
  | Readonly<
      { status: 'success'; today: string; salariesCreated: number } & Awaited<
        ReturnType<typeof reconcileScheduledPayments>
      >
    >
  | Readonly<{ status: 'error'; today: string }>;

export function automationFailure(report: AutomationReport | null): string {
  return report?.status === 'error'
    ? 'Não foi possível conferir as automações financeiras. Tente novamente.'
    : '';
}

type Listener = (report: AutomationReport) => void;

/** One coordinator per open SQLite session. No persistent scheduling or cache. */
export class FinancialAutomationService {
  private readonly pending = new Map<string, Promise<AutomationReport>>();
  private readonly listeners = new Set<Listener>();
  private last: AutomationReport | null = null;
  constructor(private readonly session: DatabaseSession) {}

  get latest() {
    return this.last;
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Concurrent requests for the same civil date share the transaction. A fresh
   * request after committing a configuration change cannot reuse an older read. */
  reconcile(today: string, fresh = false): Promise<AutomationReport> {
    const date = parseFinancialDate(today);
    const inflight = this.pending.get(date);
    if (inflight && !fresh) return inflight;
    const transaction = this.session.transaction(async (db) => {
      const salariesCreated = await reconcileSalaryEntries(db, date);
      const payments = await reconcileScheduledPayments(db, date);
      return { status: 'success' as const, today: date, salariesCreated, ...payments };
    });
    const work: Promise<AutomationReport> = transaction
      .then(
        (result) => this.publish(result),
        () => this.publish({ status: 'error', today: date }),
      )
      .finally(() => {
        if (this.pending.get(date) === work) this.pending.delete(date);
      });
    this.pending.set(date, work);
    return work;
  }

  private publish(report: AutomationReport) {
    const previous = this.last;
    this.last = report;
    const changed =
      report.status === 'success' &&
      (report.salariesCreated > 0 ||
        report.created > 0 ||
        report.posted > 0 ||
        report.invoicesPaid > 0 ||
        (report.updated ?? 0) > 0);
    // Repeated successful checks without changes, or identical errors, must
    // never force consumers to reload and lose their screen state.
    if (
      previous &&
      previous.today === report.today &&
      previous.status === report.status &&
      !changed &&
      (report.status === 'error' ||
        (previous.status === 'success' &&
          JSON.stringify(previous.warnings) === JSON.stringify(report.warnings)))
    )
      return report;
    // Observers run only after commit or rollback. A UI failure cannot turn a
    // committed transaction into an apparent database failure.
    for (const listener of [...this.listeners]) {
      try {
        listener(report);
      } catch {
        /* Other observers must still receive the report. */
      }
    }
    return report;
  }
}

const services = new WeakMap<DatabaseSession, FinancialAutomationService>();
export function getAutomationService(session: DatabaseSession) {
  const existing = services.get(session);
  if (existing) return existing;
  const service = new FinancialAutomationService(session);
  services.set(session, service);
  return service;
}
