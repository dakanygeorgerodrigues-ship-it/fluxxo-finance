import { Download, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 font-semibold fluxo-gradient-btn rounded-lg cursor-pointer whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-4 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Instalar app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Instalar no iPhone</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Instalar Fluxxo no iPhone / iPad"
        >
          <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
            <p>
              Para receber alertas de vencimento diretamente no iOS, adicione o Fluxxo à tela de
              início:
            </p>
            <ol className="list-decimal list-inside space-y-2 text-sm">
              <li>Toque no ícone <strong>Compartilhar</strong> na barra inferior do Safari.</li>
              <li>Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.</li>
              <li>Confirme em <strong>Adicionar</strong> e abra o Fluxxo pelo novo ícone.</li>
            </ol>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return null;
}
