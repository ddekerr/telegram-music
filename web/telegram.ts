interface WebApp {
  initData: string;
  ready(): void;
  expand(): void;
  openLink(url: string): void;
  showConfirm(message: string, callback: (ok: boolean) => void): void;
  BackButton: { show(): void; hide(): void; onClick(fn: () => void): void; offClick(fn: () => void): void };
}

export const tg = (window as unknown as { Telegram: { WebApp: WebApp } }).Telegram.WebApp;

export const confirmAction = (message: string) =>
  new Promise<boolean>((done) => tg.showConfirm(message, done));
