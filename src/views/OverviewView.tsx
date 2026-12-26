import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard as CreditCardIcon,
  Plus,
  Wallet,
} from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { toggleTransactionStatus } from '../lib/financeService';
import {
  computeBudgetProgress,
  formatCompactAxisValue,
  formatCurrency,
  formatMonthLabel,
  formatShortDateBR,
  getEffectiveMonth,
  roundMoney,
  shiftMonth,
} from '../lib/format';
import type { AppView, Transaction, TransactionType } from '../types/finance';

interface OverviewViewProps {
  onNavigate: (view: AppView) => void;
  onNewTransaction: (opts?: { type?: TransactionType }) => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function OverviewView({
  onNavigate,
  onNewTransaction,
  onEditTransaction,
}: OverviewViewProps) {
  const {
    user,
    selectedMonth,
    currency,
    hideBalances,
    theme,
    accounts,
    cards,
    categories,
    transactions,
    budgets,
    goals,
    totalCurrentBalance,
    totalProjectedBalance,
    invoicePaymentTxIds,
    getMonthCategoryTotals,
    getCardInvoiceTransactions,
    getCardInvoiceTotal,
    getCardUsedLimit,
    getCardInvoicePayment,
    notify,
  } = useFinance();

  const monthStats = useMemo(() => {
    let incomePaid = 0;
    let incomeTotal = 0;
    let expensePaid = 0;
    let expenseTotal = 0;
    for (const tx of transactions) {
      if (tx.type === 'transfer') continue;
      if (invoicePaymentTxIds.has(tx.id)) continue;
      if (getEffectiveMonth(tx) !== selectedMonth) continue;
      if (tx.type === 'income') {
        incomeTotal += tx.amount;
        if (tx.status === 'paid') incomePaid += tx.amount;
      } else {
        expenseTotal += tx.amount;
        if (tx.status === 'paid') expensePaid += tx.amount;
      }
    }
    const prevMonth = shiftMonth(selectedMonth, -1);
    let prevExpense = 0;
    for (const tx of transactions) {
      if (tx.type === 'expense' && !invoicePaymentTxIds.has(tx.id) && getEffectiveMonth(tx) === prevMonth) {
        prevExpense += tx.amount;
      }
    }
    const expDeltaPct =
      prevExpense > 0 ? ((expenseTotal - prevExpense) / prevExpense) * 100 : null;
    const balanceMonth = roundMoney(incomeTotal - expenseTotal);
    const savingsRate = incomeTotal > 0 ? Math.round((balanceMonth / incomeTotal) * 100) : 0;
    return {
      incomePaid: roundMoney(incomePaid),
      incomeTotal: roundMoney(incomeTotal),
      expensePaid: roundMoney(expensePaid),
      expenseTotal: roundMoney(expenseTotal),
      balanceMonth,
      savingsRate,
      expDeltaPct,
    };
  }, [transactions, selectedMonth, invoicePaymentTxIds]);

  const cashFlowData = useMemo(() => {
    const months: string[] = [];
    for (let i = -5; i <= 0; i++) {
      months.push(shiftMonth(selectedMonth, i));
    }
    return months.map((m) => {
      let inc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (tx.type === 'transfer') continue;
        if (invoicePaymentTxIds.has(tx.id)) continue;
        if (getEffectiveMonth(tx) !== m) continue;
        if (tx.type === 'income') inc += tx.amount;
        else exp += tx.amount;
      }
      return {
        label: formatMonthLabel(m, true),
        receitas: roundMoney(inc),
        despesas: roundMoney(exp),
      };
    });
  }, [transactions, selectedMonth, invoicePaymentTxIds]);

  const categoryBreakdown = useMemo(() => {
    const totals = getMonthCategoryTotals(selectedMonth, 'expense');
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const rows = Array.from(totals.entries())
      .map(([catId, value]) => ({
        id: catId,
        name: catMap.get(catId)?.name || 'Outros',
        color: catMap.get(catId)?.color || '#64748b',
        value: roundMoney(value),
      }))
      .sort((a, b) => b.value - a.value);
    const total = roundMoney(rows.reduce((acc, r) => acc + r.value, 0));
    if (rows.length > 6) {
      const top = rows.slice(0, 5);
      const othersValue = roundMoney(rows.slice(5).reduce((acc, r) => acc + r.value, 0));
      return {
        rows: [...top, { id: '__others__', name: 'Outros', color: '#64748b', value: othersValue }],
        total,
      };
    }
    return { rows, total };
  }, [getMonthCategoryTotals, selectedMonth, categories]);

  const pendingItems = useMemo(() => {
    return transactions
      .filter((tx) => tx.status === 'pending' && !tx.cardId && getEffectiveMonth(tx) === selectedMonth)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);
  }, [transactions, selectedMonth]);

  const budgetAlerts = useMemo(() => {
    const totals = getMonthCategoryTotals(selectedMonth, 'expense');
    const catMap = new Map(categories.map((c) => [c.id, c]));
    return budgets
      .filter((b) => b.month === selectedMonth)
      .map((b) => {
        const spent = totals.get(b.categoryId) ?? 0;
        const { pct, rawPct, over, warn } = computeBudgetProgress(spent, b.limitAmount, b.alertPercent);
        return {
          ...b,
          catName: catMap.get(b.categoryId)?.name || 'Categoria',
          catColor: catMap.get(b.categoryId)?.color || '#047857',
          spent,
          pct,
          rawPct,
          over,
          warn,
        };
      })
      .sort((a, b) => b.rawPct - a.rawPct)
      .slice(0, 4);
  }, [budgets, selectedMonth, getMonthCategoryTotals, categories]);

  const activeCards = useMemo(() => cards.filter((c) => !c.archived), [cards]);

  const handleToggleStatus = async (tx: Transaction) => {
    if (!user) return;
    try {
      await toggleTransactionStatus(user.uid, tx);
      notify(tx.status === 'paid' ? 'Marcado como pendente.' : 'Lançamento efetivado.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipBg = theme === 'dark' ? '#0f172a' : '#ffffff';
  const tooltipBorder = theme === 'dark' ? '#334155' : '#e2e8f0';

  const isEmpty = accounts.length === 0 && transactions.length === 0 && cards.length === 0;

  if (isEmpty) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-12">
        <div className="max-w-xl">
          <p className="text-sm font-semibold fluxo-gradient-text inline-block">
            Primeiros passos
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Comece a organizar sua vida financeira
          </h2>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Suas categorias padrão já foram criadas. Cadastre sua primeira conta bancária ou
            registre um lançamento para acompanhar saldos, faturas, empréstimos, orçamentos e metas.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
            >
              <Wallet className="w-4 h-4" />
              Criar primeira conta
            </button>
            <button
              type="button"
              onClick={() => onNewTransaction({ type: 'expense' })}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Novo lançamento
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="fluxo-hero-surface rounded-xl p-5 text-white">
          <p className="text-xs font-medium text-cyan-200/85">
            Saldo em contas
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight ${
              totalCurrentBalance < 0 ? 'text-rose-300' : 'text-white'
            }`}
          >
            {formatCurrency(totalCurrentBalance, currency, hideBalances)}
          </p>
          <p className="mt-1.5 text-xs text-slate-300/85 tabular-nums">
            {accounts.filter((a) => !a.archived && a.includeInTotal).length} contas somadas
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Receitas do mês
            </p>
            <ArrowDownLeft className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
            {formatCurrency(monthStats.incomeTotal, currency, hideBalances)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Recebido: {formatCurrency(monthStats.incomePaid, currency, hideBalances)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Despesas do mês
            </p>
            <ArrowUpRight className="w-4 h-4 text-rose-700 dark:text-rose-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-rose-700 dark:text-rose-400">
            {formatCurrency(monthStats.expenseTotal, currency, hideBalances)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {monthStats.expDeltaPct === null
              ? `Pago: ${formatCurrency(monthStats.expensePaid, currency, hideBalances)}`
              : `${monthStats.expDeltaPct > 0 ? '+' : ''}${monthStats.expDeltaPct.toFixed(0)}% vs mês anterior`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saldo previsto
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight ${
              totalProjectedBalance < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {formatCurrency(totalProjectedBalance, currency, hideBalances)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Resultado mês: {formatCurrency(monthStats.balanceMonth, currency, hideBalances)} ·{' '}
            {hideBalances ? '••%' : `${monthStats.savingsRate}%`} economia
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Fluxo de caixa
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Últimos 6 meses até {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver relatórios
            </button>
          </div>
          <div className="flex-1 min-h-[260px]">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={cashFlowData} barGap={6}>
                <defs>
                  <linearGradient id="fluxoIncomeBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#0284c7" />
                  </linearGradient>
                  <linearGradient id="fluxoExpenseBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" />
                    <stop offset="100%" stopColor="#be123c" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v) => (hideBalances ? '••' : formatCompactAxisValue(Number(v)))}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Number(value) || 0, currency, hideBalances),
                    name === 'receitas' ? 'Receitas' : 'Despesas',
                  ]}
                />
                <Bar dataKey="receitas" name="receitas" fill="url(#fluxoIncomeBar)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="despesas" name="despesas" fill="url(#fluxoExpenseBar)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Despesas por categoria
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Categorias
            </button>
          </div>

          {categoryBreakdown.rows.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nenhuma despesa registrada neste mês.
              </p>
              <button
                type="button"
                onClick={() => onNewTransaction({ type: 'expense' })}
                className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Registrar despesa
              </button>
            </div>
          ) : (
            <div className="flex-1 grid sm:grid-cols-2 gap-4 items-center">
              <div className="h-[190px]">
                <ResponsiveContainer width="100%" height={190}>
                  <PieChart>
                    <Pie
                      data={categoryBreakdown.rows}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {categoryBreakdown.rows.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        borderColor: tooltipBorder,
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                      formatter={(val: unknown) =>
                        formatCurrency(Number(val) || 0, currency, hideBalances)
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5">
                {categoryBreakdown.rows.map((item) => {
                  const pct =
                    categoryBreakdown.total > 0
                      ? Math.round((item.value / categoryBreakdown.total) * 100)
                      : 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom 3-panel operational grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending bills */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pendências do mês
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver extrato
            </button>
          </div>
          {pendingItems.length === 0 ? (
            <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
              Tudo em dia por aqui — nenhum lançamento pendente em {formatMonthLabel(selectedMonth)}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingItems.map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatShortDateBR(tx.date)} · {tx.type === 'income' ? 'Receita' : 'Despesa'}
                    </p>
                  </button>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`font-mono text-sm font-medium tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(tx.amount, currency, hideBalances)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(tx)}
                      title="Marcar como efetivado"
                      aria-label={`Efetivar ${tx.description}`}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Credit Cards snapshot */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Cartões de crédito
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('cards')}
              className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Gerenciar
            </button>
          </div>
          {activeCards.length === 0 ? (
            <div className="py-6">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Nenhum cartão cadastrado ainda.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('cards')}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <CreditCardIcon className="w-3.5 h-3.5" />
                Adicionar cartão
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {activeCards.slice(0, 3).map((card) => {
                const invTotal = getCardInvoiceTotal(card.id, selectedMonth);
                const invTxs = getCardInvoiceTransactions(card.id, selectedMonth);
                const used = getCardUsedLimit(card.id);
                const payment = getCardInvoicePayment(card.id, selectedMonth);
                const paid = Boolean(
                  payment &&
                    !invTxs.some((t) => t.status === 'pending') &&
                    invTotal <= roundMoney(payment.amount + 0.01),
                );
                const hasExtra = Boolean(payment && !paid);
                const pct = card.limitAmount > 0 ? Math.min(100, Math.round((used / card.limitAmount) * 100)) : 0;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onNavigate('cards')}
                    className="w-full text-left block pb-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 truncate">
                        {card.name}
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(invTotal, currency, hideBalances)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {paid
                        ? 'Fatura paga'
                        : hasExtra
                          ? 'Novos lançamentos na fatura'
                          : `Vence dia ${card.dueDay}`}{' '}
                      · {pct}% do limite em aberto
                    </p>
                    <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 85 ? 'bg-rose-600' : pct >= 60 ? 'bg-amber-500' : 'fluxo-gradient-bar'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Budgets & Goals snapshot */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Orçamentos
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ajustar
            </button>
          </div>
          {budgetAlerts.length === 0 ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Defina limites mensais por categoria para acompanhar seu ritmo de gastos.
              </p>
              {goals.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Metas em andamento
                  </p>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {goals[0].name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {formatCurrency(goals[0].currentAmount, currency, hideBalances)} /{' '}
                    {formatCurrency(goals[0].targetAmount, currency, hideBalances)}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {budgetAlerts.map((b) => {
                const over = b.over;
                const warn = b.warn;
                return (
                  <div key={b.id}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate flex items-center gap-1">
                        {(over || warn) && (
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${over ? 'text-rose-600' : 'text-amber-600'}`}
                          />
                        )}
                        {b.catName}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          over
                            ? 'text-rose-700 dark:text-rose-400'
                            : warn
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {b.pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          over ? 'bg-rose-600' : warn ? 'bg-amber-500' : 'fluxo-gradient-bar'
                        }`}
                        style={{ width: `${Math.min(100, b.pct)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatCurrency(b.spent, currency, hideBalances)} de{' '}
                      {formatCurrency(b.limitAmount, currency, hideBalances)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
