import { Component, type ErrorInfo, type ReactNode } from 'react';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: formatUserFriendlyFirestoreError(error),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center fluxo-canvas-bg p-6">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Algo interrompeu a exibição
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {this.state.message || 'Ocorreu um erro inesperado ao carregar seus dados financeiros.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 w-full py-2.5 px-4 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
