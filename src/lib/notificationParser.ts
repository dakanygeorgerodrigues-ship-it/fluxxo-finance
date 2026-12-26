import type { Account, Category, CreditCard, TransactionType } from '../types/finance';
import { getTodayISO, roundMoney } from './format';

export interface ParsedBankNotification {
  rawText: string;
  sourceApp: string;
  fingerprint: string;
  parsedType: TransactionType;
  amount: number;
  description: string;
  date: string;
  accountId: string;
  toAccountId: string;
  cardId: string;
  categoryId: string;
  confidence: 'high' | 'medium';
}

const KNOWN_BANKS = [
  'nubank',
  'nu ',
  'inter',
  'itaú',
  'itau',
  'bradesco',
  'santander',
  'banco do brasil',
  'bb',
  'caixa',
  'c6',
  'mercado pago',
  'mercadopago',
  'picpay',
  'btg',
  'pagbank',
  'pagseguro',
  'neon',
  'xp',
  'rico',
  'cora',
  'sicoob',
  'sicredi',
  'pan',
  'original',
  'next',
  'iti',
  'will',
  'digio',
];

const CATEGORY_RULES: Array<{ keywords: string[]; categoryNames: string[] }> = [
  {
    keywords: ['ifood', 'rappi', 'restaurante', 'lanchonete', 'padaria', 'burger', 'pizza', 'cafe', 'café', 'mercado', 'supermercado', 'atacad', 'carrefour', 'assai', 'assaí', 'extra', 'pao de acucar', 'pão de açúcar', 'hortifruti', 'mcdonalds', 'bk'],
    categoryNames: ['alimentação', 'alimentacao', 'mercado', 'supermercado'],
  },
  {
    keywords: ['uber', '99pop', '99 app', 'cabify', 'posto', 'ipiranga', 'shell', 'petrobras', 'combustível', 'combustivel', 'estacionamento', 'sem parar', 'pedagio', 'pedágio', 'metro', 'metrô', 'bilhete unico'],
    categoryNames: ['transporte', 'combustível', 'carro', 'mobilidade'],
  },
  {
    keywords: ['farmacia', 'farmácia', 'drogaria', 'droga raia', 'drogasil', 'pacheco', 'hospital', 'clinica', 'clínica', 'medico', 'médico', 'exame', 'laboratorio', 'consulta'],
    categoryNames: ['saúde', 'saude', 'farmácia'],
  },
  {
    keywords: ['netflix', 'spotify', 'disney', 'hbo', 'prime video', 'youtube', 'cinema', 'ingresso', 'steam', 'playstation', 'xbox', 'apple.com', 'google play'],
    categoryNames: ['assinaturas', 'lazer', 'entretenimento', 'streaming'],
  },
  {
    keywords: ['enel', 'cpfl', 'cemig', 'light', 'copel', 'sabesp', 'sanepar', 'cedae', 'vivo', 'claro', 'tim', 'oi', 'internet', 'aluguel', 'condominio', 'condomínio', 'energia', 'água', 'agua', 'gás', 'gas'],
    categoryNames: ['moradia', 'contas', 'casa', 'serviços'],
  },
  {
    keywords: ['salario', 'salário', 'pagamento recebido', 'proventos', 'holerite', 'remuneração'],
    categoryNames: ['salário', 'salario', 'renda'],
  },
  {
    keywords: ['dividendos', 'rendimento', 'jcp', 'resgate', 'cdi', 'tesouro', 'fii'],
    categoryNames: ['investimentos', 'rendimentos'],
  },
  {
    keywords: ['amazon', 'mercado livre', 'mercadolivre', 'shopee', 'magalu', 'magazine luiza', 'shein', 'aliexpress', 'renner', 'riachuelo', 'cea', 'zara'],
    categoryNames: ['compras', 'vestuário', 'shopping'],
  },
  {
    keywords: ['curso', 'faculdade', 'escola', 'udemy', 'alura', 'livraria', 'educação', 'educacao'],
    categoryNames: ['educação', 'educacao'],
  },
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function buildNotificationFingerprint(rawText: string, date: string, amount: number): string {
  const input = `${normalize(rawText).replace(/\s+/g, ' ').trim()}|${date}|${amount.toFixed(2)}`;
  let h1 = 2166136261;
  let h2 = 3735928559;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ ch, 2246822507);
  }
  const part1 = (h1 >>> 0).toString(36);
  const part2 = (h2 >>> 0).toString(36);
  return `ntf_${part1}_${part2}`.slice(0, 64);
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function extractAmount(text: string): number | null {
  // Prefer explicit BRL/currency prefixes (supports BR 1.250,50 and US 1,250.50)
  const numPattern =
    '\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d{1,3}(?:,\\d{3})+\\.\\d{2}|\\d{1,3}(?:\\.\\d{3})+(?!\\d)|\\d+,\\d{2}|\\d+\\.\\d{1,2}|\\d+';
  const patterns = [
    new RegExp(`(?:R\\$|BRL|US\\$|€)\\s*(${numPattern})`, 'i'),
    new RegExp(`valor\\s+(?:de\\s+)?(?:R\\$)?\\s*(${numPattern})`, 'i'),
    /(\d{1,3}(?:\.\d{3})*,\d{2})/,
  ];
  for (const re of patterns) {
    const match = text.match(re);
    if (match && match[1]) {
      const raw = match[1];
      let val: number;
      if (raw.includes(',') && raw.includes('.')) {
        if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
          val = Number(raw.replace(/\./g, '').replace(',', '.'));
        } else {
          val = Number(raw.replace(/,/g, ''));
        }
      } else if (raw.includes(',')) {
        val = Number(raw.replace(',', '.'));
      } else if (/^\d{1,3}(?:\.\d{3})+$/.test(raw)) {
        val = Number(raw.replace(/\./g, ''));
      } else {
        val = Number(raw);
      }
      if (Number.isFinite(val) && val > 0 && val <= 100000000) {
        return roundMoney(val);
      }
    }
  }
  return null;
}

function extractDate(text: string): string {
  const today = getTodayISO();
  const fullMatch = text.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (fullMatch) {
    const [, d, m, y] = fullMatch;
    if (isValidCalendarDate(Number(y), Number(m), Number(d))) {
      return `${y}-${m}-${d}`;
    }
  }
  const shortMatch = text.match(/\b(\d{2})\/(\d{2})\b/);
  if (shortMatch) {
    const [, d, m] = shortMatch;
    const year = Number(today.slice(0, 4));
    if (isValidCalendarDate(year, Number(m), Number(d))) {
      return `${year}-${m}-${d}`;
    }
  }
  return today;
}

function detectType(norm: string): { type: TransactionType; confidence: 'high' | 'medium' } {
  // Income / Receipts
  const incomeSignals = [
    'recebeu',
    'recebido',
    'recebida',
    'pix recebido',
    'transferencia recebida',
    'deposito',
    'voce recebeu',
    'credito em conta',
    'entrou na sua conta',
    'estorno',
    'reembolso',
    'cashback',
    'rendeu',
    'salario',
    'dividendos',
  ];
  if (incomeSignals.some((k) => norm.includes(k))) {
    return { type: 'income', confidence: 'high' };
  }

  // Internal transfers
  const transferSignals = [
    'entre suas contas',
    'para sua conta',
    'transferencia propria',
    'mesma titularidade',
  ];
  if (transferSignals.some((k) => norm.includes(k))) {
    return { type: 'transfer', confidence: 'high' };
  }

  // Expense / Purchases
  const expenseSignals = [
    'compra',
    'aprovada',
    'no debito',
    'no credito',
    'cartao',
    'pix enviado',
    'transferencia enviada',
    'voce enviou',
    'voce pagou',
    'voce transferiu',
    'pagamento realizado',
    'pagamento efetuado',
    'pagou',
    'debito em conta',
    'fatura',
    'saque',
  ];
  if (expenseSignals.some((k) => norm.includes(k))) {
    return { type: 'expense', confidence: 'high' };
  }

  return { type: 'expense', confidence: 'medium' };
}

function extractDescription(text: string, type: TransactionType): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();

  // Common Brazilian bank notification templates
  const patterns = [
    /(?:em|no estabelecimento|na loja|para)\s+([A-Za-zÀ-ÿ0-9*&'.,\- ]{2,48}?)(?:\s+(?:em|no dia|dia|às|as|com|usando|via|no valor|pelo|pela|final|\.)|$)/i,
    /(?:de)\s+([A-Za-zÀ-ÿ0-9*&'.,\- ]{2,48}?)(?:\s+(?:no valor|via|em|dia|às|as|pelo|na sua|\.)|$)/i,
  ];

  for (const re of patterns) {
    const match = cleaned.match(re);
    if (match && match[1]) {
      const candidate = match[1].replace(/[.,\-:]+$/, '').trim();
      const candNorm = normalize(candidate);
      if (
        candidate.length >= 2 &&
        !candNorm.startsWith('r$') &&
        !['sua conta', 'seu cartao', 'voce', 'credito', 'debito', 'pix'].includes(candNorm)
      ) {
        return candidate.slice(0, 120);
      }
    }
  }

  if (type === 'income') return 'Recebimento importado';
  if (type === 'transfer') return 'Transferência importada';
  return cleaned.slice(0, 64) || 'Compra importada';
}

function detectSourceBank(rawText: string, sourceApp?: string): string {
  if (sourceApp && sourceApp.trim()) return sourceApp.trim().slice(0, 60);
  const norm = normalize(rawText);
  for (const bank of KNOWN_BANKS) {
    const trimmed = bank.trim();
    const escaped = normalize(trimmed).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(norm)) {
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }
  }
  return '';
}

function matchCardOrAccount(
  rawText: string,
  sourceBank: string,
  type: TransactionType,
  accounts: Account[],
  cards: CreditCard[],
): { cardId: string; accountId: string } {
  const norm = normalize(`${sourceBank} ${rawText}`);
  const activeCards = cards.filter((c) => !c.archived);
  const activeAccounts = accounts.filter((a) => !a.archived);

  // 1. Detect explicit card mention (credit card purchase; exclude explicit debit/pix)
  const isDebitOrPix =
    norm.includes('no debito') ||
    norm.includes('debito em conta') ||
    norm.includes('pix enviado') ||
    norm.includes('pix recebido') ||
    (norm.includes('pix') && !norm.includes('credito'));
  const isCreditCardText =
    type === 'expense' &&
    !isDebitOrPix &&
    (norm.includes('credito') ||
      norm.includes('cartao') ||
      norm.includes('compra aprovada') ||
      norm.includes('fatura') ||
      norm.includes('final '));

  if (isCreditCardText && activeCards.length > 0) {
    // Match last four digits first
    const lastFourMatch = rawText.match(/(?:final|\*{2,4})\s*(\d{4})\b/i);
    if (lastFourMatch) {
      const byDigits = activeCards.find((c) => c.lastFour === lastFourMatch[1]);
      if (byDigits) return { cardId: byDigits.id, accountId: '' };
    }
    // Match card name
    const byName = activeCards.find((c) => norm.includes(normalize(c.name)));
    if (byName) return { cardId: byName.id, accountId: '' };
    // Match bank name inside card name
    if (sourceBank) {
      const bankNorm = normalize(sourceBank);
      const byBank = activeCards.find((c) => normalize(c.name).includes(bankNorm));
      if (byBank) return { cardId: byBank.id, accountId: '' };
    }
    // Only default to card if explicitly mentioned "crédito" and not "débito"/"pix"
    if (norm.includes('credito') && !norm.includes('debito') && !norm.includes('pix')) {
      return { cardId: activeCards[0].id, accountId: '' };
    }
  }

  // 2. Match bank account by name or institution
  if (activeAccounts.length > 0) {
    const byAccount = activeAccounts.find(
      (a) =>
        (a.name && norm.includes(normalize(a.name))) ||
        (a.institution && norm.includes(normalize(a.institution))),
    );
    if (byAccount) return { cardId: '', accountId: byAccount.id };
    if (sourceBank) {
      const bankNorm = normalize(sourceBank);
      const byBank = activeAccounts.find(
        (a) =>
          normalize(a.institution).includes(bankNorm) || normalize(a.name).includes(bankNorm),
      );
      if (byBank) return { cardId: '', accountId: byBank.id };
    }
    return { cardId: '', accountId: activeAccounts[0].id };
  }

  return { cardId: '', accountId: '' };
}

function suggestCategory(
  rawText: string,
  description: string,
  type: TransactionType,
  categories: Category[],
): string {
  if (type === 'transfer') return '';
  const kind = type === 'income' ? 'income' : 'expense';
  const eligible = categories.filter((c) => !c.archived && c.kind === kind);
  if (eligible.length === 0) return '';

  const hay = normalize(`${description} ${rawText}`);
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => hay.includes(normalize(kw)))) {
      const match = eligible.find((c) =>
        rule.categoryNames.some((name) => normalize(c.name).includes(normalize(name))),
      );
      if (match) return match.id;
    }
  }

  // Direct category name match
  const direct = eligible.find((c) => hay.includes(normalize(c.name)));
  return direct ? direct.id : '';
}

export function parseBankNotification(
  rawText: string,
  sourceApp: string | undefined,
  accounts: Account[],
  cards: CreditCard[],
  categories: Category[],
): ParsedBankNotification | null {
  const trimmed = (rawText || '').trim().slice(0, 500);
  if (!trimmed) return null;

  const amount = extractAmount(trimmed);
  if (!amount) return null;

  const norm = normalize(trimmed);
  const { type, confidence } = detectType(norm);
  const date = extractDate(trimmed);
  const description = extractDescription(trimmed, type);
  const detectedSource = detectSourceBank(trimmed, sourceApp);
  const { cardId, accountId } = matchCardOrAccount(trimmed, detectedSource, type, accounts, cards);
  const categoryId = suggestCategory(trimmed, description, type, categories);
  const fingerprint = buildNotificationFingerprint(trimmed, date, amount);

  return {
    rawText: trimmed,
    sourceApp: detectedSource || 'Notificação',
    fingerprint,
    parsedType: type,
    amount,
    description,
    date,
    accountId,
    toAccountId: '',
    cardId,
    categoryId,
    confidence,
  };
}

export function parseNotificationBatch(
  blockText: string,
  sourceApp: string | undefined,
  accounts: Account[],
  cards: CreditCard[],
  categories: Category[],
): ParsedBankNotification[] {
  const lines = blockText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6);

  const results: ParsedBankNotification[] = [];
  for (const line of lines) {
    const parsed = parseBankNotification(line, sourceApp, accounts, cards, categories);
    if (parsed) results.push(parsed);
  }
  return results;
}

export const SAMPLE_NOTIFICATION_TEXTS = [
  'Nubank: Compra de R$ 68,90 aprovada em iFood no cartão de crédito final 1234',
  'Itaú: Pix recebido de R$ 450,00 de Maria Oliveira em 26/12',
  'Inter: Pix enviado de R$ 120,00 para Posto Ipiranga',
];
