import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useFinance } from '../context/FinanceContext';
import { RECURRENCE_LABELS } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { saveTransaction } from '../lib/financeService';
import {
  computeInvoiceMonth,
  formatCurrency,
  formatMoneyInput,
  formatMonthLabel,
  getTodayISO,
  parseMoneyInput,
  roundMoney,
} from '../lib/format';
import type {
  RecurrenceKind,
  Transaction,
  TransactionSplit,
  TransactionStatus,
  TransactionType,
} from '../types/finance';
import { Modal } from './Modal';
import { MoneyInput } from './MoneyInput';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  editing?: Transaction | null;
  defaultType?: TransactionType;
  defaultDate?: string;
  defaultCardId?: string;
  defaultAccountId?: string;
}

export function TransactionModal({
  open,
  onClose,
  editing,
  defaultType = 'expense',
  defaultDate,
  defaultCardId = '',
  defaultAccountId = '',
}: TransactionModalProps) {
  const { user, accounts, cards, categories, transactions, currency, notify } = useFinance();

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
  const activeCards = useMemo(() => cards.filter((c) => !c.archived), [cards]);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(defaultDate || getTodayISO());
  const [status, setStatus] = useState<TransactionStatus>('paid');
  const [paymentMode, setPaymentMode] = useState<'account' | 'card'>('account');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [cardId, setCardId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [useSplits, setUseSplits] = useState(false);
  const [splits, setSplits] = useState<Array<{ categoryId: string; amountStr: string; subcategory: string }>>([]);
  const [recurrence, setRecurrence] = useState<RecurrenceKind>('none');
  const [installments, setInstallments] = useState(1);
  const [repeatMonths, setRepeatMonths] = useState(1);
  const [reparcelAmountMode, setReparcelAmountMode] = useState<'groupTotal' | 'entered'>('groupTotal');
  const [tagsInput, setTagsInput] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isEditingSeries = Boolean(editing?.installmentGroupId && editing.installmentTotal > 1);
  const existingGroupTxs = useMemo(() => {
    if (!editing?.installmentGroupId || editing.installmentTotal <= 1) return [];
    return transactions
      .filter((t) => t.installmentGroupId === editing.installmentGroupId)
      .sort((a, b) => a.installmentIndex - b.installmentIndex || a.date.localeCompare(b.date));
  }, [editing, transactions]);
  const existingGroupTotal = useMemo(
    () => roundMoney(existingGroupTxs.reduce((acc, t) => acc + t.amount, 0)),
    [existingGroupTxs],
  );

  const filteredCategories = useMemo(
    () =>
      categories.filter(
        (c) => !c.archived && c.kind === (type === 'income' ? 'income' : 'expense'),
      ),
    [categories, type],
  );

  const selectedCategory = useMemo(
    () => filteredCategories.find((c) => c.id === categoryId),
    [filteredCategories, categoryId],
  );

  const selectedCard = useMemo(
    () => activeCards.find((c) => c.id === cardId),
    [activeCards, cardId],
  );

  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  const estimatedInvoiceMonth = useMemo(() => {
    if (paymentMode !== 'card' || !selectedCard || !date) return '';
    if (editing && editing.cardId === cardId && editing.date === date && editing.invoiceMonth) {
      return editing.invoiceMonth;
    }
    return computeInvoiceMonth(date, selectedCard.closingDay);
  }, [paymentMode, selectedCard, date, editing, cardId]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      return;
    }
    const editId = editing?.id ?? null;
    if (wasOpenRef.current && lastEditIdRef.current === editId) return;
    wasOpenRef.current = true;
    lastEditIdRef.current = editId;

    setError('');
    if (editing) {
      setType(editing.type);
      setDescription(editing.description);
      setAmountStr(formatMoneyInput(editing.amount));
      setDate(editing.date);
      setStatus(editing.status);
      setPaymentMode(editing.cardId ? 'card' : 'account');
      setAccountId(editing.accountId || activeAccounts[0]?.id || '');
      setToAccountId(editing.toAccountId || '');
      setCardId(editing.cardId || activeCards[0]?.id || '');
      setCategoryId(editing.categoryId === 'multi' ? '' : editing.categoryId);
      setSubcategory(editing.subcategory);
      if (editing.splits && editing.splits.length > 0) {
        setUseSplits(true);
        setSplits(
          editing.splits.map((s) => ({
            categoryId: s.categoryId,
            amountStr: formatMoneyInput(s.amount),
            subcategory: s.subcategory,
          })),
        );
      } else {
        setUseSplits(false);
        setSplits([]);
      }
      setRecurrence(editing.recurrence);
      setInstallments(
        editing.installmentGroupId && editing.installmentTotal > 1 ? editing.installmentTotal : 1,
      );
      setRepeatMonths(1);
      setReparcelAmountMode('groupTotal');
      setTagsInput(editing.tags.join(', '));
      setNotes(editing.notes);
      setAttachmentUrl(editing.attachmentUrl);
    } else {
      setType(defaultType);
      setDescription('');
      setAmountStr('');
      setDate(defaultDate || getTodayISO());
      setStatus('paid');
      const useCard = Boolean(defaultCardId && defaultType === 'expense');
      setPaymentMode(useCard ? 'card' : 'account');
      setAccountId(defaultAccountId || activeAccounts[0]?.id || '');
      setToAccountId(activeAccounts[1]?.id || '');
      setCardId(defaultCardId || activeCards[0]?.id || '');
      const initialCats = categories.filter(
        (c) => !c.archived && c.kind === (defaultType === 'income' ? 'income' : 'expense'),
      );
      setCategoryId(initialCats[0]?.id || '');
      setSubcategory('');
      setUseSplits(false);
      setSplits([]);
      setRecurrence('none');
      setInstallments(1);
      setRepeatMonths(1);
      setReparcelAmountMode('groupTotal');
      setTagsInput('');
      setNotes('');
      setAttachmentUrl('');
    }
  }, [open, editing, defaultType, defaultDate, defaultCardId, defaultAccountId, activeAccounts, activeCards, categories]);

  const parsedAmount = parseMoneyInput(amountStr);
  const splitsSum = roundMoney(
    splits.reduce((acc, s) => acc + (Number.isFinite(parseMoneyInput(s.amountStr)) ? parseMoneyInput(s.amountStr) : 0), 0),
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');

    const willReparcelWithGroupTotal = Boolean(
      editing &&
        isEditingSeries &&
        installments !== editing.installmentTotal &&
        reparcelAmountMode === 'groupTotal' &&
        existingGroupTotal > 0,
    );

    if (!description.trim()) {
      setError('Informe uma descrição.');
      return;
    }
    if (!willReparcelWithGroupTotal && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
      setError('Informe um valor válido maior que zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Informe uma data válida.');
      return;
    }
    if (type === 'transfer') {
      if (!accountId || !toAccountId) {
        setError('Selecione a conta de origem e a conta de destino.');
        return;
      }
      if (accountId === toAccountId) {
        setError('Escolha contas diferentes para realizar a transferência.');
        return;
      }
    } else if (paymentMode === 'card' && type === 'expense') {
      if (!cardId) {
        setError('Selecione um cartão de crédito.');
        return;
      }
    } else if (!accountId && activeAccounts.length > 0) {
      setError('Selecione uma conta.');
      return;
    }

    let preparedSplits: TransactionSplit[] = [];
    if (type !== 'transfer' && useSplits) {
      if (splits.length < 2) {
        setError('Adicione pelo menos duas categorias para dividir o valor.');
        return;
      }
      preparedSplits = splits.map((s) => ({
        categoryId: s.categoryId,
        amount: roundMoney(parseMoneyInput(s.amountStr)),
        subcategory: s.subcategory,
      }));
      if (preparedSplits.some((s) => !s.categoryId || !Number.isFinite(s.amount) || s.amount <= 0)) {
        setError('Preencha categoria e valor válido em todas as divisões.');
        return;
      }
      const targetSplitTotal =
        willReparcelWithGroupTotal && !Number.isFinite(parsedAmount)
          ? splitsSum
          : roundMoney(parsedAmount);
      if (Math.abs(splitsSum - targetSplitTotal) > 0.009) {
        setError(
          `A soma das divisões (${formatCurrency(splitsSum, currency)}) precisa ser igual ao total (${formatCurrency(targetSplitTotal, currency)}).`,
        );
        return;
      }
    }

    const willReparcelSeries = Boolean(editing && isEditingSeries && installments !== editing.installmentTotal);
    const willConvertToInstallments = Boolean(editing && !isEditingSeries && installments > 1);
    const effectiveTotalAmount = willReparcelSeries
      ? reparcelAmountMode === 'groupTotal' && existingGroupTotal > 0
        ? existingGroupTotal
        : parsedAmount
      : parsedAmount;

    if (
      (willReparcelSeries || willConvertToInstallments || !editing) &&
      installments > 1 &&
      roundMoney(effectiveTotalAmount) < installments * 0.01
    ) {
      setError(`Para dividir em ${installments}x, o valor total precisa ser de pelo menos ${formatCurrency(installments * 0.01, currency)}.`);
      return;
    }

    if (attachmentUrl.trim() && !/^https?:\/\/.+/.test(attachmentUrl.trim())) {
      setError('O link do comprovante deve começar com https:// ou http://');
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const isCardExpense = paymentMode === 'card' && type === 'expense';
      const nextStatus: TransactionStatus = isCardExpense
        ? editing && editing.cardId === cardId
          ? editing.status
          : 'pending'
        : status;

      const finalAmount = willReparcelSeries
        ? roundMoney(effectiveTotalAmount)
        : roundMoney(parsedAmount);

      await saveTransaction(
        user.uid,
        {
          description: description.trim(),
          amount: finalAmount,
          type,
          status: nextStatus,
          date,
          invoiceMonth: estimatedInvoiceMonth,
          accountId: isCardExpense ? '' : accountId,
          toAccountId: type === 'transfer' ? toAccountId : '',
          cardId: paymentMode === 'card' && type === 'expense' ? cardId : '',
          categoryId: type === 'transfer' ? '' : useSplits ? 'multi' : categoryId,
          subcategory: type === 'transfer' || useSplits ? '' : subcategory,
          splits: preparedSplits,
          tags,
          recurrence: installments > 1 ? 'none' : recurrence,
          installments,
          repeatMonths,
          notes,
          attachmentUrl: attachmentUrl.trim(),
        },
        cards,
        editing ?? undefined,
        willReparcelSeries ? existingGroupTxs : undefined,
      );
      notify(
        willReparcelSeries
          ? 'Parcelamento da série atualizado.'
          : willConvertToInstallments
            ? `Lançamento parcelado em ${installments}x.`
            : editing
              ? 'Lançamento atualizado.'
              : 'Lançamento registrado.',
      );
      onClose();
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const addSplitRow = () => {
    const used = new Set(splits.map((s) => s.categoryId));
    const nextCat = filteredCategories.find((c) => !used.has(c.id)) || filteredCategories[0];
    setSplits((prev) => [
      ...prev,
      { categoryId: nextCat?.id || '', amountStr: '', subcategory: '' },
    ]);
  };

  const toggleSplitMode = () => {
    if (!useSplits && splits.length === 0) {
      const first = filteredCategories[0]?.id || '';
      const second = filteredCategories[1]?.id || first;
      const half = Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundMoney(parsedAmount / 2) : 0;
      const rest = Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundMoney(parsedAmount - half) : 0;
      setSplits([
        { categoryId: first, amountStr: half ? formatMoneyInput(half) : '', subcategory: '' },
        { categoryId: second, amountStr: rest ? formatMoneyInput(rest) : '', subcategory: '' },
      ]);
    }
    setUseSplits((prev) => !prev);
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 dark:focus:border-emerald-500 outline-none';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar lançamento' : 'Novo lançamento'}
      subtitle={
        paymentMode === 'card' && type === 'expense' && estimatedInvoiceMonth
          ? `Será lançado na fatura de ${formatMonthLabel(estimatedInvoiceMonth)}`
          : undefined
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Type switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              ['expense', 'Despesa'],
              ['income', 'Receita'],
              ['transfer', 'Transferência'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setType(val);
                if (val !== 'expense') setPaymentMode('account');
                if (val === 'transfer') {
                  setUseSplits(false);
                  setSplits([]);
                  return;
                }
                const nextCats = categories.filter(
                  (c) => !c.archived && c.kind === (val === 'income' ? 'income' : 'expense'),
                );
                if (!nextCats.some((c) => c.id === categoryId)) {
                  setCategoryId(nextCats[0]?.id || '');
                  setSubcategory('');
                }
                if (splits.length > 0) {
                  setSplits((prev) =>
                    prev.map((s) =>
                      nextCats.some((c) => c.id === s.categoryId)
                        ? s
                        : { ...s, categoryId: nextCats[0]?.id || '', subcategory: '' },
                    ),
                  );
                }
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                type === val
                  ? val === 'expense'
                    ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-xs'
                    : val === 'income'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Amount & Date */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-amount" className={labelCls}>
              Valor{' '}
              {installments > 1 && !isEditingSeries
                ? '(total)'
                : isEditingSeries
                  ? `(parcela ${editing?.installmentIndex}/${editing?.installmentTotal})`
                  : ''}
            </label>
            <MoneyInput
              id="tx-amount"
              value={amountStr}
              onChange={setAmountStr}
              currency={currency}
              placeholder="0,00"
              inputClassName="text-base font-semibold"
              required={
                !(
                  editing &&
                  isEditingSeries &&
                  installments !== editing.installmentTotal &&
                  reparcelAmountMode === 'groupTotal' &&
                  existingGroupTotal > 0
                )
              }
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="tx-date" className={labelCls}>
              Data
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputCls} tabular-nums`}
              required
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label htmlFor="tx-desc" className={labelCls}>
            Descrição
          </label>
          <input
            id="tx-desc"
            type="text"
            maxLength={120}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              type === 'income'
                ? 'Ex.: Salário, Projeto freelance'
                : type === 'transfer'
                  ? 'Ex.: Reserva de emergência'
                  : 'Ex.: Supermercado, Aluguel, Farmácia'
            }
            className={inputCls}
            required
          />
        </div>

        {/* Account / Card selection */}
        {type === 'transfer' ? (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-from" className={labelCls}>
                Conta de origem
              </label>
              <select
                id="tx-from"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputCls}
              >
                <option value="">Selecione...</option>
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tx-to" className={labelCls}>
                Conta de destino
              </label>
              <select
                id="tx-to"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className={inputCls}
              >
                <option value="">Selecione...</option>
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {type === 'expense' && activeCards.length > 0 && (
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMode"
                    checked={paymentMode === 'account'}
                    onChange={() => setPaymentMode('account')}
                    className="accent-emerald-700"
                  />
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    Conta bancária / dinheiro
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMode"
                    checked={paymentMode === 'card'}
                    onChange={() => setPaymentMode('card')}
                    className="accent-emerald-700"
                  />
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    Cartão de crédito
                  </span>
                </label>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              {paymentMode === 'card' && type === 'expense' ? (
                <div>
                  <label htmlFor="tx-card" className={labelCls}>
                    Cartão de crédito
                  </label>
                  <select
                    id="tx-card"
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                    className={inputCls}
                  >
                    {activeCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.lastFour ? `•••• ${c.lastFour}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label htmlFor="tx-acc" className={labelCls}>
                    Conta
                  </label>
                  <select
                    id="tx-acc"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className={inputCls}
                  >
                    {activeAccounts.length === 0 && (
                      <option value="">Cadastre uma conta primeiro</option>
                    )}
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!(paymentMode === 'card' && type === 'expense') && (
                <div>
                  <label htmlFor="tx-status" className={labelCls}>
                    Situação
                  </label>
                  <select
                    id="tx-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                    className={inputCls}
                  >
                    <option value="paid">{type === 'income' ? 'Recebido' : 'Pago / Efetivado'}</option>
                    <option value="pending">Pendente</option>
                  </select>
                </div>
              )}
              {paymentMode === 'card' && type === 'expense' && (
                <div>
                  <label className={labelCls}>Fatura prevista</label>
                  <div className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 tabular-nums">
                    {estimatedInvoiceMonth ? formatMonthLabel(estimatedInvoiceMonth) : '—'}
                    {selectedCard && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {' '}· vence dia {selectedCard.dueDay}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Categories & Multi-category split */}
        {type !== 'transfer' && (
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Categorização
              </span>
              <button
                type="button"
                onClick={toggleSplitMode}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {useSplits ? 'Usar categoria única' : 'Dividir em multicategorias'}
              </button>
            </div>

            {!useSplits ? (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="tx-cat" className={labelCls}>
                    Categoria
                  </label>
                  <select
                    id="tx-cat"
                    value={categoryId}
                    onChange={(e) => {
                      setCategoryId(e.target.value);
                      setSubcategory('');
                    }}
                    className={inputCls}
                  >
                    <option value="">Sem categoria</option>
                    {filteredCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-sub" className={labelCls}>
                    Subcategoria
                  </label>
                  <select
                    id="tx-sub"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    className={inputCls}
                    disabled={!selectedCategory || selectedCategory.subcategories.length === 0}
                  >
                    <option value="">Nenhuma</option>
                    {(selectedCategory?.subcategories || []).map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {splits.map((s, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      aria-label={`Categoria ${idx + 1}`}
                      value={s.categoryId}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, categoryId: e.target.value } : item,
                          ),
                        )
                      }
                      className={`${inputCls} col-span-6`}
                    >
                      {filteredCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <MoneyInput
                      compact
                      ariaLabel={`Valor ${idx + 1}`}
                      value={s.amountStr}
                      onChange={(val) =>
                        setSplits((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, amountStr: val } : item)),
                        )
                      }
                      currency={currency}
                      placeholder="0,00"
                      className="col-span-5"
                    />
                    <button
                      type="button"
                      onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remover divisão"
                      className="col-span-1 p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    onClick={addSplitRow}
                    disabled={splits.length >= 10}
                    className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar categoria
                  </button>
                  <span
                    className={`tabular-nums font-medium ${
                      Number.isFinite(parsedAmount) && Math.abs(splitsSum - roundMoney(parsedAmount)) <= 0.009
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    Soma: {formatCurrency(splitsSum, currency)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Recurrence & Installments */}
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-inst" className={labelCls}>
                Parcelas
              </label>
              <input
                id="tx-inst"
                type="number"
                min={1}
                max={60}
                value={installments}
                onChange={(e) => {
                  const next = Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1)));
                  setInstallments(next);
                  if (next > 1) setRecurrence('none');
                }}
                className={`${inputCls} tabular-nums`}
              />
              {isEditingSeries && editing && installments === editing.installmentTotal && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Parcela {editing.installmentIndex} de {editing.installmentTotal}
                  {existingGroupTotal > 0
                    ? ` · Total série ${formatCurrency(existingGroupTotal, currency)}`
                    : ''}
                </p>
              )}
              {isEditingSeries && editing && installments !== editing.installmentTotal && (
                <p className="mt-1 text-xs text-teal-700 dark:text-cyan-400 tabular-nums font-medium">
                  {installments === 1
                    ? `Unificar em compra única de ${formatCurrency(
                        reparcelAmountMode === 'groupTotal' && existingGroupTotal > 0
                          ? existingGroupTotal
                          : parsedAmount || 0,
                        currency,
                      )}`
                    : `Re-parcelar em ${installments}× de ${formatCurrency(
                        (reparcelAmountMode === 'groupTotal' && existingGroupTotal > 0
                          ? existingGroupTotal
                          : parsedAmount || 0) / installments,
                        currency,
                      )}`}
                </p>
              )}
              {!isEditingSeries && installments > 1 && Number.isFinite(parsedAmount) && parsedAmount > 0 && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {installments}× de {formatCurrency(parsedAmount / installments, currency)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="tx-rec" className={labelCls}>
                Recorrência
              </label>
              <select
                id="tx-rec"
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrenceKind)}
                className={inputCls}
                disabled={installments > 1}
              >
                {Object.entries(RECURRENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              {recurrence === 'monthly' && installments === 1 && !isEditingSeries && (
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>Repetir por</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={repeatMonths}
                    onChange={(e) =>
                      setRepeatMonths(Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 1))))
                    }
                    className="w-16 px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-nums"
                  />
                  <span>mês(es)</span>
                </div>
              )}
            </div>
          </div>

          {isEditingSeries && editing && installments !== editing.installmentTotal && existingGroupTotal > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <p className="font-medium text-slate-700 dark:text-slate-200">
                Você alterou o número de parcelas de {editing.installmentTotal}× para {installments}×. Qual valor deseja distribuir?
              </p>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="radio"
                  name="reparcelAmountMode"
                  checked={reparcelAmountMode === 'groupTotal'}
                  onChange={() => setReparcelAmountMode('groupTotal')}
                  className="accent-emerald-700"
                />
                <span>
                  Total atual da série ({formatCurrency(existingGroupTotal, currency)})
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="radio"
                  name="reparcelAmountMode"
                  checked={reparcelAmountMode === 'entered'}
                  onChange={() => setReparcelAmountMode('entered')}
                  className="accent-emerald-700"
                />
                <span>
                  Valor digitado acima ({formatCurrency(Number.isFinite(parsedAmount) ? parsedAmount : 0, currency)})
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Tags, notes & receipt URL */}
        <div className="grid sm:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-4">
          <div>
            <label htmlFor="tx-tags" className={labelCls}>
              Tags (separadas por vírgula)
            </label>
            <input
              id="tx-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="viagem, reembolso, fixo"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="tx-url" className={labelCls}>
              Link do comprovante (opcional)
            </label>
            <input
              id="tx-url"
              type="url"
              value={attachmentUrl}
              onChange={(e) => setAttachmentUrl(e.target.value)}
              placeholder="https://..."
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label htmlFor="tx-notes" className={labelCls}>
            Observações
          </label>
          <textarea
            id="tx-notes"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes adicionais sobre este lançamento..."
            className={inputCls}
          />
        </div>

        {error && (
          <p className="text-sm text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Registrar lançamento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
