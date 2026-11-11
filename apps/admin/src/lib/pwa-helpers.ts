export type PwaPlatform = 'android' | 'ios' | 'desktop';

export type PwaInstallMode =
  | 'standalone'
  | 'installed'
  | 'prompt-ready'
  | 'ios-safari-guide'
  | 'ios-other-browser-guide'
  | 'android-browser-guide'
  | 'desktop-browser-guide'
  | 'unsupported';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export function detectPwaPlatform(
  userAgent: string,
  maxTouchPoints = 0,
  navigatorPlatform = '',
): PwaPlatform {
  const ua = userAgent || '';
  const plat = navigatorPlatform || '';

  if (/iPad|iPhone|iPod/i.test(ua)) {
    return 'ios';
  }
  // iPadOS 13+ reports Macintosh in userAgent with multi-touch support.
  if (/MacIntel|Macintosh/i.test(plat || ua) && maxTouchPoints > 1) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function isIosSafariBrowser(userAgent: string): boolean {
  const ua = userAgent || '';
  if (!/Safari/i.test(ua)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA/i.test(ua);
}

export function isStandaloneDisplayMode(input: {
  displayModeStandalone?: boolean;
  displayModeWco?: boolean;
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  return Boolean(
    input.displayModeStandalone ||
      input.displayModeWco ||
      input.navigatorStandalone === true ||
      input.referrer?.startsWith('android-app://'),
  );
}

export function resolvePwaInstallMode(input: {
  isStandalone: boolean;
  isInstalled: boolean;
  hasDeferredPrompt: boolean;
  platform: PwaPlatform;
  isIosSafari: boolean;
  supportsServiceWorker: boolean;
}): PwaInstallMode {
  if (input.isStandalone) return 'standalone';
  if (input.isInstalled) return 'installed';
  if (input.hasDeferredPrompt) return 'prompt-ready';
  if (input.platform === 'ios') {
    return input.isIosSafari ? 'ios-safari-guide' : 'ios-other-browser-guide';
  }
  if (!input.supportsServiceWorker) return 'unsupported';
  return input.platform === 'android' ? 'android-browser-guide' : 'desktop-browser-guide';
}

