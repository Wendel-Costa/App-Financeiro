import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useDatabase } from '../../../core/database/DatabaseProvider';
import { formatDateBR, todayLocal } from '../../../core/dates/dates';
import {
  invoiceStatus,
  INVOICE_STATUS_LABELS,
  type InvoiceSummary,
} from '../../credit-invoices/domain/credit-cycle';
import { CreditInvoiceRepository } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import { formatBRL } from '../../../core/money/money';
import { AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { CompactAction } from '../../../shared/components/CompactAction';
import { colors, radius, spacing, dimensions } from '../../../theme';
import type { Account } from '../../accounts/domain/account';
import { AccountRepository } from '../../accounts/infrastructure/account-repository';
import type { CreditCard } from '../domain/credit-card';
import { CreditCardRepository } from '../infrastructure/credit-card-repository';

export default function CardsScreen({ inTab = false }: { inTab?: boolean }) {
  const session = useDatabase();
  const router = useRouter();
  const repo = useMemo(() => new CreditCardRepository(session), [session]);
  const invoiceRepo = useMemo(() => new CreditInvoiceRepository(session), [session]);
  const accountRepo = useMemo(() => new AccountRepository(session), [session]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingState, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadedRetry, setLoadedRetry] = useState(-1);
  const lock = useRef(false);
  const loading = loadingState || loadedRetry !== retry;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      Promise.all([
        repo.list(true),
        accountRepo.list(true),
        inTab ? invoiceRepo.list() : Promise.resolve([]),
      ])
        .then(([cards, accounts, invoices]) => {
          if (active) {
            setCards(cards);
            setAccounts(accounts);
            setInvoices(invoices);
          }
        })
        .catch((err: unknown) => {
          if (active)
            setError(err instanceof Error ? err.message : 'Não foi possível carregar os cartões.');
        })
        .finally(() => {
          if (active) {
            setLoading(false);
            setLoadedRetry(retry);
          }
        });
      return () => {
        active = false;
      };
    }, [repo, accountRepo, invoiceRepo, inTab, retry]),
  );
  async function change(card: CreditCard) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await repo.setArchived(card.id, !card.archived);
      setCards(await repo.list(true));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o cartão.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function accountName(id: string) {
    const account = accounts.find((a) => a.id === id);
    return account ? account.name + (account.archived ? ' (arquivada)' : '') : 'Conta indisponível';
  }
  function row(card: CreditCard) {
    return (
      <AppCard key={card.id} style={[styles.card, card.archived && styles.archived]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Editar ${card.name}`}
          disabled={busy}
          onPress={() => router.push({ pathname: '/cartao-formulario', params: { id: card.id } })}
          style={({ pressed }) => [styles.row, styles.touch, pressed && styles.pressed]}
        >
          <View style={[styles.icon, { borderColor: card.color ?? colors.border }]}>
            <Ionicons name="card-outline" size={21} color={colors.textSecondary} />
          </View>
          <View style={styles.grow}>
            <AppText variant="label">{card.name}</AppText>
            <AppText variant="caption" tone="secondary">
              {accountName(card.accountId)}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
        <View style={styles.row}>
          <View style={styles.grow}>
            <AppText variant="caption" tone="secondary">
              Limite total
            </AppText>
            <AppText variant="heading">{formatBRL(card.limitCents)}</AppText>
          </View>
          <View>
            <AppText variant="caption" tone="secondary">
              Fecha dia {card.closingDay}
            </AppText>
            <AppText variant="caption" tone="secondary">
              Vence dia {card.dueDay}
            </AppText>
          </View>
        </View>
        <View style={styles.row}>
          <AppText variant="caption" tone="secondary" style={styles.grow}>
            Pagamento: {accountName(card.paymentAccountId)}
          </AppText>
          <CompactAction
            title={card.archived ? 'Reativar' : 'Arquivar'}
            accessibilityLabel={`${card.archived ? 'Reativar' : 'Arquivar'} ${card.name}`}
            disabled={busy}
            onPress={() => {
              if (card.archived) {
                void change(card);
                return;
              }
              Alert.alert('Arquivar cartão?', card.name, [
                { text: 'Cancelar', style: 'cancel' },
                {
                  text: 'Arquivar',
                  onPress: () => {
                    void change(card);
                  },
                },
              ]);
            }}
          />
        </View>
      </AppCard>
    );
  }
  function invoiceRow(invoice: InvoiceSummary) {
    const name = cards.find((card) => card.id === invoice.cardId)?.name ?? 'Cartão indisponível';
    const status = invoiceStatus(invoice, todayLocal());
    return (
      <AppCard key={invoice.id} style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Fatura ${name} ${formatDateBR(invoice.closingDate)}`}
          accessibilityState={{ expanded: expandedId === invoice.id }}
          onPress={() => setExpandedId((old) => (old === invoice.id ? null : invoice.id))}
          style={({ pressed }) => [styles.row, styles.touch, pressed && styles.pressed]}
        >
          <View style={styles.grow}>
            <AppText variant="label">{name}</AppText>
            <AppText variant="caption" tone="secondary">
              Vence {formatDateBR(invoice.dueDate)}
            </AppText>
          </View>
          <View>
            <AppText variant="label">{formatBRL(invoice.totalCents)}</AppText>
            <AppText variant="caption" tone={status === 'overdue' ? 'error' : 'secondary'}>
              {INVOICE_STATUS_LABELS[status]}
            </AppText>
          </View>
          <Ionicons
            name={expandedId === invoice.id ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>
        {expandedId === invoice.id ? (
          <>
            <AppText variant="caption" tone="secondary">
              Fechamento: {formatDateBR(invoice.closingDate)}
            </AppText>
            {invoice.purchases.map((purchase) => (
              <Pressable
                key={purchase.id}
                accessibilityRole="button"
                accessibilityLabel={`Detalhes de ${purchase.name}`}
                onPress={() =>
                  router.push({ pathname: '/gasto-detalhes', params: { id: purchase.id } })
                }
                style={({ pressed }) => [styles.purchase, styles.row, pressed && styles.pressed]}
              >
                <View style={styles.grow}>
                  <AppText>{purchase.name}</AppText>
                  <AppText variant="caption" tone="secondary">
                    {formatDateBR(purchase.date)}
                  </AppText>
                </View>
                <AppText variant="label">{formatBRL(purchase.amountCents)}</AppText>
              </Pressable>
            ))}
          </>
        ) : null}
      </AppCard>
    );
  }
  const active = cards.filter((c) => !c.archived);
  const archived = cards.filter((c) => c.archived);
  return (
    <ScreenContainer includeTopInset={inTab} includeBottomInset={!inTab}>
      <View style={[styles.row, !inTab && styles.end]}>
        {inTab ? (
          <AppText variant="title" style={styles.grow}>
            Crédito
          </AppText>
        ) : null}
        <CompactAction
          title="+ Novo cartão"
          filled
          accent
          disabled={loading || busy}
          onPress={() => router.push('/cartao-formulario')}
        />
      </View>
      {loading ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Carregando cartões" />
      ) : null}
      {error ? (
        <View>
          <AppText tone="error">{error}</AppText>
          <CompactAction title="Tentar novamente" onPress={() => setRetry((n) => n + 1)} />
        </View>
      ) : null}
      {!loading ? (
        <>
          {active.length ? (
            active.map(row)
          ) : (
            <AppText tone="secondary">Nenhum cartão ativo.</AppText>
          )}
          {inTab && cards.length ? (
            <>
              <AppText variant="heading">Faturas</AppText>
              {invoices.length ? (
                invoices.map(invoiceRow)
              ) : (
                <AppText tone="secondary">Nenhuma fatura registrada.</AppText>
              )}
            </>
          ) : null}
          {archived.length ? (
            <>
              <AppText variant="label" tone="secondary">
                Arquivados
              </AppText>
              {archived.map(row)}
            </>
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  end: { justifyContent: 'flex-end' },
  card: { gap: spacing.xs },
  archived: { backgroundColor: colors.secondary },
  touch: { minHeight: dimensions.minimumTouchTarget, borderRadius: radius.md },
  pressed: { backgroundColor: colors.secondary },
  purchase: {
    minHeight: dimensions.minimumTouchTarget,
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
