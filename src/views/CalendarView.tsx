import { CreditCard as CreditCardIcon, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  getDaysInMonth,
  getFirstWeekdayOfMonth,
  getTodayISO,
  roundMoney,
} from '../lib/format';
import type { Transaction, TransactionType } from '../types/finance';

interface CalendarViewProps {
  onNewTransaction: (opts?: { type?: TransactionType; date?: string }) => void;
  onEditTransaction: (tx: Transaction) => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function CalendarView({ onNewTransaction, onEditTransaction }: CalendarViewProps) {
  const {
    selectedMonth,
    currency,
    hideBalances,
    transactions,
    cards,
    invoicePaymentTxIds,
    getCardInvoiceTransactions,
    getCardInvoiceTotal,
    getCardInvoicePayment,
  } = useFinance();

  const today = getTodayISO();
  const [selectedDay, setSelectedDay] = useState<string>(() =>
    today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`,
  );

  const daysInMonth = getDaysInMonth(selectedMonth);
  const startWeekday = getFirstWeekdayOfMonth(selectedMonth);

  const dayMap = useMemo(() => {
    const map = new Map<
      string,
      {
        income: number;
        expense: number;
        txs: Transaction[];
        dueCards: Array<{ id: string; name: string; amount: number; paid: boolean }>;
      }
    >();

    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      map.set(key, { income: 0, expense: 0, txs: [], dueCards: [] });
    }

    for (const tx of transactions) {
      if (tx.cardId) continue; // Card expenses appear on invoice due day instead of purchase day
      if (!tx.date.startsWith(selectedMonth)) continue;
      const bucket = map.get(tx.date);
      if (!bucket) continue;
      bucket.txs.push(tx);
      if (tx.type === 'income') bucket.income = roundMoney(bucket.income + tx.amount);
      if (tx.type === 'expense' && !invoicePaymentTxIds.has(tx.id)) {
        bucket.expense = roundMoney(bucket.expense + tx.amount);
      }
    }

    for (const card of cards) {
      if (card.archived) continue;
      const invTotal = getCardInvoiceTotal(card.id, selectedMonth);
      if (invTotal <= 0) continue;
      const clampedDay = Math.min(card.dueDay, daysInMonth);
      const key = `${selectedMonth}-${String(clampedDay).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        const payment = getCardInvoicePayment(card.id, selectedMonth);
        const invTxs = getCardInvoiceTransactions(card.id, selectedMonth);
        const paid = Boolean(
          payment &&
            !invTxs.some((t) => t.status === 'pending') &&
            invTotal <= roundMoney(payment.amount + 0.01),
        );
        bucket.dueCards.push({ id: card.id, name: card.name, amount: invTotal, paid });
        bucket.expense = roundMoney(bucket.expense + invTotal);
      }
    }

    return map;
  }, [
    transactions,
    cards,
    selectedMonth,
    daysInMonth,
    invoicePaymentTxIds,
    getCardInvoiceTransactions,
    getCardInvoiceTotal,
    getCardInvoicePayment,
  ]);

  const activeDayKey = selectedDay.startsWith(selectedMonth) ? selectedDay : `${selectedMonth}-01`;
  const activeDayData = dayMap.get(activeDayKey) ?? {
    income: 0,
    expense: 0,
    txs: [],
    dueCards: [],
  };

  const cells: Array<number | null> = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Month calendar grid */}
      <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Toque em um dia para consultar lançamentos e vencimentos
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">+ Receita</span>
            <span className="text-rose-700 dark:text-rose-400 font-medium">- Despesa / Fatura</span>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-2 text-center">
              <span className="hidden sm:inline">{wd}</span>
              <span className="sm:hidden">{wd.slice(0, 1)}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800/80">
          {cells.map((day, idx) => {
            if (day === null) {
              return <div key={`e-${idx}`} className="min-h-[60px] sm:min-h-[96px] bg-slate-50/50 dark:bg-slate-950/40" />;
            }
            const dateKey = `${selectedMonth}-${String(day).padStart(2, '0')}`;
            const data = dayMap.get(dateKey);
            const isToday = dateKey === today;
            const isSelected = dateKey === activeDayKey;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => setSelectedDay(dateKey)}
                className={`min-h-[60px] sm:min-h-[96px] p-1 sm:p-2 text-left flex flex-col justify-between transition-colors cursor-pointer min-w-0 ${
                  isSelected
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-6 h-6 text-[11px] sm:text-xs font-mono tabular-nums rounded-md ${
                    isToday
                      ? 'fluxo-gradient-btn font-semibold'
                      : isSelected
                        ? 'text-emerald-800 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {day}
                </span>
                {/* Desktop numeric indicators */}
                <div className="hidden sm:block space-y-0.5 text-[11px] font-mono tabular-nums leading-tight w-full overflow-hidden">
                  {data && data.income > 0 && (
                    <p className="text-emerald-700 dark:text-emerald-400 truncate">
                      +{hideBalances ? '••' : formatCurrency(data.income, currency).replace(/\s/g, '')}
                    </p>
                  )}
                  {data && data.expense > 0 && (
                    <p className="text-rose-700 dark:text-rose-400 truncate">
                      -{hideBalances ? '••' : formatCurrency(data.expense, currency).replace(/\s/g, '')}
                    </p>
                  )}
                  {data && data.dueCards.length > 0 && (
                    <p className="text-[10px] font-sans text-amber-700 dark:text-amber-400 truncate">
                      Fatura ({data.dueCards.length})
                    </p>
                  )}
                </div>
                {/* Compact mobile indicators */}
                <div className="flex sm:hidden items-center gap-1 pt-1">
                  {data && data.income > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" aria-label="Tem receita" />
                  )}
                  {data && data.expense > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600" aria-label="Tem despesa" />
                  )}
                  {data && data.dueCards.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-label="Vencimento de fatura" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Day detail panel */}
      <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Dia selecionado</p>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {formatDateBR(activeDayKey)}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNewTransaction({ type: 'expense', date: activeDayKey })}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Entradas</p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(activeDayData.income, currency, hideBalances)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Saídas</p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-400">
              {formatCurrency(activeDayData.expense, currency, hideBalances)}
            </p>
          </div>
        </div>

        {activeDayData.dueCards.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Vencimento de faturas
            </p>
            {activeDayData.dueCards.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CreditCardIcon className="w-4 h-4 text-slate-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {c.paid ? 'Fatura paga' : 'Aguardando pagamento'}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                  {formatCurrency(c.amount, currency, hideBalances)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Lançamentos em conta ({activeDayData.txs.length})
          </p>
          {activeDayData.txs.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
              Nenhum lançamento agendado ou efetivado nesta data.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeDayData.txs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer group"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tx.status === 'paid' ? 'Efetivado' : 'Pendente'}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-sm font-medium tabular-nums shrink-0 ${
                      tx.type === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : tx.type === 'expense'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {formatCurrency(tx.amount, currency, hideBalances)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
