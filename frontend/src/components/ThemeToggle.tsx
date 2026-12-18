import { Moon } from 'lucide-react'
import { useState } from 'react'
import { applyTheme, readTheme, saveTheme, type ThemeMode } from '../lib/theme'

/**
 * The sidebar's "Dark mode" toggle (R13.2, D3): a moon, the label and a small on/off switch,
 * in the sidebar's own colors. The label stays the same; screen readers hear whether it's pressed.
 */
export function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>(readTheme)
  const dark = mode === 'dark'

  const toggle = () => {
    const next: ThemeMode = dark ? 'light' : 'dark'
    applyTheme(next)
    saveTheme(next)
    setMode(next)
  }

  return (
    <button
      type="button"
      aria-pressed={dark}
      onClick={toggle}
      className="mt-auto flex items-center gap-3 rounded-control px-3 py-[9px] text-left font-medium text-ink-on-dark hover:bg-white/[0.04] hover:text-white"
    >
      <Moon className="size-[18px] opacity-85" aria-hidden="true" />
      Dark mode
      <span
        aria-hidden="true"
        className={`ml-auto flex h-[18px] w-8 flex-none items-center rounded-full p-0.5 ${dark ? 'bg-primary' : 'bg-white/20'}`}
      >
        <span className={`size-3.5 rounded-full ${dark ? 'translate-x-3.5 bg-midnight' : 'bg-white'}`} />
      </span>
    </button>
  )
}
