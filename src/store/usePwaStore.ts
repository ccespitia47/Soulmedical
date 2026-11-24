import { create } from 'zustand';
import { isStandalone } from '../lib/pwa';

/** Evento no estándar de Chrome/Edge/Android para instalar la app. */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type PwaState = {
  installPrompt: BeforeInstallPromptEvent | null;
  installed: boolean;
  promptInstall: () => Promise<void>;
};

export const usePwaStore = create<PwaState>((set, get) => ({
  installPrompt: null,
  installed: false,
  promptInstall: async () => {
    const ev = get().installPrompt;
    if (!ev) return;
    // prompt() solo se puede usar una vez por evento.
    set({ installPrompt: null });
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') set({ installed: true });
  },
}));

/**
 * `beforeinstallprompt` puede dispararse antes de que se monte cualquier
 * botón, por eso se escucha desde main.tsx al arrancar y se guarda en el store.
 */
export function initPwaListeners(): void {
  if (typeof window === 'undefined') return;
  usePwaStore.setState({ installed: isStandalone() });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.setState({ installPrompt: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    usePwaStore.setState({ installed: true, installPrompt: null });
  });
}
