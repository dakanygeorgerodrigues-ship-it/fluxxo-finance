import type { AccountType, CardBrand, CategoryKind, RecurrenceKind } from '../types/finance';

export const COLOR_PALETTE = [
  '#047857', // emerald
  '#0f766e', // teal
  '#0369a1', // sky
  '#1d4ed8', // blue
  '#4338ca', // indigo
  '#be123c', // rose
  '#dc2626', // red
  '#c2410c', // orange
  '#b45309', // amber
  '#4d7c0f', // lime
  '#475569', // slate
  '#0f172a', // charcoal
];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Carteira / Dinheiro',
  investment: 'Investimentos',
  digital: 'Conta digital',
};

export const CARD_BRAND_LABELS: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  other: 'Outra',
};

export const RECURRENCE_LABELS: Record<RecurrenceKind, string> = {
  none: 'Não se repete',
  weekly: 'Semanal',
  monthly: 'Mensal (fixo)',
  yearly: 'Anual',
};

export const AVAILABLE_ICON_NAMES = [
  'utensils',
  'home',
  'car',
  'heart-pulse',
  'graduation-cap',
  'shopping-bag',
  'plane',
  'smartphone',
  'zap',
  'coffee',
  'briefcase',
  'trending-up',
  'gift',
  'wallet',
  'piggy-bank',
  'shield',
  'laptop',
  'music',
  'repeat',
  'tag',
];

export interface DefaultCategorySeed {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  subcategories: string[];
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  {
    id: 'cat_alimentacao',
    name: 'Alimentação',
    kind: 'expense',
    color: '#c2410c',
    icon: 'utensils',
    subcategories: ['Supermercado', 'Restaurante', 'Delivery', 'Padaria'],
  },
  {
    id: 'cat_moradia',
    name: 'Moradia',
    kind: 'expense',
    color: '#0369a1',
    icon: 'home',
    subcategories: ['Aluguel', 'Condomínio', 'Energia', 'Água', 'Internet'],
  },
  {
    id: 'cat_transporte',
    name: 'Transporte',
    kind: 'expense',
    color: '#475569',
    icon: 'car',
    subcategories: ['Combustível', 'Aplicativo', 'Manutenção', 'Estacionamento'],
  },
  {
    id: 'cat_saude',
    name: 'Saúde',
    kind: 'expense',
    color: '#be123c',
    icon: 'heart-pulse',
    subcategories: ['Farmácia', 'Consulta', 'Plano de saúde', 'Academia'],
  },
  {
    id: 'cat_educacao',
    name: 'Educação',
    kind: 'expense',
    color: '#4338ca',
    icon: 'graduation-cap',
    subcategories: ['Cursos', 'Livros', 'Mensalidade'],
  },
  {
    id: 'cat_lazer',
    name: 'Lazer e Assinaturas',
    kind: 'expense',
    color: '#b45309',
    icon: 'music',
    subcategories: ['Streaming', 'Viagem', 'Eventos', 'Jogos'],
  },
  {
    id: 'cat_compras',
    name: 'Compras',
    kind: 'expense',
    color: '#0f766e',
    icon: 'shopping-bag',
    subcategories: ['Vestuário', 'Casa', 'Eletrônicos'],
  },
  {
    id: 'cat_salario',
    name: 'Salário',
    kind: 'income',
    color: '#047857',
    icon: 'briefcase',
    subcategories: ['Mensal', 'Bônus', '13º / Férias'],
  },
  {
    id: 'cat_freelance',
    name: 'Renda Extra',
    kind: 'income',
    color: '#0f766e',
    icon: 'laptop',
    subcategories: ['Projetos', 'Consultoria', 'Vendas'],
  },
  {
    id: 'cat_rendimentos',
    name: 'Rendimentos',
    kind: 'income',
    color: '#1d4ed8',
    icon: 'trending-up',
    subcategories: ['Dividendos', 'CDB / Tesouro', 'Cashback'],
  },
];
