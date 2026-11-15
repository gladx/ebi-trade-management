import { createContext, type ReactNode, useContext, useEffect } from 'react';

import { DEFAULT_SETTINGS, type UserSettings } from '../../shared/format';

const SettingsContext = createContext<UserSettings>(DEFAULT_SETTINGS);

export function SettingsProvider({ value, children }: { value: UserSettings; children: ReactNode }) {
  useApplyTheme(value.theme);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): UserSettings {
  return useContext(SettingsContext);
}

/** Page background per theme (tokens.css `--bg`), for the browser chrome / status bar. */
const THEME_COLOR = { light: '#F5F6F9', dark: '#0D1117' };

/**
 * Keeps <html class="dark"> and <meta name="theme-color"> in sync with the theme setting (and the OS when
 * set to «سیستم»).
 */
export function useApplyTheme(theme: UserSettings['theme']) {
  useEffect(() => {
    try {
      localStorage.setItem('tm-theme', theme);
    } catch {}
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', THEME_COLOR[dark ? 'dark' : 'light']);
    };
    apply();
    if (theme !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}
