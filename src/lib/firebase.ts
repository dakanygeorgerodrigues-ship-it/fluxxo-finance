import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFriendlyFirestoreError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('Quota exceeded')) {
    return 'Limite diário gratuito do banco de dados atingido. Ele será renovado amanhã (meia-noite PT).';
  }
  if (msg.includes('Missing or insufficient permissions')) {
    return 'Permissão insuficiente para realizar esta operação. Verifique se sua conta está autenticada.';
  }
  if (msg.includes('offline')) {
    return 'Sem conexão com o banco de dados. Verifique sua internet e tente novamente.';
  }
  try {
    const parsed = JSON.parse(msg) as Partial<FirestoreErrorInfo>;
    if (parsed?.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Limite diário gratuito do banco de dados atingido. Ele será renovado amanhã.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Não foi possível concluir a operação por falta de permissão.';
      }
      return parsed.error;
    }
  } catch {
    // Plain message
  }
  return 'Ocorreu um erro ao sincronizar os dados. Tente novamente.';
}

export function formatAuthErrorMessage(error: unknown): string | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  const identifier = code || msg;

  // User intentionally closed the popup or triggered a second click
  if (
    identifier.includes('popup-closed-by-user') ||
    identifier.includes('cancelled-popup-request')
  ) {
    return null;
  }

  if (identifier.includes('popup-blocked')) {
    return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site na barra de endereço e tente novamente. (auth/popup-blocked)';
  }

  if (identifier.includes('unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'este domínio';
    return `O domínio "${host}" não está autorizado no Firebase Authentication. Adicione-o em Authentication → Settings → Authorized domains no console do Firebase. (auth/unauthorized-domain)`;
  }

  if (identifier.includes('operation-not-allowed')) {
    return 'O login com Google não está ativado neste projeto Firebase. Ative o provedor Google em Authentication → Sign-in method. (auth/operation-not-allowed)';
  }

  if (identifier.includes('network-request-failed')) {
    return 'Falha de conexão ao acessar o login do Google. Verifique sua internet ou se algum bloqueador/extensão está impedindo o acesso. (auth/network-request-failed)';
  }

  if (
    identifier.includes('web-storage-unsupported') ||
    identifier.includes('missing-or-invalid-nonce')
  ) {
    return `O navegador bloqueou cookies ou armazenamento necessários para o login com Google. Permita cookies de terceiros ou tente em outro navegador. (${code || 'storage'})`;
  }

  if (identifier.includes('user-disabled')) {
    return 'Esta conta Google está desativada neste projeto. (auth/user-disabled)';
  }

  if (identifier.includes('internal-error')) {
    return 'Erro interno ao abrir o login com Google. Libere pop-ups e cookies de terceiros neste site e tente novamente. (auth/internal-error)';
  }

  if (identifier.includes('invalid-api-key') || identifier.includes('app-deleted')) {
    return `Configuração do Firebase inválida ou desatualizada. (${code || 'config'})`;
  }

  return `Não foi possível entrar com o Google (${code || 'erro desconhecido'}). Verifique se pop-ups e cookies estão liberados e tente novamente.`;
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
