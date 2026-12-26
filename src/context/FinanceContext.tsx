import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  auth,
  db,
  formatAuthErrorMessage,
  formatUserFriendlyFirestoreError,
  googleProvider,
  OperationType,
} from '../lib/firebase';
import {
  createImportedNotification,
  DEFAULT_AUTOMATION_SETTINGS,
  ensureUserProfile,
  resetAllUserData,
  saveAutomationSettings as persistAutomationSettings,
  updateUserPreferences,
} from '../lib/financeService';
import { getCurrentMonthKey, getEffectiveMonth, roundMoney } from '../lib/format';
import { parseBankNotification } from '../lib/notificationParser';
import {
  clearNotifiedCacheToday,
  computeDueAlerts,
  dispatchPendingDueNotifications,
  getSnoozedAlertIds,
  registerServiceWorker,
  saveSnoozedAlertIds,
} from '../lib/notifications';
import {
  applyColorTheme,
  getStoredColorTheme,
  saveColorTheme,
  type ColorThemeId,
} from '../lib/themes';
import type {
  Account,
  AppView,
  AutomationSettings,
  Budget,
  Category,
  CreditCard,
  CurrencyCode,
  DueAlertItem,
  Goal,
  ImportedNotification,
  InvoicePayment,
  Loan,
  ThemeMode,
  Transaction,
  UserProfile,
} from '../types/finance';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface AccountBalanceSummary {
  accountId: string;
  currentBalance: number;
  projectedBalance: number;
}

interface FinanceContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  dataLoading: boolean;
  signInError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  currency: CurrencyCode;
  theme: ThemeMode;
  colorTheme: ColorThemeId;
  setColorTheme: (id: ColorThemeId) => void;
  hideBalances: boolean;
  toggleTheme: () => void;
  toggleHideBalances: () => void;
  setCurrency: (c: CurrencyCode) => void;
  updateProfileDetails: (details: { displayName: string; birthDate: string }) => Promise<void>;
  resetAccountData: () => Promise<void>;
  accounts: Account[];
  cards: CreditCard[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  invoicePayments: InvoicePayment[];
  loans: Loan[];
  automationSettings: AutomationSettings;
  hasSavedAutomation: boolean;
  updateAutomationSettings: (
    next: Omit<AutomationSettings, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  importedNotifications: ImportedNotification[];
  dueAlerts: DueAlertItem[];
  snoozedAlertCount: number;
  snoozeAlertToday: (alertId: string) => void;
  restoreSnoozedAlerts: () => void;
  resendTodayAlerts: () => Promise<number>;
  pendingImportedCount: number;
  notificationBadgeCount: number;
  requestedView: AppView | null;
  clearRequestedView: () => void;
  accountBalances: Map<string, AccountBalanceSummary>;
  totalCurrentBalance: number;
  totalProjectedBalance: number;
  invoicePaymentTxIds: Set<string>;
  getMonthCategoryTotals: (monthKey: string, kind: 'expense' | 'income') => Map<string, number>;
  getCardInvoiceTransactions: (cardId: string, monthKey: string) => Transaction[];
  getCardInvoiceTotal: (cardId: string, monthKey: string) => number;
  getCardUsedLimit: (cardId: string) => number;
  getCardInvoicePayment: (cardId: string, monthKey: string) => InvoicePayment | undefined;
  toasts: ToastMessage[];
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [invoicePayments, setInvoicePayments] = useState<InvoicePayment[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [automationDocs, setAutomationDocs] = useState<AutomationSettings[]>([]);
  const [importedNotifications, setImportedNotifications] = useState<ImportedNotification[]>([]);
  const [requestedView, setRequestedView] = useState<AppView | null>(null);
  const [pendingShareHandled, setPendingShareHandled] = useState(false);
  const [snoozedIds, setSnoozedIds] = useState<Set<string>>(() => getSnoozedAlertIds());
  const [alertTick, setAlertTick] = useState(0);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('fluxo_theme') || localStorage.getItem('rumo_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [colorTheme, setColorThemeState] = useState<ColorThemeId>(() => getStoredColorTheme());
  const [hideBalances, setHideBalances] = useState<boolean>(false);
  const [currency, setCurrencyState] = useState<CurrencyCode>('BRL');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const setColorTheme = useCallback((id: ColorThemeId) => {
    setColorThemeState(id);
    saveColorTheme(id);
  }, []);

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync Tailwind v4 class-based dark mode and selected color theme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('fluxo_theme', theme);
    applyColorTheme(colorTheme, theme);
  }, [theme, colorTheme]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setAccounts([]);
        setCards([]);
        setCategories([]);
        setTransactions([]);
        setBudgets([]);
        setGoals([]);
        setInvoicePayments([]);
        setLoans([]);
        setAutomationDocs([]);
        setImportedNotifications([]);
        setDataLoading(false);
        setAuthReady(true);
        return;
      }
      setDataLoading(true);
      setSignInError(null);
      try {
        const loadedProfile = await ensureUserProfile(
          nextUser.uid,
          nextUser.displayName || 'Usuário',
          nextUser.email || '',
        );
        setProfile(loadedProfile);
        setTheme(loadedProfile.theme === 'light' ? 'light' : 'dark');
        setHideBalances(Boolean(loadedProfile.hideBalances));
        setCurrencyState(loadedProfile.currency || 'BRL');
      } catch (error) {
        notify(formatUserFriendlyFirestoreError(error), 'error');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [notify]);

  const uid = user?.uid;

  // Live Firestore subscriptions gated on auth readiness and uid
  useEffect(() => {
    if (!authReady || !uid) return;
    setDataLoading(true);

    const settled = new Set<string>();
    const totalListeners = 10;
    const markSettled = (name: string) => {
      settled.add(name);
      if (settled.size >= totalListeners) {
        setDataLoading(false);
      }
    };

    const unsubs: Array<() => void> = [];

    const subscribeCol = <T,>(
      subName: string,
      maxDocs: number,
      setter: (items: T[]) => void,
    ) => {
      const colPath = `users/${uid}/${subName}`;
      const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(maxDocs));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
          setter(items);
          markSettled(subName);
        },
        (error) => {
          markSettled(subName);
          console.error(`Firestore listener error (${OperationType.LIST} ${colPath}):`, error);
          notify(formatUserFriendlyFirestoreError(error), 'error');
        },
      );
      unsubs.push(unsub);
    };

    subscribeCol<Account>('accounts', 50, setAccounts);
    subscribeCol<CreditCard>('cards', 30, setCards);
    subscribeCol<Category>('categories', 80, setCategories);
    subscribeCol<Transaction>('transactions', 800, setTransactions);
    subscribeCol<Budget>('budgets', 120, setBudgets);
    subscribeCol<Goal>('goals', 40, setGoals);
    subscribeCol<InvoicePayment>('invoicePayments', 200, setInvoicePayments);
    subscribeCol<Loan>('loans', 60, setLoans);
    subscribeCol<AutomationSettings>('automation', 5, setAutomationDocs);
    subscribeCol<ImportedNotification>('importedNotifications', 120, setImportedNotifications);

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, notify]);

  // Register Service Worker & listen for notification-click navigation messages
  useEffect(() => {
    void registerServiceWorker();
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view') as AppView | null;
    const validViews: AppView[] = [
      'overview', 'transactions', 'accounts', 'cards', 'loans',
      'notifications', 'calendar', 'reports', 'budgets', 'goals', 'categories',
    ];
    if (viewParam && validViews.includes(viewParam)) {
      setRequestedView(viewParam);
      params.delete('view');
      const nextSearch = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
    }

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; view?: AppView; alertId?: string } | null;
      if (data?.type === 'NAVIGATE_VIEW' && data.view && validViews.includes(data.view)) {
        setRequestedView(data.view);
      } else if (data?.type === 'SNOOZE_ALERT' && data.alertId) {
        setSnoozedIds((prev) => {
          const next = new Set(prev);
          next.add(data.alertId!);
          saveSnoozedAlertIds(next);
          return next;
        });
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    // Periodically refresh alerts so an open PC tab catches day rollovers
    const timer = window.setInterval(() => {
      setSnoozedIds(getSnoozedAlertIds());
      setAlertTick((t) => t + 1);
    }, 30 * 60 * 1000);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
      window.clearInterval(timer);
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSignInError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Google Sign-In Error:', error);
      const friendly = formatAuthErrorMessage(error);
      if (friendly) {
        setSignInError(friendly);
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    await fbSignOut(auth);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      if (uid) {
        void updateUserPreferences(uid, { theme: next });
      }
      return next;
    });
  }, [uid]);

  const toggleHideBalances = useCallback(() => {
    setHideBalances((prev) => {
      const next = !prev;
      if (uid) {
        void updateUserPreferences(uid, { hideBalances: next });
      }
      return next;
    });
  }, [uid]);

  const setCurrency = useCallback(
    (c: CurrencyCode) => {
      setCurrencyState(c);
      if (uid) {
        void updateUserPreferences(uid, { currency: c });
      }
    },
    [uid],
  );

  const updateProfileDetails = useCallback(
    async (details: { displayName: string; birthDate: string }) => {
      if (!uid) return;
      const cleanName = details.displayName.trim().slice(0, 80) || 'Usuário';
      const cleanBirth = /^\d{4}-\d{2}-\d{2}$/.test(details.birthDate.trim())
        ? details.birthDate.trim()
        : '';
      await updateUserPreferences(uid, {
        displayName: cleanName,
        birthDate: cleanBirth,
      });
      setProfile((prev) =>
        prev
          ? { ...prev, displayName: cleanName, birthDate: cleanBirth }
          : prev,
      );
    },
    [uid],
  );

  const resetAccountData = useCallback(async () => {
    if (!uid) return;
    await resetAllUserData(uid);
    setProfile((prev) => (prev ? { ...prev, seededDemo: false } : prev));
  }, [uid]);

  // Compute per-account current (paid) & projected (paid + pending up to selectedMonth end) balances
  const accountBalances = useMemo(() => {
    const map = new Map<string, AccountBalanceSummary>();
    for (const acc of accounts) {
      map.set(acc.id, {
        accountId: acc.id,
        currentBalance: acc.initialBalance,
        projectedBalance: acc.initialBalance,
      });
    }

    for (const tx of transactions) {
      if (tx.cardId) continue; // Credit card purchases affect invoice, not bank balance until invoice paid
      const txMonth = tx.date.slice(0, 7);
      const isPaid = tx.status === 'paid';
      const inSelectedOrBefore = txMonth <= selectedMonth;

      if (tx.type === 'income' && tx.accountId) {
        const entry = map.get(tx.accountId);
        if (entry) {
          if (isPaid) entry.currentBalance = roundMoney(entry.currentBalance + tx.amount);
          if (isPaid || inSelectedOrBefore) {
            entry.projectedBalance = roundMoney(entry.projectedBalance + tx.amount);
          }
        }
      } else if (tx.type === 'expense' && tx.accountId) {
        const entry = map.get(tx.accountId);
        if (entry) {
          if (isPaid) entry.currentBalance = roundMoney(entry.currentBalance - tx.amount);
          if (isPaid || inSelectedOrBefore) {
            entry.projectedBalance = roundMoney(entry.projectedBalance - tx.amount);
          }
        }
      } else if (tx.type === 'transfer') {
        const fromEntry = map.get(tx.accountId);
        const toEntry = map.get(tx.toAccountId);
        if (fromEntry) {
          if (isPaid) fromEntry.currentBalance = roundMoney(fromEntry.currentBalance - tx.amount);
          if (isPaid || inSelectedOrBefore) {
            fromEntry.projectedBalance = roundMoney(fromEntry.projectedBalance - tx.amount);
          }
        }
        if (toEntry) {
          if (isPaid) toEntry.currentBalance = roundMoney(toEntry.currentBalance + tx.amount);
          if (isPaid || inSelectedOrBefore) {
            toEntry.projectedBalance = roundMoney(toEntry.projectedBalance + tx.amount);
          }
        }
      }
    }

    return map;
  }, [accounts, transactions, selectedMonth]);

  const { totalCurrentBalance, totalProjectedBalance } = useMemo(() => {
    let cur = 0;
    let proj = 0;
    for (const acc of accounts) {
      if (acc.archived || !acc.includeInTotal) continue;
      const b = accountBalances.get(acc.id);
      if (b) {
        cur += b.currentBalance;
        proj += b.projectedBalance;
      }
    }
    return {
      totalCurrentBalance: roundMoney(cur),
      totalProjectedBalance: roundMoney(proj),
    };
  }, [accounts, accountBalances]);

  const invoicePaymentTxIds = useMemo(
    () => new Set(invoicePayments.map((p) => p.transactionId).filter(Boolean)),
    [invoicePayments],
  );

  const getMonthCategoryTotals = useCallback(
    (monthKey: string, kind: 'expense' | 'income') => {
      const totals = new Map<string, number>();
      for (const tx of transactions) {
        if (tx.type !== kind) continue;
        if (invoicePaymentTxIds.has(tx.id)) continue;
        if (getEffectiveMonth(tx) !== monthKey) continue;
        if (tx.splits && tx.splits.length > 0) {
          for (const s of tx.splits) {
            totals.set(s.categoryId, roundMoney((totals.get(s.categoryId) ?? 0) + s.amount));
          }
        } else if (tx.categoryId) {
          totals.set(tx.categoryId, roundMoney((totals.get(tx.categoryId) ?? 0) + tx.amount));
        }
      }
      return totals;
    },
    [transactions, invoicePaymentTxIds],
  );

  const getCardInvoiceTransactions = useCallback(
    (cardId: string, monthKey: string) =>
      transactions
        .filter((tx) => tx.cardId === cardId && (tx.invoiceMonth || tx.date.slice(0, 7)) === monthKey)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions],
  );

  const getCardInvoiceTotal = useCallback(
    (cardId: string, monthKey: string) => {
      const sum = transactions
        .filter((tx) => tx.cardId === cardId && (tx.invoiceMonth || tx.date.slice(0, 7)) === monthKey)
        .reduce((acc, tx) => acc + (tx.type === 'income' ? -tx.amount : tx.amount), 0);
      return roundMoney(Math.max(0, sum));
    },
    [transactions],
  );

  const getCardUsedLimit = useCallback(
    (cardId: string) => {
      const sum = transactions
        .filter((tx) => tx.cardId === cardId && tx.status === 'pending')
        .reduce((acc, tx) => acc + (tx.type === 'income' ? -tx.amount : tx.amount), 0);
      return roundMoney(Math.max(0, sum));
    },
    [transactions],
  );

  const getCardInvoicePayment = useCallback(
    (cardId: string, monthKey: string) =>
      invoicePayments.find((p) => p.cardId === cardId && p.month === monthKey),
    [invoicePayments],
  );

  const hasSavedAutomation = automationDocs.length > 0;
  const automationSettings = useMemo<AutomationSettings>(() => {
    const saved = automationDocs.find((d) => d.id === 'default') || automationDocs[0];
    if (saved) return saved;
    return {
      id: 'default',
      ownerId: uid || '',
      ...DEFAULT_AUTOMATION_SETTINGS,
    };
  }, [automationDocs, uid]);

  const updateAutomationSettings = useCallback(
    async (next: Omit<AutomationSettings, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) return;
      await persistAutomationSettings(uid, next, hasSavedAutomation);
    },
    [uid, hasSavedAutomation],
  );

  const allDueAlerts = useMemo(
    () =>
      computeDueAlerts({
        transactions,
        cards,
        invoicePayments,
        loans,
        budgets,
        categories,
        settings: automationSettings,
      }),
    [transactions, cards, invoicePayments, loans, budgets, categories, automationSettings, alertTick],
  );

  const dueAlerts = useMemo(
    () => allDueAlerts.filter((a) => !snoozedIds.has(a.id)),
    [allDueAlerts, snoozedIds],
  );

  const snoozedAlertCount = Math.max(0, allDueAlerts.length - dueAlerts.length);

  const snoozeAlertToday = useCallback((alertId: string) => {
    setSnoozedIds((prev) => {
      const next = new Set(prev);
      next.add(alertId);
      saveSnoozedAlertIds(next);
      return next;
    });
  }, []);

  const restoreSnoozedAlerts = useCallback(() => {
    setSnoozedIds(new Set());
    saveSnoozedAlertIds(new Set());
  }, []);

  const resendTodayAlerts = useCallback(async () => {
    clearNotifiedCacheToday();
    return dispatchPendingDueNotifications(dueAlerts, currency, hideBalances, true);
  }, [dueAlerts, currency, hideBalances]);

  const pendingImportedCount = useMemo(
    () => importedNotifications.filter((n) => n.status === 'pending').length,
    [importedNotifications],
  );

  const notificationBadgeCount = dueAlerts.length + pendingImportedCount;

  const clearRequestedView = useCallback(() => setRequestedView(null), []);

  // Automatically trigger OS due-date notifications once per item per day on each device
  useEffect(() => {
    if (!authReady || !uid || dataLoading || !automationSettings.dueAlertsEnabled) return;
    if (dueAlerts.length === 0) return;
    void dispatchPendingDueNotifications(dueAlerts, currency, hideBalances);
  }, [authReady, uid, dataLoading, automationSettings.dueAlertsEnabled, dueAlerts, currency, hideBalances, alertTick]);

  // Handle incoming Android share_target or MacroDroid/Tasker URL parameters
  useEffect(() => {
    if (!authReady || !uid || dataLoading || pendingShareHandled) return;
    const params = new URLSearchParams(window.location.search);
    const sharedText = [params.get('import_title'), params.get('import_text')]
      .filter(Boolean)
      .join(' ')
      .trim();
    const sharedApp = (params.get('import_app') || '').trim();
    if (!sharedText) {
      setPendingShareHandled(true);
      return;
    }

    setPendingShareHandled(true);
    // Clean URL immediately so reloads never re-trigger
    params.delete('import_title');
    params.delete('import_text');
    params.delete('import_url');
    params.delete('import_app');
    const cleanSearch = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`);

    const parsed = parseBankNotification(sharedText, sharedApp || 'Compartilhado', accounts, cards, categories);
    if (!parsed) {
      setRequestedView('notifications');
      notify('Notificação recebida, mas nenhum valor em R$ foi identificado.', 'info');
      return;
    }

    const existsDup = importedNotifications.some((n) => n.fingerprint === parsed.fingerprint);
    if (existsDup) {
      setRequestedView('notifications');
      notify('Essa notificação já foi registrada anteriormente.', 'info');
      return;
    }

    void (async () => {
      try {
        await createImportedNotification(
          uid,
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
          automationSettings.autoImportEnabled,
          automationSettings.defaultImportStatus,
        );
        setRequestedView('notifications');
        notify(
          automationSettings.autoImportEnabled
            ? 'Notificação lida e importada automaticamente no extrato!'
            : 'Notificação capturada e enviada para revisão.',
        );
      } catch (err) {
        notify(formatUserFriendlyFirestoreError(err), 'error');
      }
    })();
  }, [
    authReady,
    uid,
    dataLoading,
    pendingShareHandled,
    accounts,
    cards,
    categories,
    importedNotifications,
    automationSettings.autoImportEnabled,
    automationSettings.defaultImportStatus,
    notify,
  ]);

  const value = useMemo<FinanceContextValue>(
    () => ({
      user,
      profile,
      authReady,
      dataLoading,
      signInError,
      signInWithGoogle,
      signOut,
      selectedMonth,
      setSelectedMonth,
      currency,
      theme,
      colorTheme,
      setColorTheme,
      hideBalances,
      toggleTheme,
      toggleHideBalances,
      setCurrency,
      updateProfileDetails,
      resetAccountData,
      accounts,
      cards,
      categories,
      transactions,
      budgets,
      goals,
      invoicePayments,
      loans,
      automationSettings,
      hasSavedAutomation,
      updateAutomationSettings,
      importedNotifications,
      dueAlerts,
      snoozedAlertCount,
      snoozeAlertToday,
      restoreSnoozedAlerts,
      resendTodayAlerts,
      pendingImportedCount,
      notificationBadgeCount,
      requestedView,
      clearRequestedView,
      accountBalances,
      totalCurrentBalance,
      totalProjectedBalance,
      invoicePaymentTxIds,
      getMonthCategoryTotals,
      getCardInvoiceTransactions,
      getCardInvoiceTotal,
      getCardUsedLimit,
      getCardInvoicePayment,
      toasts,
      notify,
      dismissToast,
    }),
    [
      user,
      profile,
      authReady,
      dataLoading,
      signInError,
      signInWithGoogle,
      signOut,
      selectedMonth,
      currency,
      theme,
      colorTheme,
      setColorTheme,
      hideBalances,
      toggleTheme,
      toggleHideBalances,
      setCurrency,
      updateProfileDetails,
      resetAccountData,
      accounts,
      cards,
      categories,
      transactions,
      budgets,
      goals,
      invoicePayments,
      loans,
      automationSettings,
      hasSavedAutomation,
      updateAutomationSettings,
      importedNotifications,
      dueAlerts,
      snoozedAlertCount,
      snoozeAlertToday,
      restoreSnoozedAlerts,
      resendTodayAlerts,
      pendingImportedCount,
      notificationBadgeCount,
      requestedView,
      clearRequestedView,
      accountBalances,
      totalCurrentBalance,
      totalProjectedBalance,
      invoicePaymentTxIds,
      getMonthCategoryTotals,
      getCardInvoiceTransactions,
      getCardInvoiceTotal,
      getCardUsedLimit,
      getCardInvoicePayment,
      toasts,
      notify,
      dismissToast,
    ],
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
