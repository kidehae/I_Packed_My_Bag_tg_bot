import type { PlayerProfile } from '../types/game';

interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  const tg = window.Telegram?.WebApp;
  if (!tg || !tg.initData) {
    return null;
  }
  return tg;
}

export function isTelegramMiniApp(): boolean {
  return Boolean(getTelegramWebApp());
}

export function getTelegramInitData(): string | null {
  return getTelegramWebApp()?.initData ?? null;
}

export function initTelegramMiniApp(): {
  isTelegram: boolean;
  startParam: string | null;
  user: PlayerProfile | null;
} {
  const tg = getTelegramWebApp();
  if (!tg) {
    const params = new URLSearchParams(window.location.search);
    return {
      isTelegram: false,
      startParam: params.get('invite') || params.get('start') || null,
      user: null,
    };
  }

  tg.ready();
  tg.expand();
  tg.setHeaderColor?.('#111111');
  tg.setBackgroundColor?.('#111111');

  const rawUser = tg.initDataUnsafe?.user;
  const user: PlayerProfile | null = rawUser
    ? {
        id: `tg_${rawUser.id}`,
        telegramId: String(rawUser.id),
        firstName: rawUser.first_name,
        username: rawUser.username ?? null,
        isTelegramUser: true,
      }
    : null;

  return {
    isTelegram: true,
    startParam: tg.initDataUnsafe?.start_param ?? null,
    user,
  };
}

export function triggerHaptic(type: 'tap' | 'success' | 'error' | 'warning'): void {
  const haptics = getTelegramWebApp()?.HapticFeedback;
  if (!haptics) return;
  if (type === 'tap') {
    haptics.impactOccurred('light');
  } else {
    haptics.notificationOccurred(type);
  }
}

export async function shareInviteLink(url: string, text: string): Promise<'shared' | 'copied'> {
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    tg.openTelegramLink(shareUrl);
    return 'shared';
  }

  if (navigator.share) {
    try {
      await navigator.share({ title: 'I Packed My Bag', text, url });
      return 'shared';
    } catch {
      // User dismissed or share unavailable — fall through to clipboard
    }
  }

  await navigator.clipboard.writeText(url);
  return 'copied';
}
