import { Check, Moon, Palette, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { COLOR_THEMES, type ColorThemeId } from '../lib/themes';

interface ThemeCardGridProps {
  compact?: boolean;
}

export function ThemeCardGrid({ compact = false }: ThemeCardGridProps) {
  const { colorTheme, setColorTheme, notify } = useFinance();

  const handleSelect = (id: ColorThemeId, name: string) => {
    setColorTheme(id);
    notify(`Tema "${name}" aplicado.`, 'info');
  };

  return (
    <div className={`grid ${compact ? 'grid-cols-1 gap-1.5' : 'grid-cols-1 sm:grid-cols-2 gap-3'}`}>
      {COLOR_THEMES.map((item) => {
        const active = colorTheme === item.id;
        const gradientCss = `linear-gradient(135deg, ${item.gradient[0]} 0%, ${item.gradient[1]} 55%, ${item.gradient[2]} 100%)`;

        if (compact) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id, item.name)}
              aria-pressed={active}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-50 ring-1 ring-slate-300 dark:ring-slate-600'
                  : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-6 h-6 rounded-md shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                  style={{ backgroundImage: gradientCss }}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{item.name}</span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {item.tagline}
                  </span>
                </span>
              </span>
              {active && <Check className="w-3.5 h-3.5 shrink-0 fluxo-accent-text" />}
            </button>
          );
        }

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item.id, item.name)}
            aria-pressed={active}
            className={`group rounded-xl p-3 text-left border transition-all cursor-pointer ${
              active
                ? 'border-slate-400 dark:border-white/30 bg-slate-50 dark:bg-slate-800/70 shadow-sm'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            {/* Mini theme preview card */}
            <div
              className="relative h-14 rounded-lg p-2.5 overflow-hidden border border-white/10"
              style={{ backgroundColor: item.darkBg }}
            >
              <div
                className="absolute -right-4 -top-4 w-16 h-16 rounded-full opacity-35 blur-lg pointer-events-none"
                style={{ backgroundColor: item.gradient[1] }}
              />
              <div
                className="relative h-full rounded-md px-2.5 flex items-center justify-between gap-2 border border-white/10"
                style={{ backgroundColor: item.darkCard }}
              >
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div
                    className="h-2 rounded-full w-4/5"
                    style={{ backgroundImage: gradientCss }}
                  />
                  <div className="h-1.5 rounded-full w-1/2 bg-white/15" />
                </div>
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{
                    backgroundColor: item.accent,
                    boxShadow: `0 0 10px ${item.accent}`,
                  }}
                />
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {item.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {item.tagline}
                </p>
              </div>
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-opacity ${
                  active ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ backgroundImage: gradientCss, color: item.btnText }}
              >
                <Check className="w-3 h-3" />
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

interface ThemePickerButtonProps {
  placement?: 'top-right' | 'bottom-right';
  label?: string;
}

export function ThemePickerButton({
  placement = 'top-right',
  label,
}: ThemePickerButtonProps) {
  const { theme, toggleTheme } = useFinance();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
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

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Selecionar tema"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Selecionar tema de cores"
        className={`inline-flex items-center gap-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
          label ? 'px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700' : 'p-2'
        }`}
      >
        <Palette className="w-4 h-4 fluxo-accent-text" />
        {label && <span>{label}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Temas de cores"
          className={`absolute z-50 w-[min(15rem,calc(100vw-2rem))] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-3 space-y-2.5 ${
            placement === 'top-right'
              ? 'bottom-full -right-8 mb-2'
              : 'top-full right-0 mt-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <p className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Temas do Fluxxo
            </p>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:brightness-95 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
              <span>{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>
          </div>
          <ThemeCardGrid compact />
        </div>
      )}
    </div>
  );
}
