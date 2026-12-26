import { AlertTriangle, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { IconGlyph } from '../components/IconGlyph';
import { Modal } from '../components/Modal';
import { useFinance } from '../context/FinanceContext';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { removeBudget, saveBudget } from '../lib/financeService';
import {
  computeBudgetProgress,
  formatCurrency,
  formatMonthLabel,
  getCurrentMonthKey,
  getDaysInMonth,
  parseMoneyInput,
  roundMoney,
  shiftMonth,
} from '../lib/format';
import type { Budget } from '../types/finance';

export function BudgetsView() {
  const {
    user,
    selectedMonth,
    currency,
    hideBalances,
    categories,
    budgets,
    getMonthCategoryTotals,
    notify,
  } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [limitStr, setLimitStr] = useState('');
  const [alertPercent, setAlertPercent] = useState(80);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const expenseCategories = useMemo(
    () => categories.filter((c) => !c.archived && c.kind === 'expense'),
    [categories],
  );
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const spentTotals = useMemo(
    () => getMonthCategoryTotals(selectedMonth, 'expense'),
    [getMonthCategoryTotals, selectedMonth],
  );

  const monthBudgets = useMemo(
    () =>
      budgets
        .filter((b) => b.month === selectedMonth)
        .map((b) => {
          const spent = spentTotals.get(b.categoryId) ?? 0;
          const { pct, rawPct, over, warn } = computeBudgetProgress(spent, b.limitAmount, b.alertPercent);
          return { ...b, spent, pct, rawPct, over, warn, cat: catMap.get(b.categoryId) };
        })
        .sort((a, b) => b.rawPct - a.rawPct),
    [budgets, selectedMonth, spentTotals, catMap],
  );

  const prevMonthKey = shiftMonth(selectedMonth, -1);
  const prevMonthBudgets = useMemo(
    () => budgets.filter((b) => b.month === prevMonthKey),
    [budgets, prevMonthKey],
  );

  const summary = useMemo(() => {
    const totalLimit = roundMoney(monthBudgets.reduce((a, b) => a + b.limitAmount, 0));
    const totalSpent = roundMoney(monthBudgets.reduce((a, b) => a + b.spent, 0));
    const daysTotal = getDaysInMonth(selectedMonth);
    const currentMonth = getCurrentMonthKey();
    const isCurrentMonth = selectedMonth === currentMonth;
    const isPastMonth = selectedMonth < currentMonth;
    const todayDate = new Date().getDate();
    const remainingDays = isCurrentMonth
      ? Math.max(1, daysTotal - todayDate + 1)
      : isPastMonth
        ? 0
        : daysTotal;
    const remainingTotal = roundMoney(totalLimit - totalSpent);
    const availablePerDay =
      remainingDays > 0 ? roundMoney(Math.max(0, remainingTotal / remainingDays)) : 0;
    return { totalLimit, totalSpent, remainingTotal, availablePerDay, remainingDays, isPastMonth };
  }, [monthBudgets, selectedMonth]);

  const openCreate = () => {
    setEditing(null);
    const used = new Set(monthBudgets.map((b) => b.categoryId));
    const nextCat = expenseCategories.find((c) => !used.has(c.id)) || expenseCategories[0];
    setCategoryId(nextCat?.id || '');
    setLimitStr('');
    setAlertPercent(80);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setCategoryId(b.categoryId);
    setLimitStr(b.limitAmount.toFixed(2).replace('.', ','));
    setAlertPercent(b.alertPercent);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const lim = parseMoneyInput(limitStr);
    if (!categoryId) {
      setError('Selecione uma categoria.');
      return;
    }
    if (!Number.isFinite(lim) || lim <= 0) {
      setError('Informe um limite válido maior que zero.');
      return;
    }
    const dup = monthBudgets.find(
      (b) => b.categoryId === categoryId && (!editing || b.id !== editing.id),
    );
    if (dup) {
      setError('Já existe um orçamento para esta categoria neste mês. Edite o existente.');
      return;
    }
    setSaving(true);
    try {
      await saveBudget(
        user.uid,
        { categoryId, month: selectedMonth, limitAmount: lim, alertPercent },
        editing?.id,
      );
      notify(editing ? 'Orçamento atualizado.' : 'Orçamento definido.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrevious = async () => {
    if (!user || prevMonthBudgets.length === 0) return;
    try {
      for (const b of prevMonthBudgets) {
        if (!monthBudgets.some((m) => m.categoryId === b.categoryId)) {
          await saveBudget(user.uid, {
            categoryId: b.categoryId,
            month: selectedMonth,
            limitAmount: b.limitAmount,
            alertPercent: b.alertPercent,
          });
        }
      }
      notify('Orçamentos copiados do mês anterior.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total orçado ({formatMonthLabel(selectedMonth, true)})
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              {formatCurrency(summary.totalLimit, currency, hideBalances)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Consumido</p>
            <p className="mt-1 font-mono text-lg font-medium tabular-nums text-rose-700 dark:text-rose-400">
              {formatCurrency(summary.totalSpent, currency, hideBalances)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary.isPastMonth
                ? 'Saldo final do mês'
                : `Disponível / dia (${summary.remainingDays}d)`}
            </p>
            <p
              className={`mt-1 font-mono text-lg font-medium tabular-nums ${
                summary.isPastMonth && summary.remainingTotal < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatCurrency(
                summary.isPastMonth ? summary.remainingTotal : summary.availablePerDay,
                currency,
                hideBalances,
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {prevMonthBudgets.length > 0 && monthBudgets.length === 0 && (
            <button
              type="button"
              onClick={handleCopyPrevious}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar mês anterior
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo orçamento
          </button>
        </div>
      </div>

      {monthBudgets.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum orçamento definido para {formatMonthLabel(selectedMonth)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Defina tetos de gasto por categoria para receber alertas visuais antes de estourar seu planejamento mensal.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            Criar primeiro orçamento
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {monthBudgets.map((b) => {
            const over = b.over;
            const warn = b.warn;
            const remaining = roundMoney(b.limitAmount - b.spent);
            return (
              <div
                key={b.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: b.cat?.color || '#475569' }}
                    >
                      <IconGlyph name={b.cat?.icon || 'tag'} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {b.cat?.name || 'Categoria'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {over
                          ? 'Limite ultrapassado'
                          : warn
                            ? `Acima do alerta de ${b.alertPercent}%`
                            : `Alerta em ${b.alertPercent}%`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      aria-label="Editar orçamento"
                      className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        try {
                          await removeBudget(user.uid, b.id);
                          notify('Orçamento removido.');
                        } catch (err) {
                          notify(formatUserFriendlyFirestoreError(err), 'error');
                        }
                      }}
                      aria-label="Excluir orçamento"
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(b.spent, currency, hideBalances)} /{' '}
                    {formatCurrency(b.limitAmount, currency, hideBalances)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                      over
                        ? 'text-rose-700 dark:text-rose-400'
                        : warn
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {(over || warn) && <AlertTriangle className="w-3.5 h-3.5" />}
                    {b.pct}%
                  </span>
                </div>

                <div className="mt-2 h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      over ? 'bg-rose-600' : warn ? 'bg-amber-500' : 'fluxo-gradient-bar'
                    }`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>

                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {remaining >= 0
                    ? `Restam ${formatCurrency(remaining, currency, hideBalances)} disponíveis`
                    : `Excedeu em ${formatCurrency(Math.abs(remaining), currency, hideBalances)}`}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar orçamento' : 'Novo orçamento mensal'}
        subtitle={formatMonthLabel(selectedMonth)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="bud-cat" className={labelCls}>
              Categoria de despesa
            </label>
            <select
              id="bud-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={inputCls}
              required
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bud-limit" className={labelCls}>
                Limite mensal
              </label>
              <input
                id="bud-limit"
                type="text"
                inputMode="decimal"
                value={limitStr}
                onChange={(e) => setLimitStr(e.target.value)}
                placeholder="0,00"
                className={`${inputCls} font-mono tabular-nums`}
                required
              />
            </div>
            <div>
              <label htmlFor="bud-alert" className={labelCls}>
                Alertar ao atingir (%)
              </label>
              <input
                id="bud-alert"
                type="number"
                min={10}
                max={100}
                value={alertPercent}
                onChange={(e) => setAlertPercent(Math.max(10, Math.min(100, Number(e.target.value) || 80)))}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
          </div>
          {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar orçamento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
