import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'BRL' | 'USD' | 'EUR';
export type ThemeMode = 'light' | 'dark';
export type AccountType = 'checking' | 'savings' | 'cash' | 'investment' | 'digital';
export type CardBrand = 'visa' | 'mastercard' | 'elo' | 'amex' | 'hipercard' | 'other';
export type CategoryKind = 'expense' | 'income';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionStatus = 'paid' | 'pending';
export type RecurrenceKind = 'none' | 'weekly' | 'monthly' | 'yearly';
export type LoanDirection = 'taken' | 'given';

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  birthDate?: string;
  currency: CurrencyCode;
  theme: ThemeMode;
  hideBalances: boolean;
  seededDemo: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  type: AccountType;
  institution: string;
  initialBalance: number;
  color: string;
  includeInTotal: boolean;
  archived: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CreditCard {
  id: string;
  ownerId: string;
  name: string;
  brand: CardBrand;
  lastFour: string;
  limitAmount: number;
  closingDay: number;
  dueDay: number;
  defaultAccountId: string;
  color: string;
  archived: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  ownerId: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  subcategories: string[];
  archived: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransactionSplit {
  categoryId: string;
  amount: number;
  subcategory: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  description: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  date: string; // YYYY-MM-DD
  invoiceMonth: string; // '' or YYYY-MM
  accountId: string;
  toAccountId: string;
  cardId: string;
  categoryId: string;
  subcategory: string;
  splits: TransactionSplit[];
  tags: string[];
  recurrence: RecurrenceKind;
  installmentGroupId: string;
  installmentIndex: number;
  installmentTotal: number;
  notes: string;
  attachmentUrl: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Budget {
  id: string;
  ownerId: string;
  categoryId: string;
  month: string; // YYYY-MM
  limitAmount: number;
  alertPercent: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Goal {
  id: string;
  ownerId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // '' or YYYY-MM-DD
  color: string;
  icon: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvoicePayment {
  id: string;
  ownerId: string;
  cardId: string;
  month: string; // YYYY-MM
  accountId: string;
  amount: number;
  paidDate: string; // YYYY-MM-DD
  transactionId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Loan {
  id: string;
  ownerId: string;
  name: string;
  direction: LoanDirection;
  institution: string;
  principalAmount: number;
  monthlyInterestRate: number;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  firstDueDate: string; // YYYY-MM-DD
  defaultAccountId: string;
  color: string;
  notes: string;
  archived: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ImportedNotificationStatus = 'pending' | 'imported' | 'auto_imported' | 'ignored';

export interface AutomationSettings {
  id: string;
  ownerId: string;
  dueAlertsEnabled: boolean;
  daysBeforeDue: number;
  alertExpenses: boolean;
  alertIncome: boolean;
  alertCards: boolean;
  alertLoans: boolean;
  autoImportEnabled: boolean;
  defaultImportStatus: TransactionStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ImportedNotification {
  id: string;
  ownerId: string;
  rawText: string;
  sourceApp: string;
  fingerprint: string;
  parsedType: TransactionType;
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  toAccountId: string;
  cardId: string;
  categoryId: string;
  status: ImportedNotificationStatus;
  transactionId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DueAlertItem {
  id: string;
  kind: 'expense' | 'income' | 'card' | 'loan' | 'budget';
  title: string;
  subtitle: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  daysUntilDue: number; // <0 overdue, 0 today, >0 upcoming
  targetView: AppView;
  transactionId?: string;
  percent?: number;
}

export type AppView =
  | 'overview'
  | 'transactions'
  | 'accounts'
  | 'cards'
  | 'loans'
  | 'notifications'
  | 'calendar'
  | 'reports'
  | 'budgets'
  | 'goals'
  | 'categories';
