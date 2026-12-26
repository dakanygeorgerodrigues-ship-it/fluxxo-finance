import { Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { IconGlyph } from '../components/IconGlyph';
import { Modal } from '../components/Modal';
import { MoneyInput } from '../components/MoneyInput';
import { useFinance } from '../context/FinanceContext';
import { AVAILABLE_ICON_NAMES, COLOR_PALETTE } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { addGoalDeposit, removeGoal, saveGoal } from '../lib/financeService';
import {
  formatCurrency,
  formatDateBR,
  formatMoneyInput,
  parseMoneyInput,
  roundMoney,
} from '../lib/format';
import type { Goal } from '../types/finance';

export function GoalsView() {
  const { user, currency, hideBalances, goals, notify } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [depositGoal, setDepositGoal] = useState<Goal | null>(null);
  const [depositStr, setDepositStr] = useState('');
  const [depositSign, setDepositSign] = useState<1 | -1>(1);
  const [depositError, setDepositError] = useState('');

  const [editing, setEditing] = useState<Goal | null>(null);
  const [name, setName] = useState('');
  const [targetStr, setTargetStr] = useState('');
  const [currentStr, setCurrentStr] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState(COLOR_PALETTE[0]);
  const [icon, setIcon] = useState('piggy-bank');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetStr('');
    setCurrentStr('');
    setTargetDate('');
    setColor(COLOR_PALETTE[0]);
    setIcon('piggy-bank');
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setName(g.name);
    setTargetStr(formatMoneyInput(g.targetAmount));
    setCurrentStr(formatMoneyInput(g.currentAmount, { clearOnZero: true }));
    setTargetDate(g.targetDate);
    setColor(g.color);
    setIcon(g.icon);
    setNotes(g.notes);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const target = parseMoneyInput(targetStr);
    const current = currentStr.trim() === '' ? 0 : parseMoneyInput(currentStr);
    if (!name.trim()) {
      setError('Informe o nome da meta.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setError('Informe um valor objetivo válido.');
      return;
    }
    if (!Number.isFinite(current) || current < 0) {
      setError('Informe um valor atual válido.');
      return;
    }
    setSaving(true);
    try {
      await saveGoal(
        user.uid,
        {
          name: name.trim(),
          targetAmount: roundMoney(target),
          currentAmount: roundMoney(current),
          targetDate,
          color,
          icon,
          notes: notes.trim(),
        },
        editing?.id,
      );
      notify(editing ? 'Meta atualizada.' : 'Meta criada.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeposit = async (e: FormEvent) => {
    e.preventDefault();
    setDepositError('');
    if (!user || !depositGoal) return;
    const parsed = parseMoneyInput(depositStr);
    if (!Number.isFinite(parsed) || parsed === 0) {
      setDepositError('Informe um valor diferente de zero.');
      return;
    }
    const amount = roundMoney(Math.abs(parsed)) * depositSign;
    setSaving(true);
    try {
      await addGoalDeposit(user.uid, depositGoal, amount);
      notify(amount > 0 ? 'Aporte registrado na meta.' : 'Resgate registrado na meta.');
      setDepositGoal(null);
      setDepositStr('');
      setDepositSign(1);
    } catch (err) {
      setDepositError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  const totalSaved = roundMoney(goals.reduce((a, g) => a + g.currentAmount, 0));
  const totalTarget = roundMoney(goals.reduce((a, g) => a + g.targetAmount, 0));

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total acumulado em metas</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(totalSaved, currency, hideBalances)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Objetivo total</p>
            <p className="mt-1 font-mono text-lg font-medium tabular-nums text-slate-600 dark:text-slate-300">
              {formatCurrency(totalTarget, currency, hideBalances)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Nova meta
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <Target className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhuma meta financeira cadastrada
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Crie objetivos como reserva de emergência, viagem ou entrada de imóvel e acompanhe sua evolução.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            Criar primeira meta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {goals.map((g) => {
            const rawPct = g.targetAmount > 0 ? (g.currentAmount / g.targetAmount) * 100 : 0;
            const pct =
              g.targetAmount > 0
                ? g.currentAmount >= g.targetAmount
                  ? 100
                  : Math.min(99, Math.round(rawPct))
                : 0;
            const remaining = roundMoney(Math.max(0, g.targetAmount - g.currentAmount));
            return (
              <div
                key={g.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: g.color }}
                      >
                        <IconGlyph name={g.icon} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {g.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {g.targetDate ? `Prazo: ${formatDateBR(g.targetDate)}` : 'Sem prazo fixo'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(g)}
                        aria-label={`Editar ${g.name}`}
                        className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          try {
                            await removeGoal(user.uid, g.id);
                            notify('Meta removida.');
                          } catch (err) {
                            notify(formatUserFriendlyFirestoreError(err), 'error');
                          }
                        }}
                        aria-label={`Excluir ${g.name}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatCurrency(g.currentAmount, currency, hideBalances)}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {pct}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      de {formatCurrency(g.targetAmount, currency, hideBalances)} · faltam{' '}
                      {formatCurrency(remaining, currency, hideBalances)}
                    </p>
                    <div className="mt-3 h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: g.color }}
                      />
                    </div>
                  </div>
                  {g.notes && (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {g.notes}
                    </p>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDepositGoal(g);
                      setDepositStr('');
                      setDepositSign(1);
                      setDepositError('');
                    }}
                    className="w-full py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-950 rounded-lg transition-colors cursor-pointer"
                  >
                    + Registrar aporte
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Goal create/edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar meta' : 'Nova meta financeira'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="goal-name" className={labelCls}>
              Nome do objetivo
            </label>
            <input
              id="goal-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Reserva de emergência, Viagem"
              className={inputCls}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="goal-target" className={labelCls}>
                Valor objetivo
              </label>
              <MoneyInput
                id="goal-target"
                value={targetStr}
                onChange={setTargetStr}
                currency={currency}
                placeholder="10.000,00"
                required
              />
            </div>
            <div>
              <label htmlFor="goal-current" className={labelCls}>
                Valor já guardado (opcional)
              </label>
              <MoneyInput
                id="goal-current"
                value={currentStr}
                onChange={setCurrentStr}
                currency={currency}
                placeholder="0,00"
                clearOnZero
              />
            </div>
          </div>
          <div>
            <label htmlFor="goal-date" className={labelCls}>
              Data desejada (opcional)
            </label>
            <input
              id="goal-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <span className={labelCls}>Ícone</span>
            <div className="flex flex-wrap gap-1.5">
              {AVAILABLE_ICON_NAMES.slice(0, 12).map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`p-2 rounded-lg border cursor-pointer ${
                    icon === ic
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <IconGlyph name={ic} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={labelCls}>Cor</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-md cursor-pointer ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="goal-notes" className={labelCls}>
              Notas (opcional)
            </label>
            <textarea
              id="goal-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputCls}
            />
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
              {saving ? 'Salvando...' : 'Salvar meta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick deposit modal */}
      <Modal
        open={Boolean(depositGoal)}
        onClose={() => setDepositGoal(null)}
        title="Registrar aporte"
        subtitle={depositGoal?.name}
      >
        <form onSubmit={handleDeposit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="dep-amt" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Valor
              </label>
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setDepositSign(1)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    depositSign === 1
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  + Aporte
                </button>
                <button
                  type="button"
                  onClick={() => setDepositSign(-1)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    depositSign === -1
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  − Resgate
                </button>
              </div>
            </div>
            <MoneyInput
              id="dep-amt"
              value={depositStr}
              onChange={setDepositStr}
              currency={currency}
              placeholder="500,00"
              allowNegative
              sign={depositSign}
              onSignChange={setDepositSign}
              inputClassName="text-lg font-semibold"
              required
              autoFocus
            />
          </div>
          {depositError && (
            <p className="text-sm text-rose-700 dark:text-rose-400">{depositError}</p>
          )}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDepositGoal(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Confirmar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
