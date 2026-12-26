import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  Gauge,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Send,
  Settings,
  Sun,
  Tags,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { SettingsModal } from './components/SettingsModal';
import { ThemePickerButton } from './components/ThemePicker';
import { TransactionModal } from './components/TransactionModal';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { formatUserFriendlyFirestoreError } from './lib/firebase';
import { toggleTransactionStatus } from './lib/financeService';
import { formatCurrency, formatDateBR, formatMonthLabel, getCurrentMonthKey, shiftMonth } from './lib/format';
import {
  getNotificationPermission,
  requestOSNotificationPermission,
  showDeviceNotification,
} from './lib/notifications';
import type { AppView, CurrencyCode, DueAlertItem, Transaction, TransactionType } from './types/finance';
import { AccountsView } from './views/AccountsView';
import { BudgetsView } from './views/BudgetsView';
import { CalendarView } from './views/CalendarView';
import { CardsView } from './views/CardsView';
import { CategoriesView } from './views/CategoriesView';
import { GoalsView } from './views/GoalsView';
import { LoansView } from './views/LoansView';
import { NotificationsView } from './views/NotificationsView';
import { OverviewView } from './views/OverviewView';
import { ReportsView } from './views/ReportsView';
import { TransactionsView } from './views/TransactionsView';

interface NavItem {
  id: AppView;
  label: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Visão geral', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'transactions', label: 'Lançamentos', icon: <ArrowLeftRight className="w-4 h-4" /> },
  { id: 'accounts', label: 'Contas', icon: <Wallet className="w-4 h-4" /> },
  { id: 'cards', label: 'Cartões e faturas', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'loans', label: 'Empréstimos', icon: <HandCoins className="w-4 h-4" /> },
  { id: 'calendar', label: 'Calendário', icon: <CalendarDays className="w-4 h-4" /> },
  { id: 'reports', label: 'Relatórios', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'budgets', label: 'Orçamentos', icon: <Gauge className="w-4 h-4" /> },
  { id: 'goals', label: 'Metas', icon: <Target className="w-4 h-4" /> },
  { id: 'categories', label: 'Categorias', icon: <Tags className="w-4 h-4" /> },
  { id: 'notifications', label: 'Alertas e importação', icon: <Bell className="w-4 h-4" /> },
];

const VIEW_TITLES: Record<AppView, string> = {
  overview: 'Visão geral',
  transactions: 'Lançamentos',
  accounts: 'Contas',
  cards: 'Cartões e faturas',
  loans: 'Empréstimos',
  notifications: 'Alertas e importação',
  calendar: 'Calendário financeiro',
  reports: 'Relatórios',
  budgets: 'Orçamentos mensais',
  goals: 'Metas',
  categories: 'Categorias',
};

function ToastContainer() {
  const { toasts, dismissToast } = useFinance();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm no-print">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-xs font-medium shadow-lg ${
            t.tone === 'error'
              ? 'bg-rose-950 text-rose-50 border-rose-800'
              : t.tone === 'info'
                ? 'bg-slate-900 text-slate-100 border-slate-700'
                : 'bg-emerald-950 text-emerald-50 border-emerald-800'
          }`}
        >
          <span>{t.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Fechar aviso"
            className="opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function HeaderAlertsPopover({
  activeView,
  onNavigate,
}: {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}) {
  const {
    user,
    currency,
    hideBalances,
    transactions,
    dueAlerts,
    snoozedAlertCount,
    snoozeAlertToday,
    restoreSnoozedAlerts,
    resendTodayAlerts,
    pendingImportedCount,
    notificationBadgeCount,
    notify,
  } = useFinance();

  const [open, setOpen] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const urgentAlerts = dueAlerts.slice(0, 5);
  const extraCount = Math.max(0, dueAlerts.length - urgentAlerts.length);

  const handleSettle = async (alert: DueAlertItem) => {
    if (!user || !alert.transactionId) return;
    const tx = transactions.find((t) => t.id === alert.transactionId);
    if (!tx) return;
    setSettlingId(alert.id);
    try {
      await toggleTransactionStatus(user.uid, tx);
      notify('Lançamento baixado!');
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSettlingId(null);
    }
  };

  const handleQuickTestOrResend = async () => {
    let perm = getNotificationPermission();
    if (perm !== 'granted') {
      perm = await requestOSNotificationPermission();
    }
    if (perm === 'denied') {
      notify('Permissão bloqueada no navegador. Libere nas configurações do site.', 'error');
      return;
    }
    if (perm === 'unsupported') {
      notify('Este navegador não suporta notificações do sistema.', 'info');
      return;
    }
    if (dueAlerts.length > 0) {
      const sent = await resendTodayAlerts();
      if (sent) {
        notify('Alertas de hoje reenviados para este dispositivo.');
      } else {
        notify('Não foi possível reenviar os alertas agora.', 'error');
      }
      return;
    }
    const ok = await showDeviceNotification({
      title: 'Fluxxo · Teste de notificação',
      body: 'Tudo certo! As notificações estão funcionando neste dispositivo.',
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

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Alertas e importação de notificações"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Central rápida de alertas"
        className={`relative p-2 rounded-lg border transition-colors cursor-pointer ${
          activeView === 'notifications' || open
            ? 'border-cyan-500/40 bg-cyan-50 text-teal-700 dark:bg-cyan-950/50 dark:text-cyan-300'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Bell className="w-4 h-4" />
        {notificationBadgeCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
            {notificationBadgeCount > 99 ? '99+' : notificationBadgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Central rápida de alertas"
          className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-40 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Central rápida de alertas
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {dueAlerts.length} vencimento(s) · {pendingImportedCount} importação(ões)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar painel de alertas"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {pendingImportedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate('notifications');
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 bg-cyan-50/70 dark:bg-cyan-950/30 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 text-left transition-colors cursor-pointer"
              >
                <span className="text-xs font-semibold text-teal-800 dark:text-cyan-200">
                  {pendingImportedCount} notificação(ões) bancária(s) para revisar
                </span>
                <ChevronRight className="w-4 h-4 text-teal-700 dark:text-cyan-300 shrink-0" />
              </button>
            )}

            {urgentAlerts.length === 0 ? (
              <div className="px-4 py-7 text-center">
                <BellRing className="w-6 h-6 mx-auto text-emerald-500 mb-2" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Nenhum alerta pendente agora
                </p>
                {snoozedAlertCount > 0 && (
                  <button
                    type="button"
                    onClick={restoreSnoozedAlerts}
                    className="mt-2 text-[11px] font-medium text-teal-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    Mostrar silenciados hoje ({snoozedAlertCount})
                  </button>
                )}
              </div>
            ) : (
              urgentAlerts.map((item) => {
                const overdue = item.kind !== 'budget' && item.daysUntilDue < 0;
                const isToday = item.kind !== 'budget' && item.daysUntilDue === 0;
                const canSettle = Boolean(
                  item.transactionId &&
                    transactions.some((t) => t.id === item.transactionId && t.status === 'pending'),
                );
                return (
                  <div key={item.id} className="px-4 py-3 space-y-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onNavigate(item.targetView);
                      }}
                      className="w-full flex items-start justify-between gap-2.5 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 tabular-nums truncate ${
                            item.kind === 'budget'
                              ? (item.percent ?? 0) >= 100
                                ? 'text-rose-700 dark:text-rose-400 font-medium'
                                : 'text-amber-700 dark:text-amber-400 font-medium'
                              : overdue
                                ? 'text-rose-700 dark:text-rose-400 font-medium'
                                : isToday
                                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                                  : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.kind === 'budget' && item.percent !== undefined
                            ? `${Math.round(item.percent)}% usado · ${item.subtitle}`
                            : `${item.subtitle} · ${formatDateBR(item.dueDate)}`}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                          item.kind === 'income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : overdue || (item.kind === 'budget' && (item.percent ?? 0) >= 100)
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatCurrency(item.amount, currency, hideBalances)}
                      </span>
                    </button>
                    <div className="flex items-center justify-end gap-1.5">
                      {canSettle && (
                        <button
                          type="button"
                          disabled={settlingId === item.id}
                          onClick={() => handleSettle(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 rounded-md cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          {settlingId === item.id ? 'Baixando...' : 'Baixar'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          snoozeAlertToday(item.id);
                          notify('Alerta silenciado até amanhã neste aparelho.', 'info');
                        }}
                        title="Lembrar amanhã"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                      >
                        <Clock className="w-3 h-3" />
                        Amanhã
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            {extraCount > 0 && (
              <p className="px-4 py-2 text-[11px] text-center text-slate-500 dark:text-slate-400">
                + {extraCount} alerta(s) na central completa
              </p>
            )}
          </div>

          <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleQuickTestOrResend}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {dueAlerts.length > 0 ? 'Reenviar hoje' : 'Testar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('notifications');
              }}
              className="px-3 py-1.5 text-[11px] font-semibold fluxo-gradient-btn rounded-md cursor-pointer"
            >
              Abrir central completa
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardShell() {
  const {
    user,
    profile,
    authReady,
    dataLoading,
    signOut,
    selectedMonth,
    setSelectedMonth,
    currency,
    setCurrency,
    theme,
    toggleTheme,
    hideBalances,
    toggleHideBalances,
    notificationBadgeCount,
    requestedView,
    clearRequestedView,
  } = useFinance();

  const [view, setView] = useState<AppView>('overview');

  useEffect(() => {
    if (requestedView) {
      setView(requestedView);
      clearRequestedView();
    }
  }, [requestedView, clearRequestedView]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txDefaults, setTxDefaults] = useState<{
    type?: TransactionType;
    date?: string;
    cardId?: string;
    accountId?: string;
  }>({});

  const openNewTransaction = useCallback(
    (opts?: { type?: TransactionType; date?: string; cardId?: string; accountId?: string }) => {
      setEditingTx(null);
      setTxDefaults(opts || {});
      setTxModalOpen(true);
    },
    [],
  );

  const openEditTransaction = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setTxDefaults({});
    setTxModalOpen(true);
  }, []);

  // Keyboard shortcut: press "N" outside inputs to create a new transaction
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        openNewTransaction({ type: 'expense' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openNewTransaction]);

  if (!authReady) {
    return (
      <div className="min-h-screen fluxo-canvas-bg flex items-center justify-center">
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/image_e68c1e6d.png"
            alt="Logo Fluxxo"
            className="w-16 h-16 mx-auto rounded-2xl object-cover shadow-lg ring-1 ring-cyan-400/30"
          />
          <p className="font-display text-lg font-bold fluxo-gradient-text">Fluxxo</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  const currentMonthKey = getCurrentMonthKey();

  return (
    <div className="min-h-screen fluxo-canvas-bg text-slate-900 dark:text-slate-100 flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[248px] shrink-0 fluxo-sidebar-surface border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 overflow-y-auto">
          <div className="flex items-center justify-between mb-7">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/image_e68c1e6d.png"
                alt="Logo Fluxxo"
                className="w-9 h-9 rounded-xl object-cover shrink-0 shadow-sm ring-1 ring-cyan-500/20"
              />
              <div className="min-w-0">
                <p className="font-display text-lg font-extrabold tracking-tight leading-none fluxo-gradient-text whitespace-nowrap">
                  Fluxxo
                </p>
                <p className="mt-1 text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Controle suas finanças
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Fechar menu"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setView(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'fluxo-nav-active'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 hover:bg-slate-100/80 dark:hover:text-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className={active ? 'fluxo-accent-text' : 'text-slate-400 dark:text-slate-500'}>
                    {item.icon}
                  </span>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.id === 'notifications' && notificationBadgeCount > 0 && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
                      {notificationBadgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer Controls */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <select
              aria-label="Moeda principal"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="BRL">BRL (R$)</option>
              <option value="USD">USD (US$)</option>
              <option value="EUR">EUR (€)</option>
            </select>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleHideBalances}
                aria-label={hideBalances ? 'Mostrar valores' : 'Ocultar valores'}
                title={hideBalances ? 'Mostrar valores' : 'Ocultar valores'}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {hideBalances ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
              <ThemePickerButton placement="top-right" />
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
                title={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setSettingsOpen(true);
              }}
              aria-label="Editar perfil e configurações da conta"
              title="Configurações da conta"
              className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 -ml-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {profile?.displayName || user.displayName || 'Usuário'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={signOut}
              aria-label="Sair"
              title="Sair da conta"
              className="p-2 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 sm:h-16 fluxo-header-surface border-b border-slate-200/80 dark:border-slate-800/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menu"
              className="p-2 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 truncate">
              {VIEW_TITLES[view]}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Month navigator */}
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                aria-label="Mês anterior"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                title="Voltar para o mês atual"
                className="px-1.5 sm:px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer tabular-nums"
              >
                <span className="hidden sm:inline">{formatMonthLabel(selectedMonth)}</span>
                <span className="sm:hidden">{formatMonthLabel(selectedMonth, true)}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                aria-label="Próximo mês"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <HeaderAlertsPopover activeView={view} onNavigate={setView} />

            <button
              type="button"
              onClick={() => openNewTransaction({ type: 'expense' })}
              aria-label="Novo lançamento"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Novo lançamento</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1380px] w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                ))}
              </div>
              <div className="h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl" />
            </div>
          ) : (
            <>
              {view === 'overview' && (
                <OverviewView
                  onNavigate={setView}
                  onNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                />
              )}
              {view === 'transactions' && (
                <TransactionsView onEdit={openEditTransaction} onNew={openNewTransaction} />
              )}
              {view === 'accounts' && <AccountsView onNewTransaction={openNewTransaction} />}
              {view === 'cards' && (
                <CardsView
                  onNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                />
              )}
              {view === 'loans' && <LoansView />}
              {view === 'notifications' && <NotificationsView onNavigate={setView} />}
              {view === 'calendar' && (
                <CalendarView
                  onNewTransaction={openNewTransaction}
                  onEditTransaction={openEditTransaction}
                />
              )}
              {view === 'reports' && <ReportsView />}
              {view === 'budgets' && <BudgetsView />}
              {view === 'goals' && <GoalsView />}
              {view === 'categories' && <CategoriesView />}
            </>
          )}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Navegação rápida"
        className="fixed bottom-0 inset-x-0 z-20 h-16 fluxo-header-surface border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-5 lg:hidden no-print"
      >
        {(
          [
            { id: 'overview', label: 'Início', icon: <LayoutDashboard className="w-5 h-5" /> },
            { id: 'transactions', label: 'Extrato', icon: <ArrowLeftRight className="w-5 h-5" /> },
            { id: 'accounts', label: 'Contas', icon: <Wallet className="w-5 h-5" /> },
            { id: 'cards', label: 'Cartões', icon: <CreditCard className="w-5 h-5" /> },
          ] as const
        ).map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? 'fluxo-accent-text'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
            ['loans', 'notifications', 'calendar', 'reports', 'budgets', 'goals', 'categories'].includes(view)
              ? 'fluxo-accent-text'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>Mais</span>
        </button>
      </nav>

      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        editing={editingTx}
        defaultType={txDefaults.type}
        defaultDate={txDefaults.date}
        defaultCardId={txDefaults.cardId}
        defaultAccountId={txDefaults.accountId}
      />

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <DashboardShell />
      </FinanceProvider>
    </ErrorBoundary>
  );
}
