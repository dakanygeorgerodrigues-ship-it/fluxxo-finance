import { Download, Printer } from 'lucide-react';
import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import {
  exportTransactionsCSV,
  formatCompactAxisValue,
  formatCurrency,
  formatMonthLabel,
  getDaysInMonth,
  getEffectiveMonth,
  roundMoney,
  shiftMonth,
} from '../lib/format';

export function ReportsView() {
  const {
    selectedMonth,
    currency,
    hideBalances,
    theme,
    accounts,
    cards,
    categories,
    transactions,
    invoicePaymentTxIds,
    getMonthCategoryTotals,
    notify,
  } = useFinance();

  const sixMonthSeries = useMemo(() => {
    const out = [];
    for (let i = -5; i <= 0; i++) {
      const m = shiftMonth(selectedMonth, i);
      let inc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (tx.type === 'transfer') continue;
        if (invoicePaymentTxIds.has(tx.id)) continue;
        if (getEffectiveMonth(tx) !== m) continue;
        if (tx.type === 'income') inc += tx.amount;
        else exp += tx.amount;
      }
      out.push({
        month: m,
        label: formatMonthLabel(m, true),
        receitas: roundMoney(inc),
        despesas: roundMoney(exp),
        saldo: roundMoney(inc - exp),
      });
    }
    return out;
  }, [transactions, selectedMonth, invoicePaymentTxIds]);

  const dailySpendSeries = useMemo(() => {
    const days = getDaysInMonth(selectedMonth);
    const byDay = new Map<number, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      if (invoicePaymentTxIds.has(tx.id)) continue;
      if (getEffectiveMonth(tx) !== selectedMonth) continue;
      const txMonth = tx.date.slice(0, 7);
      let d: number;
      if (txMonth < selectedMonth) {
        d = 1;
      } else if (txMonth > selectedMonth) {
        d = days;
      } else {
        d = Math.min(days, Math.max(1, Number(tx.date.slice(8, 10)) || 1));
      }
      byDay.set(d, roundMoney((byDay.get(d) ?? 0) + tx.amount));
    }
    let cumulative = 0;
    return Array.from({ length: days }, (_, idx) => {
      const day = idx + 1;
      const amt = byDay.get(day) ?? 0;
      cumulative = roundMoney(cumulative + amt);
      return { day: String(day), acumulado: cumulative };
    });
  }, [transactions, selectedMonth, invoicePaymentTxIds]);

  const currentTotals = useMemo(
    () => getMonthCategoryTotals(selectedMonth, 'expense'),
    [getMonthCategoryTotals, selectedMonth],
  );
  const prevTotals = useMemo(
    () => getMonthCategoryTotals(shiftMonth(selectedMonth, -1), 'expense'),
    [getMonthCategoryTotals, selectedMonth],
  );

  const ranking = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const rows = Array.from(currentTotals.entries())
      .map(([catId, amount]) => {
        const prev = prevTotals.get(catId) ?? 0;
        const deltaPct = prev > 0 ? ((amount - prev) / prev) * 100 : null;
        return {
          id: catId,
          name: catMap.get(catId)?.name || 'Sem categoria',
          color: catMap.get(catId)?.color || '#64748b',
          amount,
          prev,
          deltaPct,
        };
      })
      .sort((a, b) => b.amount - a.amount);
    const total = rows.reduce((acc, r) => acc + r.amount, 0);
    return { rows, total };
  }, [currentTotals, prevTotals, categories]);

  const stats = useMemo(() => {
    const days = getDaysInMonth(selectedMonth);
    const current = sixMonthSeries[sixMonthSeries.length - 1];
    const avgDaily = current.despesas / days;
    const avgMonthlyExp =
      sixMonthSeries.reduce((acc, s) => acc + s.despesas, 0) / sixMonthSeries.length;
    const avgMonthlyInc =
      sixMonthSeries.reduce((acc, s) => acc + s.receitas, 0) / sixMonthSeries.length;
    const savingsRate =
      current.receitas > 0 ? Math.round(((current.receitas - current.despesas) / current.receitas) * 100) : 0;
    return {
      avgDaily: roundMoney(avgDaily),
      avgMonthlyExp: roundMoney(avgMonthlyExp),
      avgMonthlyInc: roundMoney(avgMonthlyInc),
      savingsRate,
    };
  }, [sixMonthSeries, selectedMonth]);

  const handleExportMonth = () => {
    const monthTxs = transactions.filter((t) => getEffectiveMonth(t) === selectedMonth);
    exportTransactionsCSV(monthTxs, accounts, cards, categories, `fluxxo-relatorio-${selectedMonth}.csv`);
    notify('Relatório exportado em CSV.');
  };

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipBg = theme === 'dark' ? '#0f172a' : '#ffffff';
  const tooltipBorder = theme === 'dark' ? '#334155' : '#e2e8f0';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Análise de desempenho financeiro até{' '}
          <strong className="text-slate-900 dark:text-slate-100">
            {formatMonthLabel(selectedMonth)}
          </strong>
          .
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportMonth}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Averages KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Média diária de gastos</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {formatCurrency(stats.avgDaily, currency, hideBalances)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Média mensal receitas (6m)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(stats.avgMonthlyInc, currency, hideBalances)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Média mensal despesas (6m)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
            {formatCurrency(stats.avgMonthlyExp, currency, hideBalances)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Taxa de economia do mês</p>
          <p
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              stats.savingsRate >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {hideBalances ? '••%' : `${stats.savingsRate}%`}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Evolução mensal e resultado líquido
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Comparativo entre receitas, despesas e saldo do mês
          </p>
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={sixMonthSeries}>
              <defs>
                <linearGradient id="fluxoRepIncome" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
                <linearGradient id="fluxoRepExpense" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f43f5e" />
                  <stop offset="100%" stopColor="#be123c" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
                tickFormatter={(v) => (hideBalances ? '••' : formatCompactAxisValue(Number(v)))}
              />
              <Tooltip
                contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: 8, fontSize: 12 }}
                formatter={(val: unknown, name: unknown) => [
                  formatCurrency(Number(val) || 0, currency, hideBalances),
                  name === 'receitas' ? 'Receitas' : name === 'despesas' ? 'Despesas' : 'Resultado',
                ]}
              />
              <Bar dataKey="receitas" fill="url(#fluxoRepIncome)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              <Bar dataKey="despesas" fill="url(#fluxoRepExpense)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              <Line type="monotone" dataKey="saldo" stroke="#06b6d4" strokeWidth={2.5} dot={{ r: 3.5, fill: '#06b6d4' }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ritmo de gastos acumulados
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Soma progressiva das despesas em {formatMonthLabel(selectedMonth)}
          </p>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={dailySpendSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis dataKey="day" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={(v) => (hideBalances ? '••' : formatCompactAxisValue(Number(v)))}
              />
              <Tooltip
                contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: 8, fontSize: 12 }}
                labelFormatter={(d) => `Dia ${d}`}
                formatter={(val: unknown) => [
                  formatCurrency(Number(val) || 0, currency, hideBalances),
                  'Acumulado',
                ]}
              />
              <Area type="monotone" dataKey="acumulado" stroke="#be123c" fill="#be123c" fillOpacity={0.14} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category ranking table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ranking de despesas por categoria
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Comparado com {formatMonthLabel(shiftMonth(selectedMonth, -1))}
          </p>
        </div>
        {ranking.rows.length === 0 ? (
          <p className="p-8 text-sm text-center text-slate-500 dark:text-slate-400">
            Nenhuma despesa registrada neste mês.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Categoria</th>
                  <th className="py-3 px-4 text-right">Participação</th>
                  <th className="py-3 px-4 text-right">Mês anterior</th>
                  <th className="py-3 px-4 text-right">Variação</th>
                  <th className="py-3 px-6 text-right">Total no mês</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {ranking.rows.map((row) => {
                  const pct = ranking.total > 0 ? Math.round((row.amount / ranking.total) * 100) : 0;
                  return (
                    <tr key={row.id}>
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {row.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {pct}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatCurrency(row.prev, currency, hideBalances)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs tabular-nums ${
                          row.deltaPct === null
                            ? 'text-slate-400'
                            : row.deltaPct > 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {row.deltaPct === null
                          ? '—'
                          : `${row.deltaPct > 0 ? '+' : ''}${row.deltaPct.toFixed(0)}%`}
                      </td>
                      <td className="py-3 px-6 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrency(row.amount, currency, hideBalances)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
