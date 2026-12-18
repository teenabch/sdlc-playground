import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { THEME_KEY } from '../lib/theme'

afterEach(() => {
  cleanup()
  // One test's mode mustn't leak into the next (dark-mode plan, risk 13).
  localStorage.removeItem(THEME_KEY)
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('style')
})

// Browser APIs Radix and cmdk use that jsdom doesn't have.
class ResizeObserverStandIn {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStandIn as unknown as typeof ResizeObserver
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}
