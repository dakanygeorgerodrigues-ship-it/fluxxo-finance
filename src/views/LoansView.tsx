import {
  CheckCircle2,
  Clock,
  HandCoins,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { MoneyInput } from '../components/MoneyInput';
import { useFinance } from '../context/FinanceContext';
import { COLOR_PALETTE } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import {
  registerLoanInstallmentPayment,
  removeLoan,
  saveLoan,
  undoLastLoanPayment,
} from '../lib/financeService';
import {
  addMonthsToDate,
  formatCurrency,
  formatDateBR,
  formatMoneyInput,
  getTodayISO,
  parseMoneyInput,
  roundMoney,
  sanitizeMoneyInput,
} from '../lib/format';
import type { Loan, LoanDirection } from '../types/finance';

function computePriceInstallment(
  principal: number,
  monthlyRatePct: number,
  months: number,
): number {
  if (!Number.isFinite(principal) || principal <= 0 || months <= 0) return 0;
  const r = monthlyRatePct / 100;
  if (r <= 0) return roundMoney(principal / months);
  const factor = Math.pow(1 + r, months);
  if (!Number.isFinite(factor) || factor === 1) return roundMoney(principal / months);
  return roundMoney((principal * (r * factor)) / (factor - 1));
}

export function LoansView() {
  const { user, currency, hideBalances, accounts, loans, notify } = useFinance();

  const [filterDir, setFilterDir] = useState<'all' | LoanDirection>('all');
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Loan | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);

  // Create/edit form
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<LoanDirection>('taken');
  const [institution, setInstitution] = useState('');
  const [principalStr, setPrincipalStr] = useState('');
  const [rateStr, setRateStr] = useState('');
  const [totalInstallments, setTotalInstallments] = useState(12);
  const [paidInstallments, setPaidInstallments] = useState(0);
  const [installmentStr, setInstallmentStr] = useState('');
  const [autoCalc, setAutoCalc] = useState(true);
  const [firstDueDate, setFirstDueDate] = useState(getTodayISO());
  const [defaultAccountId, setDefaultAccountId] = useState('');
  const [color, setColor] = useState(COLOR_PALETTE[2]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Payment modal
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [recordInLedger, setRecordInLedger] = useState(true);
  const [payError, setPayError] = useState('');

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);

  const visibleLoans = useMemo(
    () =>
      loans
        .filter((l) => (filterDir === 'all' ? true : l.direction === filterDir))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [loans, filterDir],
  );

  useEffect(() => {
    if (visibleLoans.length > 0 && !visibleLoans.some((l) => l.id === selectedLoanId)) {
      setSelectedLoanId(visibleLoans[0].id);
    }
  }, [visibleLoans, selectedLoanId]);

  // Auto-calculate Price installment whenever principal, rate, or total installments change
  useEffect(() => {
    if (!modalOpen || !autoCalc) return;
    const p = parseMoneyInput(principalStr);
    const r = rateStr.trim() === '' ? 0 : parseMoneyInput(rateStr);
    if (Number.isFinite(p) && p > 0 && totalInstallments > 0) {
      const calc = computePriceInstallment(p, Number.isFinite(r) && r > 0 ? r : 0, totalInstallments);
      setInstallmentStr(calc > 0 ? formatMoneyInput(calc) : '');
    } else {
      setInstallmentStr('');
    }
  }, [modalOpen, autoCalc, principalStr, rateStr, totalInstallments]);

  const activeLoan = useMemo(
    () => visibleLoans.find((l) => l.id === selectedLoanId) || visibleLoans[0],
    [visibleLoans, selectedLoanId],
  );

  const summary = useMemo(() => {
    let totalToPay = 0;
    let totalToReceive = 0;
    let monthlyDebt = 0;
    for (const l of loans) {
      if (l.archived) continue;
      const remainingCount = Math.max(0, l.totalInstallments - l.paidInstallments);
      const remainingAmt = roundMoney(remainingCount * l.installmentAmount);
      if (l.direction === 'taken') {
        totalToPay = roundMoney(totalToPay + remainingAmt);
        if (remainingCount > 0) monthlyDebt = roundMoney(monthlyDebt + l.installmentAmount);
      } else {
        totalToReceive = roundMoney(totalToReceive + remainingAmt);
      }
    }
    return { totalToPay, totalToReceive, monthlyDebt };
  }, [loans]);

  const schedule = useMemo(() => {
    if (!activeLoan) return [];
    const today = getTodayISO();
    return Array.from({ length: activeLoan.totalInstallments }, (_, idx) => {
      const num = idx + 1;
      const dueDate = addMonthsToDate(activeLoan.firstDueDate, idx);
      const paid = num <= activeLoan.paidInstallments;
      const isNext = !paid && num === activeLoan.paidInstallments + 1;
      const overdue = !paid && dueDate < today;
      return {
        number: num,
        dueDate,
        amount: activeLoan.installmentAmount,
        paid,
        isNext,
        overdue,
      };
    });
  }, [activeLoan]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDirection('taken');
    setInstitution('');
    setPrincipalStr('');
    setRateStr('');
    setTotalInstallments(12);
    setPaidInstallments(0);
    setInstallmentStr('');
    setAutoCalc(true);
    setFirstDueDate(getTodayISO());
    setDefaultAccountId(activeAccounts[0]?.id || '');
    setColor(COLOR_PALETTE[2]);
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (loan: Loan) => {
    setEditing(loan);
    setName(loan.name);
    setDirection(loan.direction);
    setInstitution(loan.institution);
    setPrincipalStr(formatMoneyInput(loan.principalAmount));
    setRateStr(
      loan.monthlyInterestRate > 0 ? String(loan.monthlyInterestRate).replace('.', ',') : '',
    );
    setTotalInstallments(loan.totalInstallments);
    setPaidInstallments(loan.paidInstallments);
    setInstallmentStr(formatMoneyInput(loan.installmentAmount));
    setAutoCalc(false);
    setFirstDueDate(loan.firstDueDate);
    setDefaultAccountId(loan.defaultAccountId);
    setColor(loan.color);
    setNotes(loan.notes);
    setError('');
    setModalOpen(true);
  };

  const openPayModal = (loan: Loan) => {
    setPayAccountId(
      activeAccounts.some((a) => a.id === loan.defaultAccountId)
        ? loan.defaultAccountId
        : activeAccounts[0]?.id || '',
    );
    setPayAmountStr(formatMoneyInput(loan.installmentAmount));
    setPayDate(getTodayISO());
    setRecordInLedger(activeAccounts.length > 0);
    setPayError('');
    setPayModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');

    const principal = parseMoneyInput(principalStr);
    const rate = rateStr.trim() === '' ? 0 : parseMoneyInput(rateStr);
    const instAmount = parseMoneyInput(installmentStr);

    if (!name.trim()) {
      setError('Informe o nome do empréstimo ou financiamento.');
      return;
    }
    if (!Number.isFinite(principal) || principal <= 0) {
      setError('Informe um valor principal válido.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0) {
      setError('Informe uma taxa de juros válida.');
      return;
    }
    if (!Number.isFinite(instAmount) || instAmount <= 0) {
      setError('Informe um valor de parcela válido.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)) {
      setError('Informe a data da primeira parcela.');
      return;
    }

    const cleanTotal = Math.max(1, Math.min(480, Math.round(totalInstallments)));
    setSaving(true);
    try {
      const id = await saveLoan(
        user.uid,
        {
          name: name.trim(),
          direction,
          institution: institution.trim(),
          principalAmount: roundMoney(principal),
          monthlyInterestRate: Number.isFinite(rate) && rate >= 0 ? rate : 0,
          installmentAmount: roundMoney(instAmount),
          totalInstallments: cleanTotal,
          paidInstallments: Math.max(0, Math.min(cleanTotal, Math.round(paidInstallments))),
          firstDueDate,
          defaultAccountId,
          color,
          notes: notes.trim(),
          archived: editing ? editing.archived : false,
        },
        editing?.id,
      );
      if (filterDir !== 'all' && filterDir !== direction) {
        setFilterDir(direction);
      }
      setSelectedLoanId(id);
      notify(editing ? 'Contrato atualizado.' : 'Empréstimo cadastrado.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePayInstallment = async (e: FormEvent) => {
    e.preventDefault();
    setPayError('');
    if (!user || !activeLoan) return;
    const amt = parseMoneyInput(payAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Informe um valor válido maior que zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
      setPayError('Informe uma data válida.');
      return;
    }
    if (recordInLedger && !payAccountId) {
      setPayError('Selecione uma conta para registrar no extrato.');
      return;
    }
    setSaving(true);
    try {
      await registerLoanInstallmentPayment(
        user.uid,
        activeLoan,
        payAccountId,
        roundMoney(amt),
        payDate,
        activeLoan.paidInstallments + 1,
        recordInLedger && Boolean(payAccountId),
      );
      notify(
        activeLoan.direction === 'taken'
          ? 'Pagamento de parcela registrado.'
          : 'Recebimento de parcela registrado.',
      );
      setPayModalOpen(false);
    } catch (err) {
      setPayError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUndoLast = async () => {
    if (!user || !activeLoan || activeLoan.paidInstallments <= 0) return;
    try {
      await undoLastLoanPayment(user.uid, activeLoan);
      notify(
        'Última parcela reaberta. Se ela foi lançada no extrato, remova o lançamento manualmente.',
        'info',
      );
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleDeleteLoan = async (loan: Loan) => {
    if (!user) return;
    try {
      await removeLoan(user.uid, loan.id);
      notify('Contrato excluído.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  const activeTotalContract = activeLoan
    ? roundMoney(activeLoan.installmentAmount * activeLoan.totalInstallments)
    : 0;
  const activeRemaining = activeLoan
    ? roundMoney(Math.max(0, activeLoan.totalInstallments - activeLoan.paidInstallments) * activeLoan.installmentAmount)
    : 0;
  const activeInterestTotal = activeLoan
    ? roundMoney(Math.max(0, activeTotalContract - activeLoan.principalAmount))
    : 0;
  const activeFinished = activeLoan
    ? activeLoan.paidInstallments >= activeLoan.totalInstallments
    : false;

  return (
    <div className="space-y-6">
      {/* KPI summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total em dívidas (a pagar)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
            {formatCurrency(summary.totalToPay, currency, hideBalances)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Empréstimos concedidos (a receber)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(summary.totalToReceive, currency, hideBalances)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Parcelas mensais (dívidas ativas)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {formatCurrency(summary.monthlyDebt, currency, hideBalances)}
          </p>
        </div>
      </div>

      {/* Filter & primary action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              ['all', 'Todos'],
              ['taken', 'Dívidas'],
              ['given', 'A receber'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterDir(k)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filterDir === k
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
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo empréstimo
        </button>
      </div>

      {visibleLoans.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <HandCoins className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum empréstimo cadastrado
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Controle financiamentos, empréstimos bancários ou valores emprestados a terceiros com
            cálculo de juros, cronograma de parcelas e baixa integrada ao extrato.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            Cadastrar primeiro empréstimo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left list */}
          <div className="lg:col-span-4 space-y-3">
            {visibleLoans.map((loan) => {
              const selected = activeLoan?.id === loan.id;
              const remainingCount = Math.max(0, loan.totalInstallments - loan.paidInstallments);
              const remainingAmt = roundMoney(remainingCount * loan.installmentAmount);
              const pct =
                loan.totalInstallments > 0
                  ? Math.min(100, Math.round((loan.paidInstallments / loan.totalInstallments) * 100))
                  : 0;
              const isDebt = loan.direction === 'taken';
              return (
                <button
                  key={loan.id}
                  type="button"
                  onClick={() => setSelectedLoanId(loan.id)}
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
                        style={{ backgroundColor: loan.color }}
                      />
                      <span className="font-display text-sm font-semibold truncate">
                        {loan.name}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isDebt ? 'Dívida' : 'A receber'}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <span className={`text-xs ${selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                      Saldo restante
                    </span>
                    <span className="font-mono text-lg font-semibold tabular-nums">
                      {formatCurrency(remainingAmt, currency, hideBalances)}
                    </span>
                  </div>

                  <div className="mt-3 h-1.5 w-full bg-slate-200/40 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full fluxo-gradient-bar"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] tabular-nums ${
                      selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {loan.paidInstallments}/{loan.totalInstallments} pagas · Parcela{' '}
                    {formatCurrency(loan.installmentAmount, currency, hideBalances)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right detail panel */}
          {activeLoan && (
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="p-6 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {activeLoan.name}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {activeLoan.direction === 'taken' ? 'Empréstimo contratado' : 'Empréstimo concedido'}
                        {activeLoan.institution ? ` · ${activeLoan.institution}` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Principal {formatCurrency(activeLoan.principalAmount, currency, hideBalances)} ·{' '}
                      {activeLoan.monthlyInterestRate > 0
                        ? `Juros ${activeLoan.monthlyInterestRate.toFixed(2).replace('.', ',')}% a.m.`
                        : 'Sem juros'}{' '}
                      · 1ª parcela em {formatDateBR(activeLoan.firstDueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(activeLoan)}
                      aria-label="Editar empréstimo"
                      className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLoan(activeLoan)}
                      aria-label="Excluir empréstimo"
                      className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Saldo restante</p>
                    <p
                      className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                        activeLoan.direction === 'taken'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCurrency(activeRemaining, currency, hideBalances)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Valor da parcela</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                      {formatCurrency(activeLoan.installmentAmount, currency, hideBalances)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Juros estimados</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatCurrency(activeInterestTotal, currency, hideBalances)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Progresso</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                      {activeLoan.paidInstallments}/{activeLoan.totalInstallments}
                    </p>
                  </div>
                </div>

                {activeLoan.notes && (
                  <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
                    {activeLoan.notes}
                  </p>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {activeFinished ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      Contrato quitado
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPayModal(activeLoan)}
                      className="px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
                    >
                      {activeLoan.direction === 'taken'
                        ? `Pagar parcela ${activeLoan.paidInstallments + 1}/${activeLoan.totalInstallments}`
                        : `Receber parcela ${activeLoan.paidInstallments + 1}/${activeLoan.totalInstallments}`}
                    </button>
                  )}

                  {activeLoan.paidInstallments > 0 && (
                    <button
                      type="button"
                      onClick={handleUndoLast}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reabrir última parcela
                    </button>
                  )}
                </div>
              </div>

              {/* Installments schedule */}
              <div className="p-6">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Cronograma de parcelas ({activeLoan.totalInstallments})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Total contrato: {formatCurrency(activeTotalContract, currency, hideBalances)}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto pr-1">
                  {schedule.map((row) => (
                    <div
                      key={row.number}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 w-12 shrink-0">
                          {row.number}/{activeLoan.totalInstallments}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatDateBR(row.dueDate)}
                          </p>
                          <p
                            className={`text-[11px] inline-flex items-center gap-1 ${
                              row.paid
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : row.overdue
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : row.isNext
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {row.paid ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" /> Paga
                              </>
                            ) : row.overdue ? (
                              <>
                                <Clock className="w-3 h-3" /> Em atraso
                              </>
                            ) : row.isNext ? (
                              <>
                                <Clock className="w-3 h-3" /> Próxima
                              </>
                            ) : (
                              'A vencer'
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCurrency(row.amount, currency, hideBalances)}
                        </span>
                        {row.isNext && (
                          <button
                            type="button"
                            onClick={() => openPayModal(activeLoan)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md cursor-pointer"
                          >
                            Baixar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Loan Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar empréstimo' : 'Novo empréstimo'}
        subtitle="Use o cálculo automático (Tabela Price) ou informe o valor fixo da parcela"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setDirection('taken')}
              className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                direction === 'taken'
                  ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Peguei emprestado (Dívida)
            </button>
            <button
              type="button"
              onClick={() => setDirection('given')}
              className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                direction === 'given'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Emprestei (A receber)
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="loan-name" className={labelCls}>
                Nome do contrato
              </label>
              <input
                id="loan-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={direction === 'taken' ? 'Ex.: Financiamento veículo' : 'Ex.: Empréstimo João'}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label htmlFor="loan-inst" className={labelCls}>
                {direction === 'taken' ? 'Banco / Credor' : 'Pessoa / Destinatário'}
              </label>
              <input
                id="loan-inst"
                type="text"
                maxLength={60}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Opcional"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="loan-principal" className={labelCls}>
                Valor principal
              </label>
              <MoneyInput
                id="loan-principal"
                value={principalStr}
                onChange={setPrincipalStr}
                currency={currency}
                placeholder="10.000,00"
                required
              />
            </div>
            <div>
              <label htmlFor="loan-rate" className={labelCls}>
                Juros (% a.m.)
              </label>
              <div className="relative">
                <input
                  id="loan-rate"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={rateStr}
                  onChange={(e) => setRateStr(sanitizeMoneyInput(e.target.value, 4))}
                  onBlur={() => {
                    if (!rateStr.trim()) return;
                    const parsed = parseMoneyInput(rateStr);
                    if (!Number.isFinite(parsed) || parsed <= 0) {
                      setRateStr('');
                      return;
                    }
                    setRateStr(
                      parsed.toFixed(4).replace(/\.?0+$/, '').replace('.', ','),
                    );
                  }}
                  placeholder="0,00"
                  className={`${inputCls} pr-8 font-mono tabular-nums`}
                />
                <span
                  aria-hidden="true"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-400 pointer-events-none select-none"
                >
                  %
                </span>
              </div>
            </div>
            <div>
              <label htmlFor="loan-total-inst" className={labelCls}>
                Nº de parcelas
              </label>
              <input
                id="loan-total-inst"
                type="number"
                min={1}
                max={480}
                value={totalInstallments}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(480, Number(e.target.value) || 1));
                  setTotalInstallments(val);
                  if (paidInstallments > val) setPaidInstallments(val);
                }}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="loan-inst-amt" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Valor da parcela
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCalc}
                    onChange={(e) => setAutoCalc(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  Calcular automático
                </label>
              </div>
              <MoneyInput
                id="loan-inst-amt"
                value={installmentStr}
                onChange={(val) => {
                  setAutoCalc(false);
                  setInstallmentStr(val);
                }}
                currency={currency}
                placeholder="0,00"
                inputClassName="font-semibold"
                required
              />
            </div>
            <div>
              <label htmlFor="loan-paid" className={labelCls}>
                Parcelas já pagas
              </label>
              <input
                id="loan-paid"
                type="number"
                min={0}
                max={totalInstallments}
                value={paidInstallments}
                onChange={(e) =>
                  setPaidInstallments(Math.max(0, Math.min(totalInstallments, Number(e.target.value) || 0)))
                }
                className={`${inputCls} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="loan-first-date" className={labelCls}>
                Vencimento da 1ª parcela
              </label>
              <input
                id="loan-first-date"
                type="date"
                value={firstDueDate}
                onChange={(e) => setFirstDueDate(e.target.value)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
            <div>
              <label htmlFor="loan-acc" className={labelCls}>
                Conta padrão
              </label>
              <select
                id="loan-acc"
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

          <div>
            <label htmlFor="loan-notes" className={labelCls}>
              Observações (opcional)
            </label>
            <textarea
              id="loan-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Número do contrato, condições de quitação antecipada..."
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
              {saving ? 'Salvando...' : editing ? 'Salvar' : 'Cadastrar empréstimo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Register installment payment modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={activeLoan?.direction === 'taken' ? 'Registrar pagamento' : 'Registrar recebimento'}
        subtitle={
          activeLoan
            ? `${activeLoan.name} · Parcela ${activeLoan.paidInstallments + 1}/${activeLoan.totalInstallments}`
            : undefined
        }
      >
        <form onSubmit={handlePayInstallment} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lp-amt" className={labelCls}>
                Valor pago / recebido
              </label>
              <MoneyInput
                id="lp-amt"
                value={payAmountStr}
                onChange={setPayAmountStr}
                currency={currency}
                placeholder="0,00"
                inputClassName="font-semibold"
                required
              />
            </div>
            <div>
              <label htmlFor="lp-date" className={labelCls}>
                Data
              </label>
              <input
                id="lp-date"
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
          </div>

          {activeAccounts.length > 0 && (
            <>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordInLedger}
                  onChange={(e) => setRecordInLedger(e.target.checked)}
                  className="accent-emerald-700"
                />
                <span>Lançar automaticamente no Extrato</span>
              </label>

              {recordInLedger && (
                <div>
                  <label htmlFor="lp-acc" className={labelCls}>
                    Conta
                  </label>
                  <select
                    id="lp-acc"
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
              )}
            </>
          )}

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
              {saving ? 'Processando...' : 'Confirmar baixa'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
