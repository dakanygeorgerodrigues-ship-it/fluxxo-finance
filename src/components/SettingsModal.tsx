import { AlertTriangle, Moon, Palette, RotateCcw, Sun, Trash2, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useFinance } from '../context/FinanceContext';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { Modal } from './Modal';
import { ThemeCardGrid } from './ThemePicker';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    user,
    profile,
    accounts,
    cards,
    transactions,
    budgets,
    goals,
    loans,
    importedNotifications,
    theme,
    toggleTheme,
    updateProfileDetails,
    resetAccountData,
    notify,
  } = useFinance();

  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDisplayName(profile?.displayName || user?.displayName || '');
      setBirthDate(profile?.birthDate || '');
      setProfileError('');
      setConfirmingReset(false);
      setResetPhrase('');
      setResetError('');
    }
    wasOpenRef.current = open;
  }, [open, profile, user]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError('');
    if (!displayName.trim()) {
      setProfileError('Informe o seu nome.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfileDetails({
        displayName: displayName.trim(),
        birthDate,
      });
      notify('Perfil atualizado com sucesso.');
    } catch (err) {
      setProfileError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmReset = async () => {
    if (resetPhrase.trim().toUpperCase() !== 'RESETAR') {
      setResetError('Digite RESETAR para confirmar a exclusão de todos os dados.');
      return;
    }
    setResetError('');
    setResetting(true);
    try {
      await resetAccountData();
      notify('Todas as informações financeiras foram resetadas.');
      setConfirmingReset(false);
      setResetPhrase('');
      onClose();
    } catch (err) {
      setResetError(formatUserFriendlyFirestoreError(err));
    } finally {
      setResetting(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  const totalRecords =
    accounts.length +
    cards.length +
    loans.length +
    transactions.length +
    budgets.length +
    goals.length +
    importedNotifications.length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Conta e configurações"
      subtitle={user?.email || 'Conta Google conectada'}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Profile section */}
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>Dados do perfil</span>
          </div>

          <div>
            <label htmlFor="prof-email" className={labelCls}>
              E-mail da conta Google
            </label>
            <input
              id="prof-email"
              type="email"
              value={user?.email || ''}
              disabled
              className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 dark:text-slate-400 cursor-not-allowed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className={labelCls}>
                Nome
              </label>
              <input
                id="prof-name"
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Seu nome"
                className={inputCls}
                required
              />
            </div>
            <div>
              <label htmlFor="prof-birth" className={labelCls}>
                Data de nascimento
              </label>
              <input
                id="prof-birth"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </div>
          </div>

          {profileError && (
            <p className="text-xs text-rose-700 dark:text-rose-400">{profileError}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
            >
              {savingProfile ? 'Salvando...' : 'Salvar perfil'}
            </button>
          </div>
        </form>

        {/* Appearance & Theme selector */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Palette className="w-4 h-4 fluxo-accent-text" />
              <span>Aparência e temas</span>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:brightness-95 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Moon className="w-3.5 h-3.5 fluxo-accent-text" />
                  <span>Modo escuro</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 fluxo-accent-text" />
                  <span>Modo claro</span>
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Escolha a paleta de cores do Fluxxo. O modo escuro vem ativado por padrão.
          </p>
          <ThemeCardGrid />
        </div>

        {/* Danger zone: Reset all data */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
            <RotateCcw className="w-4 h-4" />
            <span>Resetar informações</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Apaga permanentemente suas contas ({accounts.length}), cartões ({cards.length}),
            empréstimos ({loans.length}), lançamentos ({transactions.length}), orçamentos (
            {budgets.length}), metas ({goals.length}) e notificações importadas (
            {importedNotifications.length}). As categorias padrão serão restauradas e seu perfil
            será mantido.
          </p>

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => {
                setResetError('');
                setResetPhrase('');
                setConfirmingReset(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950 border border-rose-200 dark:border-rose-900 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Resetar todas as informações
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <p className="leading-relaxed">
                  Atenção: esta ação não pode ser desfeita e removerá{' '}
                  <strong>{totalRecords} registro(s)</strong> financeiros. Para confirmar, digite{' '}
                  <strong className="font-mono">RESETAR</strong> abaixo.
                </p>
              </div>
              <input
                type="text"
                value={resetPhrase}
                onChange={(e) => {
                  setResetPhrase(e.target.value);
                  setResetError('');
                }}
                placeholder="Digite RESETAR"
                aria-label="Confirmação para resetar dados"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-rose-300 dark:border-rose-800 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-rose-600"
              />
              {resetError && (
                <p className="text-xs text-rose-700 dark:text-rose-400">{resetError}</p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => {
                    setConfirmingReset(false);
                    setResetPhrase('');
                    setResetError('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={resetting || resetPhrase.trim().toUpperCase() !== 'RESETAR'}
                  onClick={handleConfirmReset}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {resetting ? 'Resetando...' : 'Confirmar e apagar tudo'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
