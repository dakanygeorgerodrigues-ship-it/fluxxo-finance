import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Copy,
  CreditCard as CreditCardIcon,
  Gauge,
  HandCoins,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Modal } from '../components/Modal';
import { MoneyInput } from '../components/MoneyInput';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useFinance } from '../context/FinanceContext';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import {
  createImportedNotification,
  ignoreImportedNotification,
  importNotificationToLedger,
  removeImportedNotification,
  toggleTransactionStatus,
} from '../lib/financeService';
import { formatCurrency, formatDateBR, formatMoneyInput, parseMoneyInput, roundMoney } from '../lib/format';
import {
  parseNotificationBatch,
  SAMPLE_NOTIFICATION_TEXTS,
  type ParsedBankNotification,
} from '../lib/notificationParser';
import {
  getNotificationPermission,
  requestOSNotificationPermission,
  showDeviceNotification,
} from '../lib/notifications';
import type {
  AppView,
  ImportedNotification,
  TransactionStatus,
  TransactionType,
} from '../types/finance';

interface NotificationsViewProps {
  onNavigate: (view: AppView) => void;
}

type ActiveTab = 'alerts' | 'import';
type AlertFilter = 'all' | 'overdue' | 'today' | 'upcoming' | 'budget';

export function NotificationsView({ onNavigate }: NotificationsViewProps) {
  const {
    user,
    currency,
    hideBalances,
    accounts,
    cards,
    categories,
    transactions,
    automationSettings,
    updateAutomationSettings,
    importedNotifications,
    dueAlerts,
    snoozedAlertCount,
    snoozeAlertToday,
    restoreSnoozedAlerts,
    resendTodayAlerts,
    pendingImportedCount,
    notify,
  } = useFinance();

  const [tab, setTab] = useState<ActiveTab>(
    pendingImportedCount > 0 && dueAlerts.length === 0 ? 'import' : 'alerts',
  );
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission(),
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Import state
  const [rawInput, setRawInput] = useState('');
  const [sourceApp, setSourceApp] = useState('');
  const [importing, setImporting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Review modal state
  const [reviewing, setReviewing] = useState<ImportedNotification | null>(null);
  const [revType, setRevType] = useState<TransactionType>('expense');
  const [revAmount, setRevAmount] = useState('');
  const [revDesc, setRevDesc] = useState('');
  const [revDate, setRevDate] = useState('');
  const [revTarget, setRevTarget] = useState(''); // "acc:ID" or "card:ID"
  const [revToAcc, setRevToAcc] = useState('');
  const [revCat, setRevCat] = useState('');
  const [revStatus, setRevStatus] = useState<TransactionStatus>('paid');
  const [savingReview, setSavingReview] = useState(false);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
  const activeCards = useMemo(() => cards.filter((c) => !c.archived), [cards]);

  const parsedPreview = useMemo(
    () => parseNotificationBatch(rawInput, sourceApp, accounts, cards, categories),
    [rawInput, sourceApp, accounts, cards, categories],
  );

  const groupedAlerts = useMemo(() => {
    const overdue = dueAlerts.filter((a) => a.kind !== 'budget' && a.daysUntilDue < 0);
    const today = dueAlerts.filter((a) => a.kind !== 'budget' && a.daysUntilDue === 0);
    const upcoming = dueAlerts.filter((a) => a.kind !== 'budget' && a.daysUntilDue > 0);
    const budgets = dueAlerts.filter((a) => a.kind === 'budget');
    return { overdue, today, upcoming, budgets };
  }, [dueAlerts]);

  const overdueCount = groupedAlerts.overdue.length;
  const budgetAlertCount = groupedAlerts.budgets.length;

  const visibleSections = useMemo(() => {
    const all = [
      { key: 'overdue' as const, label: 'Em atraso', items: groupedAlerts.overdue },
      { key: 'today' as const, label: 'Vence hoje', items: groupedAlerts.today },
      { key: 'upcoming' as const, label: 'Próximos dias', items: groupedAlerts.upcoming },
      { key: 'budget' as const, label: 'Orçamentos em atenção / estourados', items: groupedAlerts.budgets },
    ];
    const filtered = alertFilter === 'all' ? all : all.filter((s) => s.key === alertFilter);
    return filtered.filter((s) => s.items.length > 0);
  }, [groupedAlerts, alertFilter]);

  const filteredImports = useMemo(() => {
    const sorted = [...importedNotifications].sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    if (statusFilter === 'pending') return sorted.filter((n) => n.status === 'pending');
    if (statusFilter === 'done') {
      return sorted.filter((n) => n.status === 'imported' || n.status === 'auto_imported');
    }
    return sorted;
  }, [importedNotifications, statusFilter]);

  const bridgeUrlTemplate =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?import_text={not_text}&import_app={not_app_name}`
      : '/?import_text={not_text}&import_app={not_app_name}';

  const handleRequestPermission = async () => {
    const res = await requestOSNotificationPermission();
    setPermission(res);
    if (res === 'granted') {
      notify('Notificações ativadas neste dispositivo!');
      await showDeviceNotification({
        title: 'Fluxxo · Alertas ativados',
        body: 'Você receberá avisos de vencimentos próximos e orçamentos neste dispositivo.',
        tag: 'fluxxo-welcome-notif',
        targetView: 'notifications',
        renotify: true,
      });
    } else if (res === 'denied') {
      notify('Permissão bloqueada no navegador. Libere nas configurações do site.', 'error');
    } else if (res === 'unsupported') {
      notify('Este navegador não suporta notificações do sistema.', 'info');
    }
  };

  const handleSendTestNotification = async () => {
    if (permission !== 'granted') {
      await handleRequestPermission();
      return;
    }
    const ok = await showDeviceNotification({
      title: 'Fluxxo · Teste de notificação',
      body:
        dueAlerts.length > 0
          ? `Você tem ${dueAlerts.length} alerta(s) ativo(s) neste momento.`
          : 'Tudo certo! As notificações estão funcionando neste dispositivo.',
      tag: `fluxxo-test-${Date.now()}`,
      targetView: 'notifications',
      renotify: true,
    });
    if (ok) {
      notify('Notificação de teste enviada.');
    } else {
      notify('Não foi possível exibir a notificação agora.', 'error');
    }
  };

  const handleNotifyDueNow = async () => {
    if (permission !== 'granted') {
      await handleRequestPermission();
      return;
    }
    if (dueAlerts.length === 0) return;
    const ok = await resendTodayAlerts();
    if (ok) {
      notify('Alertas de hoje reenviados para este dispositivo.');
    } else {
      notify('Não foi possível enviar os alertas agora.', 'error');
    }
  };

  const handleQuickSettle = async (alertId: string, transactionId?: string) => {
    if (!user || !transactionId) return;
    const tx = transactions.find((t) => t.id === transactionId);
    if (!tx) return;
    setSettlingId(alertId);
    try {
      await toggleTransactionStatus(user.uid, tx);
      notify('Lançamento baixado com sucesso!');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSettlingId(null);
    }
  };

  const patchSettings = async (
    partial: Partial<{
      dueAlertsEnabled: boolean;
      daysBeforeDue: number;
      alertExpenses: boolean;
      alertIncome: boolean;
      alertCards: boolean;
      alertLoans: boolean;
      autoImportEnabled: boolean;
      defaultImportStatus: TransactionStatus;
    }>,
  ) => {
    setSavingPrefs(true);
    try {
      await updateAutomationSettings({
        dueAlertsEnabled: partial.dueAlertsEnabled ?? automationSettings.dueAlertsEnabled,
        daysBeforeDue: partial.daysBeforeDue ?? automationSettings.daysBeforeDue,
        alertExpenses: partial.alertExpenses ?? automationSettings.alertExpenses,
        alertIncome: partial.alertIncome ?? automationSettings.alertIncome,
        alertCards: partial.alertCards ?? automationSettings.alertCards,
        alertLoans: partial.alertLoans ?? automationSettings.alertLoans,
        autoImportEnabled: partial.autoImportEnabled ?? automationSettings.autoImportEnabled,
        defaultImportStatus: partial.defaultImportStatus ?? automationSettings.defaultImportStatus,
      });
      notify('Preferência salva e sincronizada.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const processParsedBatch = async (items: ParsedBankNotification[], autoOverride?: boolean) => {
    if (!user || items.length === 0) return;
    setImporting(true);
    const useAuto = autoOverride ?? automationSettings.autoImportEnabled;
    let added = 0;
    let duplicates = 0;
    const seen = new Set(importedNotifications.map((n) => n.fingerprint));

    try {
      for (const parsed of items) {
        if (seen.has(parsed.fingerprint)) {
          duplicates += 1;
          continue;
        }
        seen.add(parsed.fingerprint);
        await createImportedNotification(
          user.uid,
          {
            rawText: parsed.rawText,
            sourceApp: parsed.sourceApp,
            fingerprint: parsed.fingerprint,
            parsedType: parsed.parsedType,
            amount: parsed.amount,
            description: parsed.description,
            date: parsed.date,
            accountId: parsed.accountId,
            toAccountId: parsed.toAccountId,
            cardId: parsed.cardId,
            categoryId: parsed.categoryId,
            status: 'pending',
          },
          cards,
          useAuto,
          automationSettings.defaultImportStatus,
        );
        added += 1;
      }

      if (added > 0) {
        setRawInput('');
        notify(
          useAuto
            ? `${added} lançamento(s) importado(s) automaticamente no extrato!`
            : `${added} notificação(ões) adicionada(s) para revisão.`,
        );
      } else if (duplicates > 0) {
        notify('Todas as notificações informadas já haviam sido registradas.', 'info');
      }
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        notify('A área de transferência está vazia.', 'info');
        return;
      }
      const nextText = rawInput ? `${rawInput}\n${text.trim()}` : text.trim();
      setRawInput(nextText);
      if (automationSettings.autoImportEnabled) {
        const parsed = parseNotificationBatch(text.trim(), sourceApp, accounts, cards, categories);
        if (parsed.length > 0) {
          await processParsedBatch(parsed, true);
        }
      } else {
        notify('Texto colado! Confira a prévia abaixo.');
      }
    } catch {
      notify('Não foi possível ler a área de transferência. Cole manualmente com Ctrl+V.', 'info');
    }
  };

  const openReviewModal = (item: ImportedNotification) => {
    setReviewing(item);
    setRevType(item.parsedType);
    setRevAmount(formatMoneyInput(item.amount));
    setRevDesc(item.description);
    setRevDate(item.date);
    if (item.cardId) {
      setRevTarget(`card:${item.cardId}`);
    } else if (item.accountId) {
      setRevTarget(`acc:${item.accountId}`);
    } else if (activeAccounts[0]) {
      setRevTarget(`acc:${activeAccounts[0].id}`);
    } else {
      setRevTarget('');
    }
    setRevToAcc(item.toAccountId || activeAccounts.find((a) => a.id !== item.accountId)?.id || '');
    setRevCat(item.categoryId);
    setRevStatus(automationSettings.defaultImportStatus);
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !reviewing) return;
    const amountNum = parseMoneyInput(revAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      notify('Informe um valor válido maior que zero.', 'error');
      return;
    }
    const isCard = revType !== 'transfer' && revTarget.startsWith('card:');
    const targetId = revTarget.replace(/^(card|acc):/, '');
    if (revType === 'transfer') {
      if (!targetId || !revToAcc) {
        notify('Selecione a conta de origem e a conta de destino.', 'error');
        return;
      }
      if (targetId === revToAcc) {
        notify('Escolha contas diferentes para a transferência.', 'error');
        return;
      }
    }
    setSavingReview(true);
    try {
      await importNotificationToLedger(
        user.uid,
        reviewing,
        {
          parsedType: revType,
          amount: roundMoney(amountNum),
          description: revDesc.trim() || reviewing.description,
          date: revDate || reviewing.date,
          accountId: isCard ? '' : targetId,
          toAccountId: revType === 'transfer' ? revToAcc : '',
          cardId: isCard ? targetId : '',
          categoryId: revType === 'transfer' ? '' : revCat,
          txStatus: revStatus,
        },
        cards,
      );
      notify('Lançamento importado para o extrato!');
      setReviewing(null);
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingReview(false);
    }
  };

  const handleIgnore = async (item: ImportedNotification) => {
    if (!user) return;
    try {
      await ignoreImportedNotification(user.uid, item.id);
      notify('Notificação ignorada.', 'info');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleDelete = async (item: ImportedNotification) => {
    if (!user) return;
    try {
      await removeImportedNotification(user.uid, item.id);
      notify('Registro removido.');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleCopyBridgeUrl = async () => {
    try {
      await navigator.clipboard.writeText(bridgeUrlTemplate);
      setCopiedUrl(true);
      notify('Link de integração copiado!');
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      notify('Selecione e copie o link manualmente.', 'info');
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-cyan-600 dark:focus:border-cyan-400';

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name || '';
  const getCardName = (id: string) => cards.find((c) => c.id === id)?.name || '';
  const getCategoryName = (id: string) => categories.find((c) => c.id === id)?.name || '';

  return (
    <div className="space-y-6">
      {/* Top 3-column summary strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Alertas de vencimento
          </p>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              overdueCount > 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {dueAlerts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {overdueCount > 0
              ? `${overdueCount} em atraso`
              : `Janela de ${automationSettings.daysBeforeDue} dia(s)`}
            {budgetAlertCount > 0 ? ` · ${budgetAlertCount} de orçamento` : ''}
            {snoozedAlertCount > 0 ? ` · ${snoozedAlertCount} silenciado(s)` : ''}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Notificações para revisão
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-teal-700 dark:text-cyan-400">
            {pendingImportedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {importedNotifications.length} registrada(s) no histórico
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Avisos neste dispositivo
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {permission === 'granted' ? (
                <>
                  <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Ativados</span>
                </>
              ) : permission === 'denied' ? (
                <>
                  <BellOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>Bloqueados no navegador</span>
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Aguardando ativação</span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {permission !== 'granted' ? (
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-3 py-1.5 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
              >
                Ativar alertas
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSendTestNotification}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Testar neste aparelho
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </div>
      </div>

      {/* Mode tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'alerts'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Vencimentos ({dueAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'import'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Importar notificações ({pendingImportedCount})
          </button>
        </div>

        {tab === 'alerts' && dueAlerts.length > 0 && permission === 'granted' && (
          <button
            type="button"
            onClick={handleNotifyDueNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" />
            Reenviar alertas de hoje
          </button>
        )}
      </div>

      {tab === 'alerts' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Upcoming due list */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Próximos vencimentos, pendências e orçamentos
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Contas, recebimentos, faturas, empréstimos e limites mensais
                  </p>
                </div>
                {snoozedAlertCount > 0 && (
                  <button
                    type="button"
                    onClick={restoreSnoozedAlerts}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Mostrar silenciados hoje ({snoozedAlertCount})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'Todos', dueAlerts.length],
                    ['overdue', 'Atrasados', groupedAlerts.overdue.length],
                    ['today', 'Hoje', groupedAlerts.today.length],
                    ['upcoming', 'Próximos', groupedAlerts.upcoming.length],
                    ['budget', 'Orçamentos', groupedAlerts.budgets.length],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAlertFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      alertFilter === key
                        ? 'bg-teal-50 text-teal-800 dark:bg-cyan-950/60 dark:text-cyan-200'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
            </div>

            {visibleSections.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-9 h-9 mx-auto text-emerald-500 mb-3" />
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {dueAlerts.length === 0
                    ? `Tudo tranquilo nos próximos ${automationSettings.daysBeforeDue} dia(s)`
                    : 'Nenhum alerta neste filtro'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {dueAlerts.length === 0
                    ? 'Nenhum vencimento ou limite crítico encontrado agora.'
                    : 'Troque o filtro acima para ver outros alertas ativos.'}
                </p>
                {snoozedAlertCount > 0 && dueAlerts.length === 0 && (
                  <button
                    type="button"
                    onClick={restoreSnoozedAlerts}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Mostrar silenciados hoje ({snoozedAlertCount})
                  </button>
                )}
              </div>
            ) : (
              <div>
                {visibleSections.map((section) => (
                  <div key={section.key}>
                    <div
                      className={`px-5 py-2 text-[11px] font-semibold uppercase tracking-wide border-y border-slate-100 dark:border-slate-800 first:border-t-0 ${
                        section.key === 'overdue'
                          ? 'bg-rose-50/60 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300'
                          : section.key === 'today'
                            ? 'bg-amber-50/60 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300'
                            : section.key === 'budget'
                              ? 'bg-slate-50 text-slate-600 dark:bg-slate-800/50 dark:text-slate-300'
                              : 'bg-cyan-50/40 text-teal-800 dark:bg-cyan-950/20 dark:text-cyan-300'
                      }`}
                    >
                      {section.label} ({section.items.length})
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {section.items.map((item) => {
                        const isBudget = item.kind === 'budget';
                        const overdue = !isBudget && item.daysUntilDue < 0;
                        const today = !isBudget && item.daysUntilDue === 0;
                        const budgetOver = isBudget && (item.percent ?? 0) >= 100;
                        const canSettle = Boolean(
                          item.transactionId &&
                            transactions.some(
                              (t) => t.id === item.transactionId && t.status === 'pending',
                            ),
                        );

                        return (
                          <div
                            key={item.id}
                            className="px-5 py-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors space-y-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => onNavigate(item.targetView)}
                              className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <span
                                  className={`mt-0.5 p-2 rounded-lg shrink-0 ${
                                    overdue || budgetOver
                                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400'
                                      : today || isBudget
                                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                                        : 'bg-cyan-50 text-teal-700 dark:bg-cyan-950/40 dark:text-cyan-300'
                                  }`}
                                >
                                  {isBudget ? (
                                    <Gauge className="w-4 h-4" />
                                  ) : item.kind === 'card' ? (
                                    <CreditCardIcon className="w-4 h-4" />
                                  ) : item.kind === 'loan' ? (
                                    <HandCoins className="w-4 h-4" />
                                  ) : item.kind === 'income' ? (
                                    <ArrowDownLeft className="w-4 h-4" />
                                  ) : overdue ? (
                                    <AlertTriangle className="w-4 h-4" />
                                  ) : (
                                    <ArrowUpRight className="w-4 h-4" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {item.title}
                                  </p>
                                  <p
                                    className={`text-xs mt-0.5 tabular-nums ${
                                      overdue || budgetOver
                                        ? 'text-rose-700 dark:text-rose-400 font-medium'
                                        : today || isBudget
                                          ? 'text-amber-700 dark:text-amber-400 font-medium'
                                          : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {isBudget && item.percent !== undefined
                                      ? `${Math.round(item.percent)}% usado · ${item.subtitle}`
                                      : `${item.subtitle} · ${formatDateBR(item.dueDate)}`}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                                  item.kind === 'income'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : overdue || budgetOver
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {formatCurrency(item.amount, currency, hideBalances)}
                              </span>
                            </button>

                            <div className="flex flex-wrap items-center justify-end gap-2 pl-11">
                              {canSettle && (
                                <button
                                  type="button"
                                  disabled={settlingId === item.id}
                                  onClick={() => handleQuickSettle(item.id, item.transactionId)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 rounded-md cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  {settlingId === item.id ? 'Baixando...' : 'Baixar agora'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  snoozeAlertToday(item.id);
                                  notify('Alerta silenciado até amanhã neste aparelho.', 'info');
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                Lembrar amanhã
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Synced alert settings */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Preferências de alerta
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sincronizadas na sua conta entre PC e celular. Cada aparelho exibe o alerta ao
                abrir o Fluxxo.
              </p>
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Alertas de vencimento ativos
              </span>
              <input
                type="checkbox"
                checked={automationSettings.dueAlertsEnabled}
                disabled={savingPrefs}
                onChange={(e) => patchSettings({ dueAlertsEnabled: e.target.checked })}
                className="w-4 h-4 accent-cyan-600"
              />
            </label>

            <div>
              <label
                htmlFor="notif-days"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Avisar com antecedência de
              </label>
              <select
                id="notif-days"
                value={automationSettings.daysBeforeDue}
                disabled={savingPrefs || !automationSettings.dueAlertsEnabled}
                onChange={(e) => patchSettings({ daysBeforeDue: Number(e.target.value) })}
                className={inputCls}
              >
                <option value={0}>No dia do vencimento</option>
                <option value={1}>1 dia antes</option>
                <option value={2}>2 dias antes</option>
                <option value={3}>3 dias antes</option>
                <option value={5}>5 dias antes</option>
                <option value={7}>7 dias antes</option>
                <option value={15}>15 dias antes</option>
              </select>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tipos monitorados
              </p>
              {(
                [
                  ['alertExpenses', 'Contas e despesas pendentes'],
                  ['alertIncome', 'Recebimentos pendentes'],
                  ['alertCards', 'Faturas de cartão de crédito'],
                  ['alertLoans', 'Parcelas de empréstimos'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={automationSettings[key]}
                    disabled={savingPrefs || !automationSettings.dueAlertsEnabled}
                    onChange={(e) => patchSettings({ [key]: e.target.checked })}
                    className="w-4 h-4 accent-cyan-600"
                  />
                </label>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed space-y-2">
              <p>
                <strong>No PC:</strong> mantenha as notificações liberadas para o Fluxxo no Chrome,
                Edge ou Firefox.
              </p>
              <p>
                <strong>No celular (Android / iPhone):</strong> instale o Fluxxo na tela de início
                para ativar alertas nativos do sistema operacional.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Auto-import configuration strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 mt-0.5 text-teal-600 dark:text-cyan-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Importação automática de notificações
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
                  Quando ativada, qualquer notificação recebida (via compartilhar no Android,
                  MacroDroid/Tasker ou colagem) já cria o lançamento direto no extrato sem precisar
                  confirmar cada item.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <select
                aria-label="Status padrão ao importar"
                value={automationSettings.defaultImportStatus}
                disabled={savingPrefs}
                onChange={(e) =>
                  patchSettings({ defaultImportStatus: e.target.value as TransactionStatus })
                }
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="paid">Lançar como efetivado</option>
                <option value="pending">Lançar como pendente</option>
              </select>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={automationSettings.autoImportEnabled}
                  disabled={savingPrefs}
                  onChange={(e) => patchSettings({ autoImportEnabled: e.target.checked })}
                  className="w-4 h-4 accent-cyan-600"
                />
                <span>
                  {automationSettings.autoImportEnabled ? 'Automático ligado' : 'Revisão manual'}
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Reader / Paste box & live preview */}
            <div className="lg:col-span-6 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Ler notificação do banco
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Cole uma ou várias notificações (uma por linha) de compras, Pix ou
                      transferências.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Colar
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="ntf-source"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    App ou banco de origem (opcional — detectado automaticamente)
                  </label>
                  <input
                    id="ntf-source"
                    type="text"
                    maxLength={60}
                    value={sourceApp}
                    onChange={(e) => setSourceApp(e.target.value)}
                    placeholder="Ex.: Nubank, Itaú, Inter, Mercado Pago"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label
                    htmlFor="ntf-raw"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Texto da notificação
                  </label>
                  <textarea
                    id="ntf-raw"
                    rows={4}
                    value={rawInput}
                    onChange={(e) => setRawInput(e.target.value)}
                    placeholder="Ex.: Nubank: Compra de R$ 68,90 aprovada em iFood no cartão de crédito final 1234"
                    className={`${inputCls} resize-y`}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Testar formato:</span>
                    {SAMPLE_NOTIFICATION_TEXTS.map((sample, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setRawInput((prev) => (prev ? `${prev}\n${sample}` : sample))
                        }
                        className="text-teal-700 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        {idx === 0 ? 'Compra cartão' : idx === 1 ? 'Pix recebido' : 'Pix enviado'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live parsed preview */}
                {parsedPreview.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Prévia identificada ({parsedPreview.length})
                    </p>
                    {parsedPreview.map((p, i) => {
                      const origin = p.cardId
                        ? `Cartão: ${getCardName(p.cardId)}`
                        : p.accountId
                          ? `Conta: ${getAccountName(p.accountId)}`
                          : 'Sem conta definida';
                      const catName = p.categoryId ? getCategoryName(p.categoryId) : 'Sem categoria';
                      return (
                        <div
                          key={`${p.fingerprint}_${i}`}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {p.description}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {p.parsedType === 'income'
                                ? 'Receita'
                                : p.parsedType === 'transfer'
                                  ? 'Transferência'
                                  : 'Despesa'}{' '}
                              · {origin} · {catName} · {formatDateBR(p.date)}
                            </p>
                          </div>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                              p.parsedType === 'income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : p.parsedType === 'transfer'
                                  ? 'text-cyan-700 dark:text-cyan-400'
                                  : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {p.parsedType === 'income' ? '+' : p.parsedType === 'expense' ? '-' : ''}
                            {formatCurrency(p.amount, currency, hideBalances)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {parsedPreview.length > 0 && !automationSettings.autoImportEnabled && (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => processParsedBatch(parsedPreview, false)}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Enviar para revisão
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={importing || parsedPreview.length === 0}
                    onClick={() => processParsedBatch(parsedPreview, true)}
                    className="px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {importing
                      ? 'Importando...'
                      : `Importar direto (${parsedPreview.length})`}
                  </button>
                </div>
              </div>

              {/* Android automatic bridge guide */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-2.5">
                  <Smartphone className="w-5 h-5 mt-0.5 text-teal-600 dark:text-cyan-400 shrink-0" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Automação real no celular (Android)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Por segurança do Android e do iOS, nenhum navegador ou app web pode ler
                      silenciosamente as notificações de outros apps (como bancos). Para capturar
                      automaticamente no Android, conecte o <strong>Fluxxo</strong> de duas formas:
                    </p>
                  </div>
                </div>

                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      1. Compartilhar direto para o Fluxxo (mais simples)
                    </p>
                    <p className="mt-0.5">
                      Instale o Fluxxo na tela de início do Android. Depois, ao compartilhar o texto
                      de qualquer notificação ou comprovante, escolha <strong>Fluxxo</strong> na
                      lista de apps.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      2. MacroDroid ou Tasker (leitura automática de notificações)
                    </p>
                    <p className="mt-0.5">
                      Crie uma regra: <em>Gatilho</em> = Notificação recebida dos seus bancos →{' '}
                      <em>Ação</em> = Abrir site (HTTP GET / Browser) com o link abaixo:
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <code className="flex-1 min-w-0 px-3 py-2 text-[11px] font-mono bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-cyan-200 truncate">
                        {bridgeUrlTemplate}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyBridgeUrl}
                        aria-label="Copiar link de automação"
                        className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        {copiedUrl ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Imported notifications inbox & history */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Fila e histórico
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Notificações lidas com proteção contra duplicidade
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      ['all', 'Todas'],
                      ['pending', 'Pendentes'],
                      ['done', 'Importadas'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                        statusFilter === key
                          ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredImports.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Nenhuma notificação nesta visualização ainda.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[640px] overflow-y-auto">
                  {filteredImports.map((item) => {
                    const statusLabel =
                      item.status === 'auto_imported'
                        ? 'Importada auto'
                        : item.status === 'imported'
                          ? 'Importada'
                          : item.status === 'ignored'
                            ? 'Ignorada'
                            : 'Aguardando revisão';
                    return (
                      <div key={item.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex items-start gap-2.5">
                            <span
                              className={`mt-0.5 p-1.5 rounded-md shrink-0 ${
                                item.parsedType === 'income'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                                  : item.parsedType === 'transfer'
                                    ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-400'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400'
                              }`}
                            >
                              {item.parsedType === 'income' ? (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              ) : item.parsedType === 'transfer' ? (
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.description}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {item.sourceApp || 'Notificação'} · {formatDateBR(item.date)} ·{' '}
                                {statusLabel}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                              item.parsedType === 'income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : item.parsedType === 'transfer'
                                  ? 'text-cyan-700 dark:text-cyan-400'
                                  : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {item.parsedType === 'income'
                              ? '+'
                              : item.parsedType === 'expense'
                                ? '-'
                                : ''}
                            {formatCurrency(item.amount, currency, hideBalances)}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 pl-9">
                          “{item.rawText}”
                        </p>

                        <div className="flex flex-wrap items-center justify-end gap-2 pl-9">
                          {item.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openReviewModal(item)}
                                className="px-3 py-1 text-xs font-semibold fluxo-gradient-btn rounded-md cursor-pointer"
                              >
                                Revisar e lançar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleIgnore(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Ignorar
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            aria-label="Excluir registro"
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Review & Import Modal */}
      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title="Revisar e importar lançamento"
      >
        {reviewing && (
          <form onSubmit={handleConfirmReview} className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg">
              {reviewing.rawText}
            </p>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['expense', 'Despesa'],
                  ['income', 'Receita'],
                  ['transfer', 'Transferência'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setRevType(t);
                    if (t === 'transfer') {
                      if (revTarget.startsWith('card:')) {
                        setRevTarget(activeAccounts[0] ? `acc:${activeAccounts[0].id}` : '');
                      }
                      setRevCat('');
                    } else {
                      const expectedKind = t === 'income' ? 'income' : 'expense';
                      const valid = categories.some(
                        (c) => !c.archived && c.id === revCat && c.kind === expectedKind,
                      );
                      if (!valid) setRevCat('');
                    }
                  }}
                  className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                    revType === t
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Descrição
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={revDesc}
                onChange={(e) => setRevDesc(e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Valor
                </label>
                <MoneyInput
                  value={revAmount}
                  onChange={setRevAmount}
                  currency={currency}
                  placeholder="0,00"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Data
                </label>
                <input
                  type="date"
                  required
                  value={revDate}
                  onChange={(e) => setRevDate(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {revType === 'transfer' ? 'Conta de origem' : 'Conta ou cartão'}
              </label>
              <select
                value={revTarget}
                onChange={(e) => setRevTarget(e.target.value)}
                className={inputCls}
              >
                <option value="">Sem conta/cartão</option>
                {activeAccounts.length > 0 && (
                  <optgroup label="Contas">
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={`acc:${a.id}`}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {revType !== 'transfer' && activeCards.length > 0 && (
                  <optgroup label="Cartões de crédito">
                    {activeCards.map((c) => (
                      <option key={c.id} value={`card:${c.id}`}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            {revType === 'transfer' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Conta de destino
                </label>
                <select
                  value={revToAcc}
                  onChange={(e) => setRevToAcc(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Selecione</option>
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Categoria
                </label>
                <select
                  value={revCat}
                  onChange={(e) => setRevCat(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Sem categoria</option>
                  {categories
                    .filter((c) => !c.archived && c.kind === (revType === 'income' ? 'income' : 'expense'))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {!revTarget.startsWith('card:') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Situação no extrato
                </label>
                <select
                  value={revStatus}
                  onChange={(e) => setRevStatus(e.target.value as TransactionStatus)}
                  className={inputCls}
                >
                  <option value="paid">Efetivado</option>
                  <option value="pending">Pendente</option>
                </select>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReviewing(null)}
                className="px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingReview ? 'Importando...' : 'Importar lançamento'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
