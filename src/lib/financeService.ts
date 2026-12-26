import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  Account,
  AutomationSettings,
  Budget,
  Category,
  CreditCard,
  CurrencyCode,
  Goal,
  ImportedNotification,
  ImportedNotificationStatus,
  InvoicePayment,
  Loan,
  RecurrenceKind,
  ThemeMode,
  Transaction,
  TransactionSplit,
  TransactionStatus,
  TransactionType,
  UserProfile,
} from '../types/finance';
import { DEFAULT_CATEGORIES } from './defaults';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  addMonthsToDate,
  computeInvoiceMonth,
  getTodayISO,
  roundMoney,
  safeId,
  shiftMonth,
} from './format';

const ID_CLEAN_RE = /[^a-zA-Z0-9_-]/g;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const URL_RE = /^https?:\/\/.+/;

function cleanId(v: string): string {
  return (v || '').replace(ID_CLEAN_RE, '').slice(0, 128);
}

function cleanColor(c: string): string {
  return HEX_RE.test(c) ? c : '#047857';
}

function cleanStr(v: string, max: number): string {
  return (v || '').trim().slice(0, max);
}

function clampInt(n: number, min: number, max: number): number {
  const x = Math.round(Number(n) || min);
  return Math.max(min, Math.min(max, x));
}

function sanitizeSplits(splits: TransactionSplit[]): TransactionSplit[] {
  return splits
    .filter((s) => cleanId(s.categoryId) && Number(s.amount) > 0)
    .slice(0, 10)
    .map((s) => ({
      categoryId: cleanId(s.categoryId),
      amount: Math.min(100000000, roundMoney(Number(s.amount))),
      subcategory: cleanStr(s.subcategory, 48),
    }));
}

function scaleSplitsForAmount(splits: TransactionSplit[], targetAmount: number): TransactionSplit[] {
  if (splits.length === 0) return [];
  const total = roundMoney(splits.reduce((acc, s) => acc + s.amount, 0));
  if (total <= 0) return [];
  const target = roundMoney(Math.max(0.01, targetAmount));
  let allocated = 0;
  const scaled = splits.map((s, idx) => {
    const isLast = idx === splits.length - 1;
    const amt = isLast
      ? roundMoney(target - allocated)
      : roundMoney((s.amount / total) * target);
    allocated = roundMoney(allocated + Math.max(0, amt));
    return {
      ...s,
      amount: Math.max(0, amt),
    };
  });
  return scaled.filter((s) => s.amount > 0);
}

function sanitizeTags(tags: string[]): string[] {
  return Array.from(new Set(tags.map((t) => cleanStr(t, 32)).filter(Boolean))).slice(0, 10);
}

function sanitizeUrl(url: string): string {
  const trimmed = cleanStr(url, 400);
  if (!trimmed) return '';
  return URL_RE.test(trimmed) ? trimmed : '';
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
      userId: cleanId(uid),
      displayName: cleanStr(displayName || 'Usuário', 80) || 'Usuário',
      email: cleanStr(email || 'usuario@local.app', 160),
      birthDate: '',
      currency: 'BRL',
      theme: 'dark',
      hideBalances: false,
      seededDemo: false,
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Provision default Brazilian categories once for new accounts
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      const catRef = doc(db, `users/${uid}/categories`, cat.id);
      batch.set(catRef, {
        ownerId: cleanId(uid),
        name: cleanStr(cat.name, 48),
        kind: cat.kind,
        color: cleanColor(cat.color),
        icon: cat.icon.slice(0, 32),
        subcategories: cat.subcategories.slice(0, 15),
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  patch: Partial<{
    displayName: string;
    birthDate: string;
    currency: CurrencyCode;
    theme: ThemeMode;
    hideBalances: boolean;
    seededDemo: boolean;
  }>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) {
      safePatch.displayName = cleanStr(patch.displayName, 80) || 'Usuário';
    }
    if (patch.birthDate !== undefined) {
      const b = patch.birthDate.trim();
      safePatch.birthDate = /^\d{4}-\d{2}-\d{2}$/.test(b) ? b : '';
    }
    if (patch.currency !== undefined) safePatch.currency = patch.currency;
    if (patch.theme !== undefined) safePatch.theme = patch.theme;
    if (patch.hideBalances !== undefined) safePatch.hideBalances = Boolean(patch.hideBalances);
    if (patch.seededDemo !== undefined) safePatch.seededDemo = Boolean(patch.seededDemo);
    await updateDoc(doc(db, path), safePatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Accounts
export async function saveAccount(
  uid: string,
  data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : safeId('acc');
  const path = `users/${uid}/accounts/${id}`;
  const payload = {
    ownerId: cleanId(uid),
    name: cleanStr(data.name, 60),
    type: data.type,
    institution: cleanStr(data.institution, 60),
    initialBalance: Math.max(-100000000, Math.min(100000000, roundMoney(data.initialBalance))),
    color: cleanColor(data.color),
    includeInTotal: Boolean(data.includeInTotal),
    archived: Boolean(data.archived),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        name: payload.name,
        type: payload.type,
        institution: payload.institution,
        initialBalance: payload.initialBalance,
        color: payload.color,
        includeInTotal: payload.includeInTotal,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeAccount(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${cleanId(accountId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Credit Cards
export async function saveCard(
  uid: string,
  data: Omit<CreditCard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : safeId('card');
  const path = `users/${uid}/cards/${id}`;
  const payload = {
    ownerId: cleanId(uid),
    name: cleanStr(data.name, 60),
    brand: data.brand,
    lastFour: (data.lastFour || '').replace(/\D/g, '').slice(0, 4),
    limitAmount: Math.max(0, Math.min(100000000, roundMoney(data.limitAmount))),
    closingDay: clampInt(data.closingDay, 1, 31),
    dueDay: clampInt(data.dueDay, 1, 31),
    defaultAccountId: cleanId(data.defaultAccountId),
    color: cleanColor(data.color),
    archived: Boolean(data.archived),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        name: payload.name,
        brand: payload.brand,
        lastFour: payload.lastFour,
        limitAmount: payload.limitAmount,
        closingDay: payload.closingDay,
        dueDay: payload.dueDay,
        defaultAccountId: payload.defaultAccountId,
        color: payload.color,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeCard(uid: string, cardId: string): Promise<void> {
  const path = `users/${uid}/cards/${cleanId(cardId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Categories
export async function saveCategory(
  uid: string,
  data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : safeId('cat');
  const path = `users/${uid}/categories/${id}`;
  const payload = {
    ownerId: cleanId(uid),
    name: cleanStr(data.name, 48),
    kind: data.kind,
    color: cleanColor(data.color),
    icon: (data.icon || 'tag').replace(ID_CLEAN_RE, '').slice(0, 32) || 'tag',
    subcategories: Array.from(
      new Set(data.subcategories.map((s) => cleanStr(s, 48)).filter(Boolean)),
    ).slice(0, 15),
    archived: Boolean(data.archived),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        name: payload.name,
        kind: payload.kind,
        color: payload.color,
        icon: payload.icon,
        subcategories: payload.subcategories,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeCategory(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${cleanId(categoryId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Transactions
export interface TransactionInput {
  description: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  date: string;
  invoiceMonth?: string;
  accountId: string;
  toAccountId: string;
  cardId: string;
  categoryId: string;
  subcategory: string;
  splits: TransactionSplit[];
  tags: string[];
  recurrence: RecurrenceKind;
  installments?: number;
  repeatMonths?: number;
  notes: string;
  attachmentUrl: string;
}

function stripInstallmentSuffix(desc: string): string {
  return (desc || '').replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
}

export async function saveTransaction(
  uid: string,
  input: TransactionInput,
  cards: CreditCard[],
  existing?: Transaction,
  existingGroupTxs?: Transaction[],
): Promise<void> {
  const ownerId = cleanId(uid);
  const splits = sanitizeSplits(input.splits);
  const tags = sanitizeTags(input.tags);
  const card = input.cardId ? cards.find((c) => c.id === input.cardId) : undefined;
  const attachmentUrl = sanitizeUrl(input.attachmentUrl);
  const colPath = `users/${uid}/transactions`;

  const buildPayload = (
    date: string,
    amount: number,
    desc: string,
    status: TransactionStatus,
    invoiceMonth: string,
    instGroupId: string,
    instIndex: number,
    instTotal: number,
    overrideSplits?: TransactionSplit[],
  ) => {
    const finalSplits = overrideSplits ?? splits;
    return {
      ownerId,
      description: cleanStr(desc, 120),
      amount: Math.max(0.01, Math.min(100000000, roundMoney(amount))),
      type: input.type,
      status,
      date,
      invoiceMonth,
      accountId: card ? '' : cleanId(input.accountId),
      toAccountId: input.type === 'transfer' ? cleanId(input.toAccountId) : '',
      cardId: card ? cleanId(card.id) : '',
      categoryId: input.type === 'transfer' ? '' : finalSplits.length > 0 ? 'multi' : cleanId(input.categoryId),
      subcategory: input.type === 'transfer' || finalSplits.length > 0 ? '' : cleanStr(input.subcategory, 48),
      splits: input.type === 'transfer' ? [] : finalSplits,
      tags,
      recurrence: input.recurrence,
      installmentGroupId: instGroupId,
      installmentIndex: clampInt(instIndex, 0, 120),
      installmentTotal: clampInt(instTotal, 0, 120),
      notes: cleanStr(input.notes, 500),
      attachmentUrl,
    };
  };

  const count = clampInt(input.installments ?? 1, 1, 60);
  const repeatCount =
    count === 1 && input.recurrence === 'monthly'
      ? clampInt(input.repeatMonths ?? 1, 1, 12)
      : 1;

  if (existing) {
    const existingIsSeries = Boolean(existing.installmentGroupId && existing.installmentTotal > 1);
    const invMonth = card
      ? input.invoiceMonth || computeInvoiceMonth(input.date, card.closingDay)
      : '';

    // 1. Re-parcel an existing installment series (e.g. 3x -> 6x or 6x -> 1x)
    if (
      existingIsSeries &&
      count !== existing.installmentTotal &&
      existingGroupTxs &&
      existingGroupTxs.length > 0
    ) {
      const sorted = [...existingGroupTxs].sort(
        (a, b) => a.installmentIndex - b.installmentIndex || a.date.localeCompare(b.date),
      );
      const firstDoc = sorted[0];
      const baseDate = existing.installmentIndex === 1 ? input.date : firstDoc.date;
      const baseInvoice = card
        ? existing.installmentIndex === 1
          ? invMonth
          : firstDoc.cardId === card.id && firstDoc.invoiceMonth
            ? firstDoc.invoiceMonth
            : computeInvoiceMonth(firstDoc.date, card.closingDay)
        : '';
      const baseDesc = stripInstallmentSuffix(input.description) || cleanStr(input.description, 108);
      const groupId = existing.installmentGroupId || safeId('grp');

      try {
        const batch = writeBatch(db);
        for (const oldTx of sorted.slice(0, 120)) {
          batch.delete(doc(db, colPath, cleanId(oldTx.id)));
        }
        if (count === 1) {
          const txId = safeId('tx');
          const txSplits =
            input.type !== 'transfer' && splits.length > 0
              ? scaleSplitsForAmount(splits, input.amount)
              : [];
          const payload = buildPayload(
            baseDate,
            input.amount,
            baseDesc,
            card ? (firstDoc.cardId === card.id ? firstDoc.status : 'pending') : input.status,
            baseInvoice,
            '',
            0,
            0,
            txSplits,
          );
          batch.set(doc(db, colPath, txId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const perInstallment = roundMoney(input.amount / count);
          const firstRemainder = roundMoney(input.amount - perInstallment * (count - 1));
          for (let i = 0; i < count; i++) {
            const txDate = addMonthsToDate(baseDate, i);
            const curInv = card ? shiftMonth(baseInvoice, i) : '';
            const amt = i === 0 ? firstRemainder : perInstallment;
            const txStatus: TransactionStatus =
              i === 0
                ? card
                  ? firstDoc.cardId === card.id
                    ? firstDoc.status
                    : 'pending'
                  : input.status
                : 'pending';
            const txSplits =
              input.type !== 'transfer' && splits.length > 0
                ? scaleSplitsForAmount(splits, amt)
                : [];
            const txId = safeId('tx');
            const payload = buildPayload(
              txDate,
              amt,
              `${cleanStr(baseDesc, 108)} (${i + 1}/${count})`,
              txStatus,
              curInv,
              groupId,
              i + 1,
              count,
              txSplits,
            );
            batch.set(doc(db, colPath, txId), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, colPath);
      }
    }

    // 2. Convert a single (1x) transaction into N installments
    if (!existingIsSeries && count > 1) {
      const groupId = safeId('grp');
      const perInstallment = roundMoney(input.amount / count);
      const firstRemainder = roundMoney(input.amount - perInstallment * (count - 1));
      const baseDesc = stripInstallmentSuffix(input.description) || cleanStr(input.description, 108);

      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, colPath, cleanId(existing.id)));
        for (let i = 0; i < count; i++) {
          const txDate = addMonthsToDate(input.date, i);
          const curInv = card ? shiftMonth(invMonth, i) : '';
          const amt = i === 0 ? firstRemainder : perInstallment;
          const txStatus: TransactionStatus =
            i === 0
              ? card
                ? existing.cardId === card.id
                  ? existing.status
                  : 'pending'
                : input.status
              : 'pending';
          const txSplits =
            input.type !== 'transfer' && splits.length > 0
              ? scaleSplitsForAmount(splits, amt)
              : [];
          const txId = safeId('tx');
          const payload = buildPayload(
            txDate,
            amt,
            `${cleanStr(baseDesc, 108)} (${i + 1}/${count})`,
            txStatus,
            curInv,
            groupId,
            i + 1,
            count,
            txSplits,
          );
          batch.set(doc(db, colPath, txId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, colPath);
      }
    }

    // 3. Normal single-doc update (plus optional monthly recurrence expansion)
    const path = `${colPath}/${cleanId(existing.id)}`;
    const nextGroupId =
      !existingIsSeries && repeatCount > 1
        ? existing.installmentGroupId || safeId('rec')
        : existing.installmentGroupId;
    const payload = buildPayload(
      input.date,
      input.amount,
      input.description,
      input.status,
      invMonth,
      nextGroupId,
      existing.installmentIndex,
      existing.installmentTotal,
    );
    try {
      if (!existingIsSeries && repeatCount > 1) {
        const batch = writeBatch(db);
        batch.update(doc(db, path), {
          description: payload.description,
          amount: payload.amount,
          type: payload.type,
          status: payload.status,
          date: payload.date,
          invoiceMonth: payload.invoiceMonth,
          accountId: payload.accountId,
          toAccountId: payload.toAccountId,
          cardId: payload.cardId,
          categoryId: payload.categoryId,
          subcategory: payload.subcategory,
          splits: payload.splits,
          tags: payload.tags,
          recurrence: payload.recurrence,
          installmentGroupId: payload.installmentGroupId,
          installmentIndex: payload.installmentIndex,
          installmentTotal: payload.installmentTotal,
          notes: payload.notes,
          attachmentUrl: payload.attachmentUrl,
          updatedAt: serverTimestamp(),
        });
        for (let i = 1; i < repeatCount; i++) {
          const txDate = addMonthsToDate(input.date, i);
          const curInv = card ? shiftMonth(invMonth, i) : '';
          const txId = safeId('tx');
          const copyPayload = buildPayload(
            txDate,
            input.amount,
            input.description,
            'pending',
            curInv,
            nextGroupId,
            0,
            0,
          );
          batch.set(doc(db, colPath, txId), {
            ...copyPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } else {
        await updateDoc(doc(db, path), {
          description: payload.description,
          amount: payload.amount,
          type: payload.type,
          status: payload.status,
          date: payload.date,
          invoiceMonth: payload.invoiceMonth,
          accountId: payload.accountId,
          toAccountId: payload.toAccountId,
          cardId: payload.cardId,
          categoryId: payload.categoryId,
          subcategory: payload.subcategory,
          splits: payload.splits,
          tags: payload.tags,
          recurrence: payload.recurrence,
          installmentGroupId: payload.installmentGroupId,
          installmentIndex: payload.installmentIndex,
          installmentTotal: payload.installmentTotal,
          notes: payload.notes,
          attachmentUrl: payload.attachmentUrl,
          updatedAt: serverTimestamp(),
        });
      }
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  try {
    const batch = writeBatch(db);
    if (count > 1) {
      // Split total amount across installments accurately (adjust last cent on first)
      const groupId = safeId('grp');
      const perInstallment = roundMoney(input.amount / count);
      const firstRemainder = roundMoney(input.amount - perInstallment * (count - 1));
      const baseInvoice = card
        ? input.invoiceMonth || computeInvoiceMonth(input.date, card.closingDay)
        : '';

      for (let i = 0; i < count; i++) {
        const txDate = addMonthsToDate(input.date, i);
        const invMonth = card ? shiftMonth(baseInvoice, i) : '';
        const amount = i === 0 ? firstRemainder : perInstallment;
        const txStatus: TransactionStatus =
          i === 0 ? (card ? 'pending' : input.status) : 'pending';
        const txSplits =
          input.type !== 'transfer' && splits.length > 0
            ? scaleSplitsForAmount(splits, amount)
            : [];
        const txId = safeId('tx');
        const payload = buildPayload(
          txDate,
          amount,
          `${cleanStr(input.description, 108)} (${i + 1}/${count})`,
          txStatus,
          invMonth,
          groupId,
          i + 1,
          count,
          txSplits,
        );
        batch.set(doc(db, colPath, txId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (repeatCount > 1) {
      const groupId = safeId('rec');
      const baseInvoice = card
        ? input.invoiceMonth || computeInvoiceMonth(input.date, card.closingDay)
        : '';
      for (let i = 0; i < repeatCount; i++) {
        const txDate = addMonthsToDate(input.date, i);
        const invMonth = card ? shiftMonth(baseInvoice, i) : '';
        const txStatus: TransactionStatus =
          i === 0 ? (card ? 'pending' : input.status) : 'pending';
        const txId = safeId('tx');
        const payload = buildPayload(
          txDate,
          input.amount,
          input.description,
          txStatus,
          invMonth,
          groupId,
          0,
          0,
        );
        batch.set(doc(db, colPath, txId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const txId = safeId('tx');
      const invMonth = card
        ? input.invoiceMonth || computeInvoiceMonth(input.date, card.closingDay)
        : '';
      const payload = buildPayload(
        input.date,
        input.amount,
        input.description,
        card ? 'pending' : input.status,
        invMonth,
        '',
        0,
        0,
      );
      batch.set(doc(db, colPath, txId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function toggleTransactionStatus(
  uid: string,
  tx: Transaction,
): Promise<void> {
  const path = `users/${uid}/transactions/${cleanId(tx.id)}`;
  const nextStatus: TransactionStatus = tx.status === 'paid' ? 'pending' : 'paid';
  try {
    await updateDoc(doc(db, path), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTransaction(uid: string, transactionId: string): Promise<void> {
  const path = `users/${uid}/transactions/${cleanId(transactionId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeInstallmentGroup(
  uid: string,
  txIds: string[],
): Promise<void> {
  const colPath = `users/${uid}/transactions`;
  try {
    const batch = writeBatch(db);
    for (const id of txIds.slice(0, 120)) {
      batch.delete(doc(db, colPath, cleanId(id)));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

// Budgets
export async function saveBudget(
  uid: string,
  data: Omit<Budget, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : `bud_${cleanId(data.categoryId)}_${data.month.replace('-', '')}`;
  const path = `users/${uid}/budgets/${id}`;
  const payload = {
    ownerId: cleanId(uid),
    categoryId: cleanId(data.categoryId),
    month: data.month,
    limitAmount: Math.max(0.01, Math.min(100000000, roundMoney(data.limitAmount))),
    alertPercent: Math.max(10, Math.min(100, Number(data.alertPercent) || 80)),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        categoryId: payload.categoryId,
        month: payload.month,
        limitAmount: payload.limitAmount,
        alertPercent: payload.alertPercent,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeBudget(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${cleanId(budgetId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Goals
export async function saveGoal(
  uid: string,
  data: Omit<Goal, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : safeId('goal');
  const path = `users/${uid}/goals/${id}`;
  const payload = {
    ownerId: cleanId(uid),
    name: cleanStr(data.name, 80),
    targetAmount: Math.max(0.01, Math.min(100000000, roundMoney(data.targetAmount))),
    currentAmount: Math.max(0, Math.min(100000000, roundMoney(data.currentAmount))),
    targetDate: data.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(data.targetDate) ? data.targetDate : '',
    color: cleanColor(data.color),
    icon: (data.icon || 'piggy-bank').replace(ID_CLEAN_RE, '').slice(0, 32) || 'piggy-bank',
    notes: cleanStr(data.notes, 300),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        name: payload.name,
        targetAmount: payload.targetAmount,
        currentAmount: payload.currentAmount,
        targetDate: payload.targetDate,
        color: payload.color,
        icon: payload.icon,
        notes: payload.notes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function addGoalDeposit(
  uid: string,
  goal: Goal,
  depositAmount: number,
): Promise<void> {
  const path = `users/${uid}/goals/${cleanId(goal.id)}`;
  const next = Math.max(0, Math.min(100000000, roundMoney(goal.currentAmount + depositAmount)));
  try {
    await updateDoc(doc(db, path), {
      currentAmount: next,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeGoal(uid: string, goalId: string): Promise<void> {
  const path = `users/${uid}/goals/${cleanId(goalId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Pay Credit Card Invoice atomically
export async function payCardInvoice(
  uid: string,
  card: CreditCard,
  month: string,
  accountId: string,
  amount: number,
  paidDate: string,
  invoiceTransactions: Transaction[],
): Promise<void> {
  const ownerId = cleanId(uid);
  const paymentId = `pay_${cleanId(card.id)}_${month.replace('-', '')}`;
  const txId = safeId('tx_fat');
  const colPath = `users/${uid}/invoicePayments`;
  try {
    const batch = writeBatch(db);
    // 1. Create debit expense transaction in chosen bank account
    batch.set(doc(db, `users/${uid}/transactions`, txId), {
      ownerId,
      description: cleanStr(`Pagamento fatura ${card.name} (${month})`, 120),
      amount: Math.max(0.01, Math.min(100000000, roundMoney(amount))),
      type: 'expense',
      status: 'paid',
      date: paidDate,
      invoiceMonth: '',
      accountId: cleanId(accountId),
      toAccountId: '',
      cardId: '',
      categoryId: '',
      subcategory: '',
      splits: [],
      tags: ['fatura'],
      recurrence: 'none',
      installmentGroupId: '',
      installmentIndex: 0,
      installmentTotal: 0,
      notes: cleanStr(`Quitação automática da fatura ${month} do cartão ${card.name}`, 500),
      attachmentUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // 2. Mark invoice payment record
    batch.set(doc(db, colPath, paymentId), {
      ownerId,
      cardId: cleanId(card.id),
      month,
      accountId: cleanId(accountId),
      amount: Math.max(0.01, Math.min(100000000, roundMoney(amount))),
      paidDate,
      transactionId: txId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // 3. Mark card transactions in this invoice as paid
    for (const tx of invoiceTransactions) {
      if (tx.status !== 'paid') {
        batch.update(doc(db, `users/${uid}/transactions`, cleanId(tx.id)), {
          status: 'paid',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function undoInvoicePayment(
  uid: string,
  payment: InvoicePayment,
  invoiceTransactions: Transaction[],
): Promise<void> {
  const colPath = `users/${uid}/invoicePayments`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, colPath, cleanId(payment.id)));
    if (payment.transactionId) {
      batch.delete(doc(db, `users/${uid}/transactions`, cleanId(payment.transactionId)));
    }
    for (const tx of invoiceTransactions) {
      if (tx.status === 'paid') {
        batch.update(doc(db, `users/${uid}/transactions`, cleanId(tx.id)), {
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

// Loans
export async function saveLoan(
  uid: string,
  data: Omit<Loan, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId ? cleanId(existingId) : safeId('loan');
  const path = `users/${uid}/loans/${id}`;
  const totalInst = clampInt(data.totalInstallments, 1, 480);
  const paidInst = clampInt(data.paidInstallments, 0, totalInst);
  const payload = {
    ownerId: cleanId(uid),
    name: cleanStr(data.name, 80),
    direction: data.direction,
    institution: cleanStr(data.institution, 60),
    principalAmount: Math.max(0.01, Math.min(100000000, roundMoney(data.principalAmount))),
    monthlyInterestRate: Math.max(0, Math.min(100, Math.round((Number(data.monthlyInterestRate) || 0) * 1000) / 1000)),
    installmentAmount: Math.max(0.01, Math.min(100000000, roundMoney(data.installmentAmount))),
    totalInstallments: totalInst,
    paidInstallments: paidInst,
    firstDueDate: /^\d{4}-\d{2}-\d{2}$/.test(data.firstDueDate) ? data.firstDueDate : getTodayISO(),
    defaultAccountId: cleanId(data.defaultAccountId),
    color: cleanColor(data.color),
    notes: cleanStr(data.notes, 300),
    archived: Boolean(data.archived),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, path), {
        name: payload.name,
        direction: payload.direction,
        institution: payload.institution,
        principalAmount: payload.principalAmount,
        monthlyInterestRate: payload.monthlyInterestRate,
        installmentAmount: payload.installmentAmount,
        totalInstallments: payload.totalInstallments,
        paidInstallments: payload.paidInstallments,
        firstDueDate: payload.firstDueDate,
        defaultAccountId: payload.defaultAccountId,
        color: payload.color,
        notes: payload.notes,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeLoan(uid: string, loanId: string): Promise<void> {
  const path = `users/${uid}/loans/${cleanId(loanId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function registerLoanInstallmentPayment(
  uid: string,
  loan: Loan,
  accountId: string,
  amount: number,
  paidDate: string,
  installmentNumber: number,
  recordInLedger: boolean,
): Promise<void> {
  const ownerId = cleanId(uid);
  const nextPaid = Math.min(loan.totalInstallments, loan.paidInstallments + 1);
  const loanPath = `users/${uid}/loans/${cleanId(loan.id)}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, loanPath), {
      paidInstallments: nextPaid,
      updatedAt: serverTimestamp(),
    });
    if (recordInLedger && accountId) {
      const txId = safeId('tx_emp');
      const isDebt = loan.direction === 'taken';
      batch.set(doc(db, `users/${uid}/transactions`, txId), {
        ownerId,
        description: cleanStr(
          `${isDebt ? 'Parcela' : 'Recebimento'} ${loan.name} (${installmentNumber}/${loan.totalInstallments})`,
          120,
        ),
        amount: Math.max(0.01, Math.min(100000000, roundMoney(amount))),
        type: isDebt ? 'expense' : 'income',
        status: 'paid',
        date: paidDate,
        invoiceMonth: '',
        accountId: cleanId(accountId),
        toAccountId: '',
        cardId: '',
        categoryId: '',
        subcategory: '',
        splits: [],
        tags: ['emprestimo'],
        recurrence: 'none',
        installmentGroupId: '',
        installmentIndex: installmentNumber,
        installmentTotal: loan.totalInstallments,
        notes: cleanStr(
          `Baixa de parcela do contrato "${loan.name}"${loan.institution ? ` (${loan.institution})` : ''}.`,
          500,
        ),
        attachmentUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, loanPath);
  }
}

export async function undoLastLoanPayment(uid: string, loan: Loan): Promise<void> {
  const nextPaid = Math.max(0, loan.paidInstallments - 1);
  const loanPath = `users/${uid}/loans/${cleanId(loan.id)}`;
  try {
    await updateDoc(doc(db, loanPath), {
      paidInstallments: nextPaid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, loanPath);
  }
}

// Automation & Notifications
export const DEFAULT_AUTOMATION_SETTINGS: Omit<
  AutomationSettings,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
> = {
  dueAlertsEnabled: true,
  daysBeforeDue: 3,
  alertExpenses: true,
  alertIncome: true,
  alertCards: true,
  alertLoans: true,
  autoImportEnabled: false,
  defaultImportStatus: 'paid',
};

export async function saveAutomationSettings(
  uid: string,
  data: Omit<AutomationSettings, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  exists: boolean,
): Promise<void> {
  const ownerId = cleanId(uid);
  const path = `users/${ownerId}/automation/default`;
  const payload = {
    ownerId,
    dueAlertsEnabled: Boolean(data.dueAlertsEnabled),
    daysBeforeDue: clampInt(data.daysBeforeDue, 0, 30),
    alertExpenses: Boolean(data.alertExpenses),
    alertIncome: Boolean(data.alertIncome),
    alertCards: Boolean(data.alertCards),
    alertLoans: Boolean(data.alertLoans),
    autoImportEnabled: Boolean(data.autoImportEnabled),
    defaultImportStatus: (data.defaultImportStatus === 'pending'
      ? 'pending'
      : 'paid') as TransactionStatus,
  };
  try {
    if (exists) {
      await updateDoc(doc(db, path), {
        dueAlertsEnabled: payload.dueAlertsEnabled,
        daysBeforeDue: payload.daysBeforeDue,
        alertExpenses: payload.alertExpenses,
        alertIncome: payload.alertIncome,
        alertCards: payload.alertCards,
        alertLoans: payload.alertLoans,
        autoImportEnabled: payload.autoImportEnabled,
        defaultImportStatus: payload.defaultImportStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function createImportedNotification(
  uid: string,
  data: Omit<ImportedNotification, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'transactionId'>,
  cards: CreditCard[],
  autoImport: boolean,
  defaultStatus: TransactionStatus,
): Promise<{ id: string; transactionId: string; status: ImportedNotificationStatus }> {
  const ownerId = cleanId(uid);
  const notifId = safeId('ntf');
  const txId = autoImport ? safeId('tx_ntf') : '';
  const status: ImportedNotificationStatus = autoImport ? 'auto_imported' : 'pending';
  const card = data.cardId ? cards.find((c) => c.id === data.cardId) : undefined;
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(data.date)
    ? data.date
    : getTodayISO();
  const safeAmount = Math.max(0.01, Math.min(100000000, roundMoney(data.amount)));
  const safeDesc = cleanStr(data.description, 120) || 'Lançamento importado';
  const safeFp = (data.fingerprint || notifId).replace(ID_CLEAN_RE, '').slice(0, 64) || notifId;

  const notifPath = `users/${ownerId}/importedNotifications/${notifId}`;
  try {
    const batch = writeBatch(db);
    if (autoImport && txId) {
      const invMonth = card ? computeInvoiceMonth(safeDate, card.closingDay) : '';
      batch.set(doc(db, `users/${ownerId}/transactions`, txId), {
        ownerId,
        description: safeDesc,
        amount: safeAmount,
        type: data.parsedType,
        status: card ? 'pending' : defaultStatus,
        date: safeDate,
        invoiceMonth: invMonth,
        accountId: card ? '' : cleanId(data.accountId),
        toAccountId: data.parsedType === 'transfer' ? cleanId(data.toAccountId) : '',
        cardId: card ? cleanId(card.id) : '',
        categoryId: data.parsedType === 'transfer' ? '' : cleanId(data.categoryId),
        subcategory: '',
        splits: [],
        tags: ['notificacao'],
        recurrence: 'none',
        installmentGroupId: '',
        installmentIndex: 0,
        installmentTotal: 0,
        notes: cleanStr(
          `Importado automaticamente via ${data.sourceApp || 'notificação'}: "${data.rawText}"`,
          500,
        ),
        attachmentUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, notifPath), {
      ownerId,
      rawText: cleanStr(data.rawText, 500) || safeDesc,
      sourceApp: cleanStr(data.sourceApp, 60),
      fingerprint: safeFp,
      parsedType: data.parsedType,
      amount: safeAmount,
      description: safeDesc,
      date: safeDate,
      accountId: card ? '' : cleanId(data.accountId),
      toAccountId: data.parsedType === 'transfer' ? cleanId(data.toAccountId) : '',
      cardId: card ? cleanId(card.id) : '',
      categoryId: data.parsedType === 'transfer' ? '' : cleanId(data.categoryId),
      status,
      transactionId: txId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id: notifId, transactionId: txId, status };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, notifPath);
  }
}

export async function importNotificationToLedger(
  uid: string,
  item: ImportedNotification,
  overrides: {
    parsedType: TransactionType;
    amount: number;
    description: string;
    date: string;
    accountId: string;
    toAccountId: string;
    cardId: string;
    categoryId: string;
    txStatus: TransactionStatus;
  },
  cards: CreditCard[],
): Promise<string> {
  const ownerId = cleanId(uid);
  const txId = safeId('tx_ntf');
  const card = overrides.cardId ? cards.find((c) => c.id === overrides.cardId) : undefined;
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(overrides.date) ? overrides.date : item.date;
  const safeAmount = Math.max(0.01, Math.min(100000000, roundMoney(overrides.amount)));
  const safeDesc = cleanStr(overrides.description, 120) || item.description;
  const invMonth = card ? computeInvoiceMonth(safeDate, card.closingDay) : '';
  const notifPath = `users/${ownerId}/importedNotifications/${cleanId(item.id)}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, `users/${ownerId}/transactions`, txId), {
      ownerId,
      description: safeDesc,
      amount: safeAmount,
      type: overrides.parsedType,
      status: card ? 'pending' : overrides.txStatus,
      date: safeDate,
      invoiceMonth: invMonth,
      accountId: card ? '' : cleanId(overrides.accountId),
      toAccountId: overrides.parsedType === 'transfer' ? cleanId(overrides.toAccountId) : '',
      cardId: card ? cleanId(card.id) : '',
      categoryId: overrides.parsedType === 'transfer' ? '' : cleanId(overrides.categoryId),
      subcategory: '',
      splits: [],
      tags: ['notificacao'],
      recurrence: 'none',
      installmentGroupId: '',
      installmentIndex: 0,
      installmentTotal: 0,
      notes: cleanStr(
        `Importado de notificação (${item.sourceApp || 'Banco'}): "${item.rawText}"`,
        500,
      ),
      attachmentUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, notifPath), {
      parsedType: overrides.parsedType,
      amount: safeAmount,
      description: safeDesc,
      date: safeDate,
      accountId: card ? '' : cleanId(overrides.accountId),
      toAccountId: overrides.parsedType === 'transfer' ? cleanId(overrides.toAccountId) : '',
      cardId: card ? cleanId(card.id) : '',
      categoryId: overrides.parsedType === 'transfer' ? '' : cleanId(overrides.categoryId),
      status: 'imported',
      transactionId: txId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, notifPath);
  }
}

export async function ignoreImportedNotification(uid: string, id: string): Promise<void> {
  const path = `users/${cleanId(uid)}/importedNotifications/${cleanId(id)}`;
  try {
    await updateDoc(doc(db, path), {
      status: 'ignored',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeImportedNotification(uid: string, id: string): Promise<void> {
  const path = `users/${cleanId(uid)}/importedNotifications/${cleanId(id)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Deletes all financial records for the user and restores default categories
export async function resetAllUserData(uid: string): Promise<void> {
  const ownerId = cleanId(uid);
  const subcollections = [
    'transactions',
    'accounts',
    'cards',
    'loans',
    'budgets',
    'goals',
    'invoicePayments',
    'importedNotifications',
    'automation',
    'categories',
  ];

  try {
    for (const subName of subcollections) {
      const colPath = `users/${ownerId}/${subName}`;
      // Delete in chunks until empty (handles > 400 docs safely)
      while (true) {
        const q = query(collection(db, colPath), where('ownerId', '==', ownerId), limit(300));
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        if (snap.size < 300) break;
      }
    }

    // Re-provision default categories and reset seeded flag
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      const catRef = doc(db, `users/${ownerId}/categories`, cat.id);
      batch.set(catRef, {
        ownerId,
        name: cleanStr(cat.name, 48),
        kind: cat.kind,
        color: cleanColor(cat.color),
        icon: cat.icon.slice(0, 32),
        subcategories: cat.subcategories.slice(0, 15),
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, `users/${ownerId}`), {
      seededDemo: false,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${ownerId}`);
  }
}

