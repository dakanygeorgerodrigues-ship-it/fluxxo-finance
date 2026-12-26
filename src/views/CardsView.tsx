import {
  AlertTriangle,
  CheckCircle2,
  CreditCard as CreditCardIcon,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { MoneyInput } from '../components/MoneyInput';
import { useFinance } from '../context/FinanceContext';
import { CARD_BRAND_LABELS, COLOR_PALETTE } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import {
  payCardInvoice,
  removeCard,
  removeTransaction,
  saveCard,
  undoInvoicePayment,
} from '../lib/financeService';
import {
  formatCurrency,
  formatDateBR,
  formatMoneyInput,
  formatMonthLabel,
  getTodayISO,
  parseMoneyInput,
  roundMoney,
} from '../lib/format';
import type { CardBrand, CreditCard, Transaction, TransactionType } from '../types/finance';

interface CardsViewProps {
  onNewTransaction: (opts?: { type?: TransactionType; cardId?: string }) => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function CardsView({ onNewTransaction, onEditTransaction }: CardsViewProps) {
  const {
    user,
    selectedMonth,
    currency,
    hideBalances,
    accounts,
    cards,
    categories,
    getCardInvoiceTransactions,
    getCardInvoiceTotal,
    getCardUsedLimit,
    getCardInvoicePayment,
    notify,
  } = useFinance();

  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CreditCard | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [brand, setBrand] = useState<CardBrand>('mastercard');
  const [lastFour, setLastFour] = useState('');
  const [limitStr, setLimitStr] = useState('');
  const [closingDay, setClosingDay] = useState(20);
  const [dueDay, setDueDay] = useState(28);
  const [defaultAccountId, setDefaultAccountId] = useState('');
  const [color, setColor] = useState('#0f172a');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Pay invoice state
  const [payAccountId, setPayAccountId] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payError, setPayError] = useState('');

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  useEffect(() => {
    if (cards.length > 0 && !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0].id);
    }
  }, [cards, selectedCardId]);

  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0],
    [cards, selectedCardId],
  );

  const invoiceTxs = useMemo(
    () => (activeCard ? getCardInvoiceTransactions(activeCard.id, selectedMonth) : []),
    [activeCard, selectedMonth, getCardInvoiceTransactions],
  );

  const invoiceTotal = activeCard ? getCardInvoiceTotal(activeCard.id, selectedMonth) : 0;
  const usedLimit = activeCard ? getCardUsedLimit(activeCard.id) : 0;
  const payment = activeCard ? getCardInvoicePayment(activeCard.id, selectedMonth) : undefined;
  const hasUnpaidAfterPayment = Boolean(
    payment &&
      (invoiceTxs.some((t) => t.status === 'pending') ||
        invoiceTotal > roundMoney(payment.amount + 0.01)),
  );
  const extraDueAfterPayment = payment
    ? roundMoney(Math.max(0, invoiceTotal - payment.amount))
    : 0;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setBrand('mastercard');
    setLastFour('');
    setLimitStr('');
    setClosingDay(20);
    setDueDay(28);
    setDefaultAccountId(activeAccounts[0]?.id || '');
    setColor('#0f172a');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (card: CreditCard) => {
    setEditing(card);
    setName(card.name);
    setBrand(card.brand);
    setLastFour(card.lastFour);
    setLimitStr(formatMoneyInput(card.limitAmount, { clearOnZero: true }));
    setClosingDay(card.closingDay);
    setDueDay(card.dueDay);
    setDefaultAccountId(card.defaultAccountId);
    setColor(card.color);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Informe o nome do cartão.');
      return;
    }
    const lim = limitStr.trim() === '' ? 0 : parseMoneyInput(limitStr);
    if (!Number.isFinite(lim) || lim < 0) {
      setError('Informe um limite válido.');
      return;
    }
    setSaving(true);
    try {
      const id = await saveCard(
        user.uid,
        {
          name: name.trim(),
          brand,
          lastFour: lastFour.replace(/\D/g, '').slice(0, 4),
          limitAmount: roundMoney(lim),
          closingDay,
          dueDay,
          defaultAccountId,
          color,
          archived: editing ? editing.archived : false,
        },
        editing?.id,
      );
      setSelectedCardId(id);
      notify(editing ? 'Cartão atualizado.' : 'Cartão adicionado.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCard = async (card: CreditCard) => {
    if (!user) return;
    try {
      await removeCard(user.uid, card.id);
      notify('Cartão excluído.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handlePayInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setPayError('');
    if (!user || !activeCard || invoiceTotal <= 0) return;
    if (!payAccountId) {
      setPayError('Selecione uma conta para debitar a fatura.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
      setPayError('Informe uma data de pagamento válida.');
      return;
    }
    setSaving(true);
    try {
      await payCardInvoice(
        user.uid,
        activeCard,
        selectedMonth,
        payAccountId,
        invoiceTotal,
        payDate,
        invoiceTxs,
      );
      notify('Fatura paga e debitada da conta.');
      setPayModalOpen(false);
    } catch (err) {
      setPayError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUndoPayment = async () => {
    if (!user || !payment) return;
    try {
      await undoInvoicePayment(user.uid, payment, invoiceTxs);
      notify('Pagamento da fatura estornado.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Acompanhe limites, fechamento automático e faturas de{' '}
          <strong className="text-slate-900 dark:text-slate-100">
            {formatMonthLabel(selectedMonth)}
          </strong>
          .
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo cartão
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <CreditCardIcon className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum cartão cadastrado
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cadastre seus cartões de crédito para alocar compras parceladas automaticamente nas faturas certas.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            Adicionar primeiro cartão
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Card list */}
          <div className="lg:col-span-4 space-y-3">
            {cards.map((card) => {
              const selected = activeCard?.id === card.id;
              const inv = getCardInvoiceTotal(card.id, selectedMonth);
              const cardUsed = getCardUsedLimit(card.id);
              const pct =
                card.limitAmount > 0 ? Math.min(100, Math.round((cardUsed / card.limitAmount) * 100)) : 0;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardId(card.id)}
                  className={`w-full text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-slate-900 dark:bg-slate-800 text-white border-slate-900 dark:border-slate-600'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: card.color }}
                      />
                      <span className="font-display text-sm font-semibold truncate">
                        {card.name}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-mono ${selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}
                    >
                      {card.lastFour ? `•••• ${card.lastFour}` : CARD_BRAND_LABELS[card.brand]}
                    </span>
                  </div>
                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <span className={`text-xs ${selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                      Fatura {formatMonthLabel(selectedMonth, true)}
                    </span>
                    <span className="font-mono text-lg font-semibold tabular-nums">
                      {formatCurrency(inv, currency, hideBalances)}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 w-full bg-slate-200/40 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct >= 85 ? 'bg-rose-500' : pct >= 60 ? 'bg-amber-400' : 'fluxo-gradient-bar'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] tabular-nums ${selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}
                  >
                    Fecha dia {card.closingDay} · Vence dia {card.dueDay} · Limite{' '}
                    {formatCurrency(card.limitAmount, currency, hideBalances)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Selected card invoice details */}
          {activeCard && (
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="p-6 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {activeCard.name}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {CARD_BRAND_LABELS[activeCard.brand]}
                        {activeCard.lastFour ? ` · final ${activeCard.lastFour}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Fatura de {formatMonthLabel(selectedMonth)} · Fecha dia {activeCard.closingDay} · Vence dia{' '}
                      {activeCard.dueDay}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(activeCard)}
                      className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                      aria-label="Editar cartão"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCard(activeCard)}
                      className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      aria-label="Excluir cartão"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Total da fatura</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                      {formatCurrency(invoiceTotal, currency, hideBalances)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Limite em aberto</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatCurrency(usedLimit, currency, hideBalances)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Limite disponível</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(Math.max(0, activeCard.limitAmount - usedLimit), currency, hideBalances)}
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                  {payment ? (
                    <div className="flex flex-wrap items-center gap-3">
                      {hasUnpaidAfterPayment ? (
                        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            Pago {formatCurrency(payment.amount, currency, hideBalances)} em{' '}
                            {formatDateBR(payment.paidDate)}
                            {extraDueAfterPayment > 0.01
                              ? ` · diferença ${formatCurrency(extraDueAfterPayment, currency, hideBalances)}`
                              : ' · há lançamentos pendentes'}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Fatura paga em {formatDateBR(payment.paidDate)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleUndoPayment}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {hasUnpaidAfterPayment ? 'Estornar e atualizar pagamento' : 'Estornar'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={invoiceTotal <= 0 || activeAccounts.length === 0}
                      onClick={() => {
                        setPayAccountId(
                          activeAccounts.some((a) => a.id === activeCard.defaultAccountId)
                            ? activeCard.defaultAccountId
                            : activeAccounts[0]?.id || '',
                        );
                        setPayDate(getTodayISO());
                        setPayError('');
                        setPayModalOpen(true);
                      }}
                      className="px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      Pagar fatura ({formatCurrency(invoiceTotal, currency, hideBalances)})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNewTransaction({ type: 'expense', cardId: activeCard.id })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nova compra no cartão
                  </button>
                </div>
              </div>

              {/* Invoice statement */}
              <div className="p-6 flex-1">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                  Lançamentos na fatura ({invoiceTxs.length})
                </h3>
                {invoiceTxs.length === 0 ? (
                  <p className="py-8 text-sm text-center text-slate-500 dark:text-slate-400">
                    Nenhuma compra registrada nesta fatura.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {invoiceTxs.map((tx) => (
                      <div
                        key={tx.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="text-left min-w-0 flex-1 cursor-pointer group"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 truncate">
                            {tx.description}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatDateBR(tx.date)} ·{' '}
                            {tx.splits.length > 0
                              ? `Multicategoria (${tx.splits.length})`
                              : catMap.get(tx.categoryId)?.name || 'Sem categoria'}
                            {tx.installmentTotal > 1
                              ? ` · Parcela ${tx.installmentIndex}/${tx.installmentTotal}`
                              : ''}
                          </p>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono text-sm font-medium tabular-nums ${
                              tx.type === 'income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : ''}
                            {formatCurrency(tx.amount, currency, hideBalances)}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!user) return;
                              try {
                                await removeTransaction(user.uid, tx.id);
                                notify('Compra removida da fatura.');
                              } catch (err) {
                                notify(formatUserFriendlyFirestoreError(err), 'error');
                              }
                            }}
                            aria-label={`Remover ${tx.description}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Card modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar cartão' : 'Novo cartão de crédito'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="card-name" className={labelCls}>
              Nome do cartão
            </label>
            <input
              id="card-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Cartão Principal, Viagens"
              className={inputCls}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="card-brand" className={labelCls}>
                Bandeira
              </label>
              <select
                id="card-brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value as CardBrand)}
                className={inputCls}
              >
                {Object.entries(CARD_BRAND_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="card-last4" className={labelCls}>
                4 últimos dígitos
              </label>
              <input
                id="card-last4"
                type="text"
                maxLength={4}
                inputMode="numeric"
                value={lastFour}
                onChange={(e) => setLastFour(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4829"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="card-limit" className={labelCls}>
                Limite total
              </label>
              <MoneyInput
                id="card-limit"
                value={limitStr}
                onChange={setLimitStr}
                currency={currency}
                placeholder="5.000,00"
                clearOnZero
                required
              />
            </div>
            <div>
              <label htmlFor="card-close" className={labelCls}>
                Dia fechamento
              </label>
              <input
                id="card-close"
                type="number"
                min={1}
                max={31}
                value={closingDay}
                onChange={(e) => setClosingDay(Number(e.target.value) || 1)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
            <div>
              <label htmlFor="card-due" className={labelCls}>
                Dia vencimento
              </label>
              <input
                id="card-due"
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(Number(e.target.value) || 1)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="card-def-acc" className={labelCls}>
              Conta padrão para pagamento
            </label>
            <select
              id="card-def-acc"
              value={defaultAccountId}
              onChange={(e) => setDefaultAccountId(e.target.value)}
              className={inputCls}
            >
              <option value="">Nenhuma</option>
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              {defaultAccountId && !activeAccounts.some((a) => a.id === defaultAccountId) && (
                <option value={defaultAccountId}>
                  {accounts.find((a) => a.id === defaultAccountId)?.name || 'Conta arquivada'}
                </option>
              )}
            </select>
          </div>
          <div>
            <span className={labelCls}>Cor</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Cor ${c}`}
                  className={`w-7 h-7 rounded-md cursor-pointer ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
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
              {saving ? 'Salvando...' : editing ? 'Salvar' : 'Criar cartão'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Invoice modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Pagar fatura"
        subtitle={
          activeCard ? `${activeCard.name} · ${formatMonthLabel(selectedMonth)}` : undefined
        }
      >
        <form onSubmit={handlePayInvoice} className="space-y-4">
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">Valor total da fatura</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              {formatCurrency(invoiceTotal, currency, hideBalances)}
            </p>
          </div>
          <div>
            <label htmlFor="pay-acc" className={labelCls}>
              Debitar da conta
            </label>
            <select
              id="pay-acc"
              value={payAccountId}
              onChange={(e) => setPayAccountId(e.target.value)}
              className={inputCls}
              required
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pay-date" className={labelCls}>
              Data do pagamento
            </label>
            <input
              id="pay-date"
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className={`${inputCls} tabular-nums`}
              required
            />
          </div>
          {payError && <p className="text-sm text-rose-700 dark:text-rose-400">{payError}</p>}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Processando...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
