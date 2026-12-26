import { ArrowRightLeft, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { useFinance } from '../context/FinanceContext';
import { ACCOUNT_TYPE_LABELS, COLOR_PALETTE } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { removeAccount, saveAccount } from '../lib/financeService';
import { formatCurrency, parseMoneyInput } from '../lib/format';
import type { Account, AccountType, TransactionType } from '../types/finance';

interface AccountsViewProps {
  onNewTransaction: (opts?: { type?: TransactionType; accountId?: string }) => void;
}

export function AccountsView({ onNewTransaction }: AccountsViewProps) {
  const {
    user,
    currency,
    hideBalances,
    accounts,
    accountBalances,
    totalCurrentBalance,
    totalProjectedBalance,
    notify,
  } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [institution, setInstitution] = useState('');
  const [initialBalanceStr, setInitialBalanceStr] = useState('');
  const [initialBalanceSign, setInitialBalanceSign] = useState<1 | -1>(1);
  const [color, setColor] = useState(COLOR_PALETTE[0]);
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const currencySymbol = currency === 'BRL' ? 'R$' : currency === 'USD' ? 'US$' : '€';

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('checking');
    setInstitution('');
    setInitialBalanceStr('');
    setInitialBalanceSign(1);
    setColor(COLOR_PALETTE[0]);
    setIncludeInTotal(true);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setInstitution(acc.institution);
    setInitialBalanceSign(acc.initialBalance < 0 ? -1 : 1);
    setInitialBalanceStr(
      acc.initialBalance === 0 ? '' : Math.abs(acc.initialBalance).toFixed(2).replace('.', ','),
    );
    setColor(acc.color);
    setIncludeInTotal(acc.includeInTotal);
    setError('');
    setModalOpen(true);
  };

  const handleBalanceChange = (raw: string) => {
    const trimmed = raw.trim();
    if (/^[\u2212\u2013\u2014-]/.test(trimmed)) {
      setInitialBalanceSign(-1);
      setInitialBalanceStr(raw.replace(/^[\s\u2212\u2013\u2014-]+/, ''));
      return;
    }
    if (/^\+/.test(trimmed)) {
      setInitialBalanceSign(1);
      setInitialBalanceStr(raw.replace(/^\s*\++/, ''));
      return;
    }
    // Keep only digits, separators, spaces and currency prefix for easy typing/pasting
    setInitialBalanceStr(raw.replace(/[^\d.,\s]/g, ''));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Informe o nome da conta.');
      return;
    }
    let bal = 0;
    if (initialBalanceStr.trim() !== '') {
      const parsed = parseMoneyInput(initialBalanceStr);
      if (!Number.isFinite(parsed)) {
        setError('Informe um saldo inicial válido (ex.: 1.500,00).');
        return;
      }
      bal = Math.abs(parsed) * initialBalanceSign;
      if (bal === 0) bal = 0;
    }
    setSaving(true);
    try {
      await saveAccount(
        user.uid,
        {
          name: name.trim(),
          type,
          institution: institution.trim(),
          initialBalance: bal,
          color,
          includeInTotal,
          archived: editing ? editing.archived : false,
        },
        editing?.id,
      );
      notify(editing ? 'Conta atualizada.' : 'Conta criada.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (acc: Account) => {
    if (!user) return;
    try {
      await removeAccount(user.uid, acc.id);
      notify('Conta excluída.');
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Saldo consolidado</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              {formatCurrency(totalCurrentBalance, currency, hideBalances)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Saldo previsto no mês</p>
            <p className="mt-1 font-mono text-lg font-medium tabular-nums text-slate-600 dark:text-slate-300">
              {formatCurrency(totalProjectedBalance, currency, hideBalances)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {accounts.filter((a) => !a.archived).length >= 2 && (
            <button
              type="button"
              onClick={() => onNewTransaction({ type: 'transfer' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Transferir
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova conta
          </button>
        </div>
      </div>

      {/* Accounts grid */}
      {accounts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <Wallet className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhuma conta cadastrada
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adicione contas correntes, poupanças, carteiras ou corretoras para acompanhar seus saldos.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            Adicionar primeira conta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const bal = accountBalances.get(acc.id);
            const cur = bal?.currentBalance ?? acc.initialBalance;
            const proj = bal?.projectedBalance ?? acc.initialBalance;
            return (
              <div
                key={acc.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                        style={{ backgroundColor: acc.color }}
                      >
                        {acc.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {acc.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {ACCOUNT_TYPE_LABELS[acc.type]}
                          {acc.institution ? ` · ${acc.institution}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(acc)}
                        aria-label={`Editar ${acc.name}`}
                        className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(acc)}
                        aria-label={`Excluir ${acc.name}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-6">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Saldo atual</p>
                    <p
                      className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
                        cur < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-50'
                      }`}
                    >
                      {formatCurrency(cur, currency, hideBalances)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Previsto: {formatCurrency(proj, currency, hideBalances)}
                      {!acc.includeInTotal ? ' · Fora da soma geral' : ''}
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onNewTransaction({ type: 'expense', accountId: acc.id })}
                    className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    + Novo lançamento
                  </button>
                  <span className="text-slate-400 tabular-nums">
                    Inicial {formatCurrency(acc.initialBalance, currency, hideBalances)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar conta' : 'Nova conta'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="acc-name" className={labelCls}>
              Nome da conta
            </label>
            <input
              id="acc-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Conta Principal, Carteira"
              className={inputCls}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="acc-type" className={labelCls}>
                Tipo
              </label>
              <select
                id="acc-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className={inputCls}
              >
                {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="acc-inst" className={labelCls}>
                Instituição (opcional)
              </label>
              <input
                id="acc-inst"
                type="text"
                maxLength={60}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex.: Banco, Corretora"
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="acc-bal" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Saldo inicial (opcional)
              </label>
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setInitialBalanceSign(1)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    initialBalanceSign === 1
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  + Positivo
                </button>
                <button
                  type="button"
                  onClick={() => setInitialBalanceSign(-1)}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    initialBalanceSign === -1
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  − Negativo
                </button>
              </div>
            </div>
            <div className="relative">
              <span
                className={`absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono font-semibold pointer-events-none ${
                  initialBalanceSign === -1
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {initialBalanceSign === -1 ? `−${currencySymbol}` : currencySymbol}
              </span>
              <input
                id="acc-bal"
                type="text"
                inputMode="decimal"
                value={initialBalanceStr}
                onChange={(e) => handleBalanceChange(e.target.value)}
                placeholder="0,00"
                className={`${inputCls} font-mono tabular-nums font-semibold ${
                  initialBalanceSign === -1 ? 'pl-14 text-rose-700 dark:text-rose-400' : 'pl-11'
                }`}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Deixe em branco para começar com {currencySymbol} 0,00.
            </p>
          </div>
          <div>
            <span className={labelCls}>Cor de identificação</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Cor ${c}`}
                  className={`w-7 h-7 rounded-md cursor-pointer transition-transform ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 scale-105' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={includeInTotal}
              onChange={(e) => setIncludeInTotal(e.target.checked)}
              className="accent-emerald-700 w-4 h-4"
            />
            <span>Incluir na soma do saldo consolidado</span>
          </label>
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
              {saving ? 'Salvando...' : editing ? 'Salvar' : 'Criar conta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
