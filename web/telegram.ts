interface WebApp {
  initData: string;
  ready(): void;
  expand(): void;
  openLink(url: string): void;
  showConfirm(message: string, callback: (ok: boolean) => void): void;
  BackButton: { show(): void; hide(): void; onClick(fn: () => void): void; offClick(fn: () => void): void };
}

// У звичайному браузері скрипт Telegram може не завантажитися, а initData порожній.
const webApp = (window as unknown as { Telegram?: { WebApp: WebApp } }).Telegram?.WebApp;

export const tg = webApp?.initData ? webApp : undefined;

export const confirmAction = (message: string) =>
  new Promise<boolean>((done) => (tg ? tg.showConfirm(message, done) : done(window.confirm(message))));
