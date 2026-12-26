import { ArrowRight, CalendarDays, CreditCard, PieChart, ShieldCheck, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { ThemePickerButton } from './ThemePicker';

const FLUXO_LOGO_PATH = '/assets/aistudio/image_e68c1e6d.png';

export function LoginView() {
  const { signInWithGoogle, signInError } = useFinance();
  const [signingIn, setSigningIn] = useState(false);
  const [imageError, setImageError] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen fluxo-canvas-bg text-slate-900 dark:text-slate-100 grid lg:grid-cols-12">
      {/* Left panel: Brand, value proposition, and Google Sign-In */}
      <div className="lg:col-span-7 flex flex-col justify-between p-8 sm:p-12 lg:p-16">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={FLUXO_LOGO_PATH}
              alt="Logo Fluxxo"
              className="w-10 h-10 rounded-xl object-cover shadow-md ring-1 ring-cyan-500/25 shrink-0"
            />
            <span className="font-display text-xl font-extrabold tracking-tight fluxo-gradient-text whitespace-nowrap">
              Fluxxo
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Controle suas finanças
            </span>
            <ThemePickerButton placement="bottom-right" label="Temas" />
          </div>
        </div>

        <div className="max-w-xl my-12">
          <p className="text-sm font-semibold fluxo-gradient-text inline-block">
            Clareza financeira em um único lugar
          </p>
          <h1
            className="mt-4 font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.08]"
            style={{ fontSize: 'clamp(2.2rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
          >
            Domine contas, cartões, empréstimos e metas sem planilhas complexas.
          </h1>
          <p className="mt-5 text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
            Organize receitas, despesas fixas, compras parceladas e multicategorias com previsão de
            saldo mensal, orçamentos inteligentes e sincronização segura na nuvem.
          </p>

          <div className="mt-8 grid sm:grid-cols-2 gap-x-8 gap-y-4 border-t border-slate-200/80 dark:border-slate-800 pt-8">
            <div className="flex items-start gap-3">
              <Wallet className="w-4 h-4 mt-0.5 fluxo-accent-text shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Múltiplas contas
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Saldo efetivado, previsto e transferências.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CreditCard className="w-4 h-4 mt-0.5 fluxo-accent-text shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Cartões e faturas
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Fechamento automático e parcelamento real.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarDays className="w-4 h-4 mt-0.5 fluxo-accent-text shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Calendário e alertas
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Visualize vencimentos e fluxo dia a dia.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <PieChart className="w-4 h-4 mt-0.5 fluxo-accent-text shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Relatórios e exportação
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gráficos dinâmicos, orçamentos e CSV.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col sm:flex-row sm:items-center gap-4">
            <button
              type="button"
              onClick={handleLogin}
              disabled={signingIn}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold fluxo-gradient-btn rounded-lg disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <span>{signingIn ? 'Conectando...' : 'Entrar com Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 shrink-0 fluxo-accent-text" />
              <span>Seus dados ficam isolados e acessíveis apenas na sua conta.</span>
            </div>
          </div>

          {signInError && (
            <div
              role="alert"
              className="mt-4 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs sm:text-sm text-rose-800 dark:text-rose-200 leading-relaxed break-words max-w-xl"
            >
              {signInError}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-500">
          <span>© 2026 Fluxxo</span>
          <span aria-hidden="true">·</span>
          <span>Controle suas finanças</span>
        </div>
      </div>

      {/* Right panel: Fluxxo midnight brand showcase */}
      <div className="hidden lg:flex lg:col-span-5 relative fluxo-hero-surface border-0 border-l flex-col items-center justify-between p-12 overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-30"
          style={{ backgroundColor: 'var(--theme-grad-2)' }}
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-30"
          style={{ backgroundColor: 'var(--theme-grad-1)' }}
        />

        <div className="w-full" />

        <div className="relative z-10 flex flex-col items-center text-center">
          {!imageError ? (
            <div className="relative">
              <div
                aria-hidden="true"
                className="absolute -inset-4 rounded-[2.2rem] blur-2xl opacity-35"
                style={{
                  backgroundImage:
                    'linear-gradient(135deg, var(--theme-grad-1), var(--theme-grad-2), var(--theme-grad-3))',
                }}
              />
              <img
                src={FLUXO_LOGO_PATH}
                alt="Fluxxo — Controle suas finanças"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="relative w-64 h-64 rounded-[2rem] object-cover shadow-2xl ring-1 ring-white/15"
              />
            </div>
          ) : (
            <div className="text-center">
              <p className="font-display text-4xl font-extrabold text-white">Fluxxo</p>
              <p className="mt-2 text-sm text-cyan-200/90">Controle suas finanças.</p>
            </div>
          )}
        </div>

        <div className="relative z-10 max-w-sm text-center">
          <p className="font-display text-lg font-semibold leading-snug text-white">
            Veja hoje como o seu saldo vai terminar o mês.
          </p>
          <p className="mt-2 text-sm text-slate-300/90 leading-relaxed">
            Receitas, despesas recorrentes, faturas e empréstimos consolidados em tempo real.
          </p>
        </div>
      </div>
    </div>
  );
}
