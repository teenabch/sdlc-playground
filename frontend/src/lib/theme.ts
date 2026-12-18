// Light or dark mode (spec R13). The mode is kept in this browser's local storage, and
// index.html's inline script applies it before the page draws, under the same key.

export type ThemeMode = 'light' | 'dark'

export const THEME_KEY = 'accountable.theme'

/** The remembered mode. A missing, unknown or unreadable value means light (R13.3). */
export function readTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    // Some browser settings block storage: that means light, with no error (plan risk 11).
    return 'light'
  }
}

/** Remembers the mode. If storage is blocked, the mode still applies for this visit. */
export function saveTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode)
  } catch {
    // Storage is blocked: the switch still works until the page is reloaded.
  }
}

/** Sets the mode on <html>, so the tokens and the browser's own controls follow it (D2.2). */
export function applyTheme(mode: ThemeMode): void {
  const html = document.documentElement
  if (mode === 'dark') {
    html.dataset.theme = 'dark'
    html.style.colorScheme = 'dark'
  } else {
    delete html.dataset.theme
    html.style.removeProperty('color-scheme')
    if (!html.getAttribute('style')) html.removeAttribute('style')
  }
}
