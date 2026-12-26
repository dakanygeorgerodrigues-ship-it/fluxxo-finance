import type { CurrencyCode, Transaction, Category, Account, CreditCard } from '../types/finance';

export function formatCurrency(value: number, currency: CurrencyCode = 'BRL', hidden = false): string {
  if (hidden) {
    const sym = currency === 'BRL' ? 'R$' : currency === 'USD' ? 'US$' : '€';
    return `${sym} •••••`;
  }
  const locale = currency === 'BRL' ? 'pt-BR' : currency === 'USD' ? 'en-US' : 'de-DE';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonthsToDate(dateStr: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const targetYear = Number(yStr);
  const targetMonthIndex = Number(mStr) - 1 + monthsToAdd;
  const lastDay = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const day = Math.min(Number(dStr), lastDay);
  const res = new Date(targetYear, targetMonthIndex, day);
  return `${res.getFullYear()}-${String(res.getMonth() + 1).padStart(2, '0')}-${String(res.getDate()).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  const monthName = new Intl.DateTimeFormat('pt-BR', {
    month: short ? 'short' : 'long',
  }).format(d);
  const cap = monthName.charAt(0).toUpperCase() + monthName.slice(1).replace('.', '');
  return short ? `${cap}/${String(yStr).slice(-2)}` : `${cap} ${yStr}`;
}

export function formatDateBR(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDateBR(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export function computeInvoiceMonth(purchaseDate: string, closingDay: number): string {
  const [yStr, mStr, dStr] = purchaseDate.split('-');
  const day = Number(dStr);
  const baseMonth = `${yStr}-${mStr}`;
  // Purchases on or after closing day fall into the next month's invoice
  if (day >= closingDay) {
    return shiftMonth(baseMonth, 1);
  }
  return baseMonth;
}

export function getDaysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function getFirstWeekdayOfMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Number(yStr), Number(mStr) - 1, 1).getDay();
}

export function safeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getCurrencySymbol(currency: CurrencyCode = 'BRL'): string {
  return currency === 'BRL' ? 'R$' : currency === 'USD' ? 'US$' : '€';
}

export function formatMoneyInput(
  value: number,
  options?: { clearOnZero?: boolean; currency?: CurrencyCode },
): string {
  if (!Number.isFinite(value)) return '';
  const rounded = roundMoney(value);
  if (rounded === 0 && options?.clearOnZero) return '';
  const locale =
    options?.currency === 'USD' ? 'en-US' : 'pt-BR';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded === 0 ? 0 : rounded);
}

export function sanitizeMoneyInput(raw: string, maxDecimals = 2): string {
  // Strip currency markers, spaces, and keep only digits, comma, dot
  let cleaned = raw
    .replace(/[\u2212\u2013\u2014\-+]/g, '')
    .replace(/(?:R\$|US\$|BRL|EUR|USD|€|\$)/gi, '')
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return '';

  // Allow at most one comma (decimal separator in pt-BR); keep the first one
  const firstComma = cleaned.indexOf(',');
  if (firstComma !== -1) {
    const intPart = cleaned.slice(0, firstComma).replace(/,/g, '');
    const decPart = cleaned
      .slice(firstComma + 1)
      .replace(/[.,]/g, '')
      .slice(0, maxDecimals);
    cleaned = `${intPart},${decPart}`;
  } else {
    // No comma: allow dots for Brazilian thousands (e.g. 1.500.000) or mobile decimal dot (e.g. 12.50)
    const dotParts = cleaned.split('.');
    if (dotParts.length === 2) {
      cleaned = `${dotParts[0]}.${dotParts[1]}`;
    } else if (dotParts.length > 2) {
      // Keep multiple dots for thousands notation (e.g. 1.000.000), collapsing empty consecutive dots
      cleaned = dotParts
        .filter((part, idx) => idx === 0 || part.length > 0 || idx === dotParts.length - 1)
        .join('.');
    }
  }
  return cleaned;
}

export function parseMoneyInput(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/(?:R\$|US\$|BRL|EUR|USD|€|\$)/gi, '')
    .replace(/\s/g, '');
  if (!cleaned) return NaN;

  // Reject bare signs/separators or invalid characters
  if (!/^-?[\d.,]+$/.test(cleaned)) return NaN;
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  if (!unsigned || !/\d/.test(unsigned)) return NaN;

  let num: number;
  if (unsigned.includes(',') && unsigned.includes('.')) {
    const lastComma = unsigned.lastIndexOf(',');
    const lastDot = unsigned.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Brazilian format: 1.234,56
      const intPart = unsigned.slice(0, lastComma).replace(/\./g, '');
      const decPart = unsigned.slice(lastComma + 1);
      if (decPart.includes(',') || decPart.includes('.') || intPart.includes(',')) return NaN;
      num = Number(`${intPart || '0'}.${decPart}`);
    } else {
      // US/standard format: 1,234.56
      const intPart = unsigned.slice(0, lastDot).replace(/,/g, '');
      const decPart = unsigned.slice(lastDot + 1);
      if (decPart.includes('.') || decPart.includes(',') || intPart.includes('.')) return NaN;
      num = Number(`${intPart || '0'}.${decPart}`);
    }
  } else if (unsigned.includes(',')) {
    const parts = unsigned.split(',');
    if (parts.length > 2) {
      // Only valid as English thousands without decimals (e.g. 1,234,567)
      if (/^\d{1,3}(?:,\d{3})+$/.test(unsigned)) {
        num = Number(unsigned.replace(/,/g, ''));
      } else {
        return NaN;
      }
    } else {
      num = Number(`${parts[0] || '0'}.${parts[1]}`);
    }
  } else if (unsigned.includes('.')) {
    const parts = unsigned.split('.');
    if (parts.length > 2) {
      // Valid only as Brazilian thousands without decimals (e.g. 1.500.000)
      if (/^\d{1,3}(?:\.\d{3})+$/.test(unsigned)) {
        num = Number(unsigned.replace(/\./g, ''));
      } else {
        return NaN;
      }
    } else if (/^\d{1,3}\.\d{3}$/.test(unsigned)) {
      // Single dot with exactly 3 trailing digits (e.g. "1.500" -> 1500)
      num = Number(unsigned.replace('.', ''));
    } else {
      // Standard decimal dot (e.g. "12.5", "1500.50", ".50")
      num = Number(`${parts[0] || '0'}.${parts[1]}`);
    }
  } else {
    num = Number(unsigned);
  }

  if (!Number.isFinite(num)) return NaN;
  const signed = negative ? -num : num;
  return signed === 0 ? 0 : signed;
}

export function formatCompactAxisValue(v: number): string {
  const num = Number(v) || 0;
  const abs = Math.abs(num);
  if (abs >= 1000) {
    const k = num / 1000;
    return `${abs % 1000 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return String(Math.round(num));
}

export function computeBudgetProgress(
  spent: number,
  limitAmount: number,
  alertPercent: number,
): { pct: number; rawPct: number; over: boolean; warn: boolean } {
  if (!Number.isFinite(limitAmount) || limitAmount <= 0) {
    return { pct: 0, rawPct: 0, over: false, warn: false };
  }
  const safeSpent = roundMoney(Math.max(0, spent));
  const safeLimit = roundMoney(limitAmount);
  const rawPct = (safeSpent / safeLimit) * 100;
  const over = safeSpent >= safeLimit;
  const warn = !over && rawPct >= alertPercent;
  const pct = over ? Math.round(rawPct) : Math.min(99, Math.round(rawPct));
  return { pct, rawPct, over, warn };
}

export function getEffectiveMonth(tx: Transaction): string {
  if (tx.cardId && tx.invoiceMonth) {
    return tx.invoiceMonth;
  }
  return tx.date.slice(0, 7);
}

export function exportTransactionsCSV(
  transactions: Transaction[],
  accounts: Account[],
  cards: CreditCard[],
  categories: Category[],
  fileName: string,
): void {
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const cardMap = new Map(cards.map((c) => [c.id, c.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };

  const headers = [
    'Data',
    'Fatura',
    'Descrição',
    'Tipo',
    'Status',
    'Valor',
    'Conta / Cartão',
    'Categoria',
    'Subcategoria',
    'Parcela',
    'Recorrência',
    'Tags',
    'Observações',
  ];

  const rows = transactions.map((tx) => {
    const typeLabel =
      tx.type === 'income' ? 'Receita' : tx.type === 'expense' ? 'Despesa' : 'Transferência';
    const statusLabel = tx.status === 'paid' ? 'Efetivado' : 'Pendente';
    const origin = tx.cardId
      ? `Cartão: ${cardMap.get(tx.cardId) ?? '—'}`
      : tx.type === 'transfer'
        ? `${accMap.get(tx.accountId) ?? '—'} → ${accMap.get(tx.toAccountId) ?? '—'}`
        : accMap.get(tx.accountId) ?? '—';
    const cat =
      tx.splits.length > 0
        ? 'Multicategoria'
        : tx.type === 'transfer'
          ? 'Transferência'
          : catMap.get(tx.categoryId) ?? 'Sem categoria';
    const inst = tx.installmentTotal > 1 ? `${tx.installmentIndex}/${tx.installmentTotal}` : '';
    const recMap: Record<string, string> = {
      none: '',
      weekly: 'Semanal',
      monthly: 'Mensal',
      yearly: 'Anual',
    };
    const signedAmount = tx.type === 'expense' ? -tx.amount : tx.amount;
    return [
      escape(formatDateBR(tx.date)),
      escape(tx.invoiceMonth ? formatMonthLabel(tx.invoiceMonth, true) : ''),
      escape(tx.description),
      escape(typeLabel),
      escape(statusLabel),
      escape(signedAmount.toFixed(2).replace('.', ',')),
      escape(origin),
      escape(cat),
      escape(tx.subcategory),
      escape(inst),
      escape(recMap[tx.recurrence] ?? ''),
      escape(tx.tags.join(', ')),
      escape(tx.notes),
    ].join(';');
  });

  const csvContent = '\uFEFF' + [headers.map(escape).join(';'), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
