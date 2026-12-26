import {
  Check,
  Clock,
  Download,
  ExternalLink,
  Pencil,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import {
  removeInstallmentGroup,
  removeTransaction,
  toggleTransactionStatus,
} from '../lib/financeService';
import {
  exportTransactionsCSV,
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  getEffectiveMonth,
  roundMoney,
} from '../lib/format';
import type { Transaction, TransactionType } from '../types/finance';

interface TransactionsViewProps {
  onEdit: (tx: Transaction) => void;
  onNew: (opts?: { type?: TransactionType }) => void;
}

export function TransactionsView({ onEdit, onNew }: TransactionsViewProps) {
  const {
    user,
    selectedMonth,
    currency,
    hideBalances,
    accounts,
    cards,
    categories,
    transactions,
    invoicePaymentTxIds,
    notify,
  } = useFinance();

  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [scopeAllMonths, setScopeAllMonths] = useState(false);

  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (!scopeAllMonths && getEffectiveMonth(tx) !== selectedMonth) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
        if (sourceFilter !== 'all') {
          if (sourceFilter.startsWith('acc:')) {
            const id = sourceFilter.slice(4);
            if (tx.accountId !== id && tx.toAccountId !== id) return false;
          } else if (sourceFilter.startsWith('card:')) {
            if (tx.cardId !== sourceFilter.slice(5)) return false;
          }
        }
        if (catFilter !== 'all') {
          const matchesSingle = tx.categoryId === catFilter;
          const matchesSplit = tx.splits.some((s) => s.categoryId === catFilter);
          if (!matchesSingle && !matchesSplit) return false;
        }
        if (q) {
          const catName = catMap.get(tx.categoryId)?.name.toLowerCase() ?? '';
          const hay = [tx.description, tx.notes, tx.subcategory, catName, ...tx.tags]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    transactions,
    selectedMonth,
    scopeAllMonths,
    typeFilter,
    statusFilter,
    sourceFilter,
    catFilter,
    search,
    catMap,
  ]);

  const totals = useMemo(() => {
    const filterByAccount = sourceFilter.startsWith('acc:');
    let inc = 0;
    let exp = 0;
    for (const tx of filtered) {
      if (!filterByAccount && invoicePaymentTxIds.has(tx.id)) continue;
      if (tx.type === 'income') inc += tx.amount;
      else if (tx.type === 'expense') exp += tx.amount;
    }
    return { inc: roundMoney(inc), exp: roundMoney(exp), net: roundMoney(inc - exp) };
  }, [filtered, sourceFilter, invoicePaymentTxIds]);

  const handleToggle = async (tx: Transaction) => {
    if (!user) return;
    try {
      await toggleTransactionStatus(user.uid, tx);
      notify(tx.status === 'paid' ? 'Marcado como pendente.' : 'Marcado como efetivado.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleDelete = async (tx: Transaction) => {
    if (!user) return;
    try {
      if (tx.installmentGroupId) {
        const groupTxs = transactions.filter((t) => t.installmentGroupId === tx.installmentGroupId);
        if (groupTxs.length > 1) {
          await removeInstallmentGroup(user.uid, [tx.id]);
          notify('Parcela excluída.');
          return;
        }
      }
      await removeTransaction(user.uid, tx.id);
      notify('Lançamento excluído.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!user) return;
    const ids = transactions.filter((t) => t.installmentGroupId === groupId).map((t) => t.id);
    try {
      await removeInstallmentGroup(user.uid, ids);
      notify(`${ids.length} lançamentos da série excluídos.`);
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleExport = () => {
    exportTransactionsCSV(
      filtered,
      accounts,
      cards,
      categories,
      `fluxxo-extrato-${scopeAllMonths ? 'completo' : selectedMonth}.csv`,
    );
    notify('Extrato exportado em CSV.');
  };

  const selectCls =
    'px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-300 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                ['all', 'Todos'],
                ['expense', 'Despesas'],
                ['income', 'Receitas'],
                ['transfer', 'Transferências'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setScopeAllMonths((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              scopeAllMonths
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {scopeAllMonths ? 'Todos os meses' : formatMonthLabel(selectedMonth)}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar descrição, tag ou nota..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-700 dark:focus:border-emerald-500"
          />
        </div>
        <select
          aria-label="Filtrar por situação"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'pending')}
          className={selectCls}
        >
          <option value="all">Todas as situações</option>
          <option value="paid">Efetivados (pagos / recebidos)</option>
          <option value="pending">Pendentes</option>
        </select>
        <select
          aria-label="Filtrar por conta ou cartão"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className={selectCls}
        >
          <option value="all">Todas as contas e cartões</option>
          <optgroup label="Contas">
            {accounts.map((a) => (
              <option key={a.id} value={`acc:${a.id}`}>
                {a.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Cartões">
            {cards.map((c) => (
              <option key={c.id} value={`card:${c.id}`}>
                Cartão: {c.name}
              </option>
            ))}
          </optgroup>
        </select>
        <select
          aria-label="Filtrar por categoria"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className={selectCls}
        >
          <option value="all">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.kind === 'income' ? 'Receita' : 'Despesa'})
            </option>
          ))}
        </select>
      </div>

      {/* Summary line */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400 px-1">
        <span>{filtered.length} lançamento(s)</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          Receitas:{' '}
          <strong className="text-emerald-700 dark:text-emerald-400 font-mono">
            {formatCurrency(totals.inc, currency, hideBalances)}
          </strong>
        </span>
        <span className="tabular-nums">
          Despesas:{' '}
          <strong className="text-rose-700 dark:text-rose-400 font-mono">
            {formatCurrency(totals.exp, currency, hideBalances)}
          </strong>
        </span>
        <span className="tabular-nums">
          Resultado:{' '}
          <strong
            className={`font-mono ${
              totals.net >= 0
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {formatCurrency(totals.net, currency, hideBalances)}
          </strong>
        </span>
      </div>

      {/* High-density ledger table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nenhum lançamento encontrado com os filtros atuais.
            </p>
            <button
              type="button"
              onClick={() => onNew({ type: 'expense' })}
              className="mt-4 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
            >
              Registrar lançamento
            </button>
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((tx) => {
                const catLabel =
                  tx.type === 'transfer'
                    ? 'Transferência'
                    : tx.splits.length > 0
                      ? `Multicategoria (${tx.splits.length})`
                      : catMap.get(tx.categoryId)?.name || 'Sem categoria';
                const originLabel = tx.cardId
                  ? cardMap.get(tx.cardId)?.name || 'Cartão'
                  : tx.type === 'transfer'
                    ? `${accMap.get(tx.accountId)?.name || '—'} → ${accMap.get(tx.toAccountId)?.name || '—'}`
                    : accMap.get(tx.accountId)?.name || '—';

                return (
                  <div key={tx.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onEdit(tx)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {formatDateBR(tx.date)} · {catLabel} · {originLabel}
                        </p>
                      </button>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                          tx.type === 'income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : tx.type === 'expense'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {tx.type === 'expense' ? '-' : tx.type === 'income' ? '+' : ''}
                        {formatCurrency(tx.amount, currency, hideBalances)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggle(tx)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          tx.status === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {tx.status === 'paid' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{tx.status === 'paid' ? 'Efetivado' : 'Pendente'}</span>
                      </button>
                      <div className="flex items-center gap-1 no-print">
                        <button
                          type="button"
                          onClick={() => onEdit(tx)}
                          aria-label={`Editar ${tx.description}`}
                          className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tx)}
                          aria-label={`Excluir ${tx.description}`}
                          className="p-2 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        {tx.installmentGroupId && tx.installmentTotal > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteGroup(tx.installmentGroupId)}
                            title="Excluir todas as parcelas"
                            className="px-2 py-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Série
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Descrição</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4">Origem</th>
                    <th className="py-3 px-4">Situação</th>
                    <th className="py-3 px-4 text-right">Valor</th>
                    <th className="py-3 px-4 text-right no-print">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filtered.map((tx) => {
                    const catLabel =
                      tx.type === 'transfer'
                        ? 'Transferência'
                        : tx.splits.length > 0
                          ? `Multicategoria (${tx.splits.length})`
                          : catMap.get(tx.categoryId)?.name || 'Sem categoria';
                    const originLabel = tx.cardId
                      ? cardMap.get(tx.cardId)?.name || 'Cartão'
                      : tx.type === 'transfer'
                        ? `${accMap.get(tx.accountId)?.name || '—'} → ${accMap.get(tx.toAccountId)?.name || '—'}`
                        : accMap.get(tx.accountId)?.name || '—';

                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          <div>{formatDateBR(tx.date)}</div>
                          {tx.invoiceMonth && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">
                              Fat. {formatMonthLabel(tx.invoiceMonth, true)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {tx.description}
                            </span>
                            {tx.attachmentUrl && (
                              <a
                                href={tx.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir comprovante"
                                className="text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                          {(tx.subcategory || tx.tags.length > 0 || tx.recurrence !== 'none') && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-xs">
                              {[
                                tx.subcategory,
                                tx.recurrence !== 'none' ? 'Recorrente' : '',
                                ...tx.tags.map((t) => `#${t}`),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                          {catLabel}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                          {originLabel}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggle(tx)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline ${
                              tx.status === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {tx.status === 'paid' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                            <span>{tx.status === 'paid' ? 'Efetivado' : 'Pendente'}</span>
                          </button>
                        </td>
                        <td
                          className={`py-3 px-4 whitespace-nowrap text-right font-mono text-sm font-medium tabular-nums ${
                            tx.type === 'income'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : tx.type === 'expense'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {tx.type === 'expense' ? '-' : tx.type === 'income' ? '+' : ''}
                          {formatCurrency(tx.amount, currency, hideBalances)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right no-print">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              title="Editar"
                              aria-label={`Editar ${tx.description}`}
                              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(tx)}
                              title="Excluir lançamento"
                              aria-label={`Excluir ${tx.description}`}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            {tx.installmentGroupId && tx.installmentTotal > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteGroup(tx.installmentGroupId)}
                                title="Excluir todas as parcelas"
                                className="px-1.5 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                              >
                                Série
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
