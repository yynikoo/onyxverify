/** Minimal typings for the parts of telegram-web-app.js this app uses. */
interface TelegramWebApp {
  initData: string;
  /** Parsed initData. Not trusted: only used to notice an account switch; the server verifies initData. */
  initDataUnsafe?: { user?: { id: number } };
  colorScheme?: "light" | "dark";
  ready: () => void;
  isFullscreen?: boolean;
  platform?: string;
  isVersionAtLeast?: (version: string) => boolean;
  requestFullscreen?: () => void;
  safeAreaInset?: { top: number; bottom: number; left: number; right: number };
  contentSafeAreaInset?: { top: number; bottom: number; left: number; right: number };
  onEvent?: (event: string, handler: () => void) => void;
  offEvent?: (event: string, handler: () => void) => void;
  expand: () => void;
  openInvoice?: (url: string, callback?: (status: "paid" | "cancelled" | "failed" | "pending") => void) => void;
  openTelegramLink?: (url: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  showConfirm?: (message: string, callback: (confirmed: boolean) => void) => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
}

interface Window {
  Telegram?: { WebApp?: TelegramWebApp };
  onTelegramAuth?: (user: Record<string, unknown>) => void;
}
