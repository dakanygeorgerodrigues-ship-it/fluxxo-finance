export type ColorThemeId =
  | 'emerald'
  | 'aurora'
  | 'sunset'
  | 'ocean'
  | 'graphite'
  | 'mint'
  | 'cerejeira'
  | 'cyber'
  | 'arctic'
  | 'copper';

export interface ColorThemeDefinition {
  id: ColorThemeId;
  name: string;
  tagline: string;
  gradient: [string, string, string];
  darkBg: string;
  darkCard: string;
  darkBorder: string;
  lightBg: string;
  accent: string;
  btnText: string;
  isNew?: boolean;
}

export const COLOR_THEME_STORAGE_KEY = 'fluxxo_color_theme';
export const DEFAULT_COLOR_THEME: ColorThemeId = 'emerald';

export const COLOR_THEMES: ColorThemeDefinition[] = [
  {
    id: 'emerald',
    name: 'Esmeralda Neon',
    tagline: 'Identidade oficial',
    gradient: ['#10B981', '#06B6D4', '#0284C7'],
    darkBg: '#060E1A',
    darkCard: '#0D192B',
    darkBorder: '#1A2B45',
    lightBg: '#F4F7FB',
    accent: '#22D3EE',
    btnText: '#FFFFFF',
  },
  {
    id: 'aurora',
    name: 'Roxo Aurora',
    tagline: 'Estilo fintech premium',
    gradient: ['#7C3AED', '#C026D3', '#EC4899'],
    darkBg: '#0B0714',
    darkCard: '#150E24',
    darkBorder: '#2A1D45',
    lightBg: '#F7F3FB',
    accent: '#D946EF',
    btnText: '#FFFFFF',
  },
  {
    id: 'sunset',
    name: 'Pôr do Sol Dourado',
    tagline: 'Energia e destaque',
    gradient: ['#F59E0B', '#F97316', '#EF4444'],
    darkBg: '#140B07',
    darkCard: '#21130D',
    darkBorder: '#3B2318',
    lightBg: '#FBF6F1',
    accent: '#FBBF24',
    btnText: '#1A0B02',
  },
  {
    id: 'ocean',
    name: 'Oceano Profundo',
    tagline: 'Foco e tranquilidade',
    gradient: ['#2563EB', '#0EA5E9', '#2DD4BF'],
    darkBg: '#050C17',
    darkCard: '#0B172A',
    darkBorder: '#182C4A',
    lightBg: '#F2F7FC',
    accent: '#38BDF8',
    btnText: '#FFFFFF',
  },
  {
    id: 'graphite',
    name: 'Grafite & Ouro',
    tagline: 'Minimalismo executivo',
    gradient: ['#EAB308', '#FDE047', '#CA8A04'],
    darkBg: '#0A0A0C',
    darkCard: '#151519',
    darkBorder: '#2A2A32',
    lightBg: '#F7F6F1',
    accent: '#FACC15',
    btnText: '#141105',
  },
  {
    id: 'mint',
    name: 'Menta & Lavanda',
    tagline: 'Suave e contemporâneo',
    gradient: ['#34D399', '#60A5FA', '#A78BFA'],
    darkBg: '#0B0F19',
    darkCard: '#131A2B',
    darkBorder: '#242F4B',
    lightBg: '#F3F6FC',
    accent: '#818CF8',
    btnText: '#0B1020',
  },
  {
    id: 'cerejeira',
    name: 'Cerejeira Noturna',
    tagline: 'Elegante e vibrante',
    gradient: ['#F43F5E', '#FB7185', '#C084FC'],
    darkBg: '#13070D',
    darkCard: '#210E17',
    darkBorder: '#3D1B2B',
    lightBg: '#FDF3F6',
    accent: '#FB7185',
    btnText: '#FFFFFF',
    isNew: true,
  },
  {
    id: 'cyber',
    name: 'Ciber Lima',
    tagline: 'Alta energia e precisão',
    gradient: ['#84CC16', '#10B981', '#06B6D4'],
    darkBg: '#070E09',
    darkCard: '#0F1C13',
    darkBorder: '#1E3726',
    lightBg: '#F3F9F4',
    accent: '#A3E635',
    btnText: '#071405',
    isNew: true,
  },
  {
    id: 'arctic',
    name: 'Gelo Nórdico',
    tagline: 'Minimalista e glacial',
    gradient: ['#94A3B8', '#38BDF8', '#E2E8F0'],
    darkBg: '#070B11',
    darkCard: '#101722',
    darkBorder: '#212E42',
    lightBg: '#F3F6FA',
    accent: '#7DD3FC',
    btnText: '#08111E',
    isNew: true,
  },
  {
    id: 'copper',
    name: 'Cobre & Café',
    tagline: 'Aconchegante e sóbrio',
    gradient: ['#D97706', '#B45309', '#FDBA74'],
    darkBg: '#100B08',
    darkCard: '#1B130F',
    darkBorder: '#33251D',
    lightBg: '#FAF5F0',
    accent: '#F59E0B',
    btnText: '#170C03',
    isNew: true,
  },
];

export function isValidColorThemeId(value: string | null | undefined): value is ColorThemeId {
  return COLOR_THEMES.some((t) => t.id === value);
}

export function getColorTheme(id: ColorThemeId): ColorThemeDefinition {
  return COLOR_THEMES.find((t) => t.id === id) || COLOR_THEMES[0];
}

export function getStoredColorTheme(): ColorThemeId {
  try {
    const saved = localStorage.getItem(COLOR_THEME_STORAGE_KEY);
    return isValidColorThemeId(saved) ? saved : DEFAULT_COLOR_THEME;
  } catch {
    return DEFAULT_COLOR_THEME;
  }
}

export function saveColorTheme(id: ColorThemeId): void {
  try {
    localStorage.setItem(COLOR_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function applyColorTheme(id: ColorThemeId, mode: 'light' | 'dark'): void {
  const def = getColorTheme(id);
  const root = document.documentElement;
  root.setAttribute('data-color-theme', def.id);
  root.style.colorScheme = mode;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', mode === 'dark' ? def.darkBg : def.lightBg);
  }
}
