import type {
  AppView,
  AutomationSettings,
  Budget,
  Category,
  CreditCard,
  CurrencyCode,
  DueAlertItem,
  InvoicePayment,
  Loan,
  Transaction,
} from '../types/finance';
import {
  addMonthsToDate,
  computeBudgetProgress,
  formatCurrency,
  getEffectiveMonth,
  getTodayISO,
  roundMoney,
} from './format';

const SW_URL = '/sw.js';
const NOTIFIED_KEY = 'fluxxo_notified_alerts_v2';
const SNOOZED_KEY = 'fluxxo_snoozed_alerts_v1';

let swRegistration: ServiceWorkerRegistration | null = null;

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register(SW_URL, { scope: '/' });
    swRegistration = reg;
    return reg;
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
    return null;
  }
}

export async function requestOSNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      await registerServiceWorker();
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function showDeviceNotification(options: {
  title: string;
  body: string;
  tag: string;
  targetView?: AppView;
  alertId?: string;
  renotify?: boolean;
  requireInteraction?: boolean;
}): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const targetView = options.targetView || 'notifications';

  try {
    const reg = swRegistration || (await navigator.serviceWorker?.getRegistration('/')) || null;
    if (reg) {
      if (reg.active) {
        reg.active.postMessage({
          type: 'SHOW_NOTIFICATION',
          title: options.title,
          body: options.body,
          tag: options.tag,
          targetView,
          alertId: options.alertId || '',
          renotify: options.renotify,
          requireInteraction: options.requireInteraction,
        });
        return true;
      }
      if ('showNotification' in reg) {
        await reg.showNotification(options.title, {
          body: options.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: options.tag,
          data: {
            targetView,
            alertId: options.alertId || '',
            url: `/?view=${encodeURIComponent(targetView)}`,
          },
        });
        return true;
      }
    }
  } catch (err) {
    console.warn('SW showNotification failed, falling back:', err);
  }

  try {
    const n = new Notification(options.title, {
      body: options.body,
      icon: '/pwa-192x192.png',
      tag: options.tag,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

function diffDaysFromToday(dateStr: string, todayStr: string): number {
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [dy, dm, dd] = dateStr.split('-').map(Number);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const dueMs = Date.UTC(dy, dm - 1, dd);
  return Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
}

function buildMonthDueDate(monthKey: string, dueDay: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  const clampedDay = Math.min(Math.max(1, dueDay), lastDay);
  return `${yStr}-${mStr}-${String(clampedDay).padStart(2, '0')}`;
}

export function computeDueAlerts(params: {
  transactions: Transaction[];
  cards: CreditCard[];
  invoicePayments: InvoicePayment[];
  loans: Loan[];
  budgets?: Budget[];
  categories?: Category[];
  settings: AutomationSettings;
}): DueAlertItem[] {
  const { transactions, cards, invoicePayments, loans, budgets = [], categories = [], settings } = params;
  if (!settings.dueAlertsEnabled) return [];

  const today = getTodayISO();
  const currentMonth = today.slice(0, 7);
  const windowDays = Math.max(0, Math.min(30, settings.daysBeforeDue));
  const alerts: DueAlertItem[] = [];

  // 1. Pending non-card transactions (overdue or within window)
  for (const tx of transactions) {
    if (tx.status !== 'pending' || tx.cardId || tx.type === 'transfer') continue;
    if (tx.type === 'expense' && !settings.alertExpenses) continue;
    if (tx.type === 'income' && !settings.alertIncome) continue;

    const days = diffDaysFromToday(tx.date, today);
    if (days <= windowDays && days >= -30) {
      alerts.push({
        id: `tx_${tx.id}`,
        kind: tx.type === 'income' ? 'income' : 'expense',
        title: tx.description,
        subtitle:
          days < 0
            ? `${tx.type === 'income' ? 'Recebimento' : 'Conta'} em atraso (${Math.abs(days)}d)`
            : days === 0
              ? 'Vence hoje'
              : `Vence em ${days} dia${days > 1 ? 's' : ''}`,
        amount: tx.amount,
        dueDate: tx.date,
        daysUntilDue: days,
        targetView: 'transactions',
        transactionId: tx.id,
      });
    }
  }

  // 2. Unpaid (or partially paid with new charges) Credit Card Invoices
  if (settings.alertCards) {
    const activeCards = cards.filter((c) => !c.archived);
    const monthsToCheck = new Set<string>([currentMonth]);
    const [cy, cm] = currentMonth.split('-').map(Number);
    const prevDate = new Date(cy, cm - 2, 1);
    const nextDate = new Date(cy, cm, 1);
    monthsToCheck.add(`${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`);
    monthsToCheck.add(`${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`);

    for (const card of activeCards) {
      for (const monthKey of monthsToCheck) {
        const payment = invoicePayments.find((p) => p.cardId === card.id && p.month === monthKey);
        const invTxs = transactions.filter(
          (t) => t.cardId === card.id && (t.invoiceMonth || t.date.slice(0, 7)) === monthKey,
        );
        const invTotal = roundMoney(
          Math.max(
            0,
            invTxs.reduce((acc, t) => acc + (t.type === 'income' ? -t.amount : t.amount), 0),
          ),
        );
        if (invTotal <= 0) continue;

        const hasPendingAfterPayment = Boolean(
          payment && (invTxs.some((t) => t.status === 'pending') || invTotal > roundMoney(payment.amount + 0.01)),
        );
        if (payment && !hasPendingAfterPayment) continue;

        const remainingAmount = hasPendingAfterPayment
          ? roundMoney(Math.max(0.01, invTotal - (payment?.amount ?? 0)))
          : invTotal;

        const dueDate = buildMonthDueDate(monthKey, card.dueDay);
        const days = diffDaysFromToday(dueDate, today);
        if (days <= windowDays && days >= -30) {
          alerts.push({
            id: `card_${card.id}_${monthKey}`,
            kind: 'card',
            title: `Fatura ${card.name}`,
            subtitle: hasPendingAfterPayment
              ? 'Novos lançamentos após pagamento'
              : days < 0
                ? `Fatura vencida há ${Math.abs(days)}d`
                : days === 0
                  ? 'Fatura vence hoje'
                  : `Fatura vence em ${days} dia${days > 1 ? 's' : ''}`,
            amount: remainingAmount,
            dueDate,
            daysUntilDue: days,
            targetView: 'cards',
          });
        }
      }
    }
  }

  // 3. Active Loans next unpaid installment
  if (settings.alertLoans) {
    for (const loan of loans) {
      if (loan.archived || loan.paidInstallments >= loan.totalInstallments) continue;
      const nextNum = loan.paidInstallments + 1;
      const dueDate = addMonthsToDate(loan.firstDueDate, loan.paidInstallments);
      const days = diffDaysFromToday(dueDate, today);
      if (days <= windowDays && days >= -30) {
        const isDebt = loan.direction === 'taken';
        alerts.push({
          id: `loan_${loan.id}_${nextNum}`,
          kind: 'loan',
          title: `${loan.name} (${nextNum}/${loan.totalInstallments})`,
          subtitle:
            days < 0
              ? `${isDebt ? 'Parcela' : 'Recebimento'} em atraso (${Math.abs(days)}d)`
              : days === 0
                ? `${isDebt ? 'Parcela' : 'Recebimento'} vence hoje`
                : `${isDebt ? 'Parcela' : 'Recebimento'} em ${days} dia${days > 1 ? 's' : ''}`,
          amount: loan.installmentAmount,
          dueDate,
          daysUntilDue: days,
          targetView: 'loans',
        });
      }
    }
  }

  // 4. Current-month Budget threshold & exceeded alerts
  if (budgets.length > 0 && categories.length > 0) {
    const invoicePaymentTxIds = new Set(invoicePayments.map((p) => p.transactionId).filter(Boolean));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const spentByCat = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || getEffectiveMonth(tx) !== currentMonth) continue;
      if (invoicePaymentTxIds.has(tx.id)) continue;
      if (tx.splits.length > 0) {
        for (const s of tx.splits) {
          spentByCat.set(s.categoryId, roundMoney((spentByCat.get(s.categoryId) ?? 0) + s.amount));
        }
      } else if (tx.categoryId) {
        spentByCat.set(tx.categoryId, roundMoney((spentByCat.get(tx.categoryId) ?? 0) + tx.amount));
      }
    }

    for (const b of budgets) {
      if (b.month !== currentMonth || b.limitAmount <= 0) continue;
      const spent = spentByCat.get(b.categoryId) ?? 0;
      const { pct, over, warn } = computeBudgetProgress(spent, b.limitAmount, b.alertPercent);
      if (over || warn) {
        const catName = catMap.get(b.categoryId) || 'Categoria';
        alerts.push({
          id: `bud_${b.id}_${over ? 'over' : 'warn'}`,
          kind: 'budget',
          title: `Orçamento: ${catName}`,
          subtitle: over
            ? `Limite ultrapassado (${pct}%)`
            : `Atenção: ${pct}% do limite utilizado`,
          amount: spent,
          dueDate: today,
          daysUntilDue: over ? -1 : 0,
          targetView: 'budgets',
          percent: pct,
        });
      }
    }
  }

  return alerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

interface DailyIdSet {
  date: string;
  ids: string[];
}

function readDailySet(storageKey: string, today: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as DailyIdSet;
    if (parsed.date !== today || !Array.isArray(parsed.ids)) return new Set();
    return new Set(parsed.ids);
  } catch {
    return new Set();
  }
}

function writeDailySet(storageKey: string, today: string, ids: Set<string>): void {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ date: today, ids: Array.from(ids).slice(-150) }),
    );
  } catch {
    // ignore storage errors
  }
}

export function getSnoozedAlertIds(): Set<string> {
  return readDailySet(SNOOZED_KEY, getTodayISO());
}

export function saveSnoozedAlertIds(ids: Set<string>): void {
  writeDailySet(SNOOZED_KEY, getTodayISO(), ids);
}

export function clearNotifiedCacheToday(): void {
  try {
    localStorage.removeItem(NOTIFIED_KEY);
  } catch {
    // ignore
  }
}

export async function dispatchPendingDueNotifications(
  alerts: DueAlertItem[],
  currency: CurrencyCode,
  hideBalances: boolean,
  forceResend = false,
): Promise<number> {
  if (!isNotificationSupported() || Notification.permission !== 'granted' || alerts.length === 0) {
    return 0;
  }

  const today = getTodayISO();
  const snoozed = readDailySet(SNOOZED_KEY, today);
  const notified = forceResend ? new Set<string>() : readDailySet(NOTIFIED_KEY, today);
  const fresh = alerts.filter((a) => !snoozed.has(a.id) && !notified.has(a.id));
  if (fresh.length === 0) return 0;

  if (fresh.length <= 2) {
    for (const item of fresh) {
      await showDeviceNotification({
        title: `Fluxxo · ${item.subtitle}`,
        body: `${item.title} — ${formatCurrency(item.amount, currency, hideBalances)}`,
        tag: `fluxxo-due-${item.id}`,
        targetView: item.targetView,
        alertId: item.id,
        renotify: forceResend,
        requireInteraction: item.daysUntilDue < 0,
      });
      notified.add(item.id);
    }
  } else {
    const overdueCount = fresh.filter((a) => a.daysUntilDue < 0 && a.kind !== 'budget').length;
    const budgetCount = fresh.filter((a) => a.kind === 'budget').length;
    const headParts: string[] = [];
    if (overdueCount > 0) headParts.push(`${overdueCount} em atraso`);
    if (budgetCount > 0) headParts.push(`${budgetCount} orçamento(s)`);
    const head =
      headParts.length > 0
        ? `${fresh.length} alertas (${headParts.join(', ')})`
        : `${fresh.length} vencimentos próximos`;
    const first = fresh[0];
    await showDeviceNotification({
      title: `Fluxxo · ${head}`,
      body: `Mais urgente: ${first.title} (${formatCurrency(first.amount, currency, hideBalances)}). Toque para abrir.`,
      tag: `fluxxo-due-summary-${today}`,
      targetView: 'notifications',
      renotify: forceResend,
      requireInteraction: overdueCount > 0,
    });
    for (const item of fresh) {
      notified.add(item.id);
    }
  }

  writeDailySet(NOTIFIED_KEY, today, notified);
  return fresh.length;
}
