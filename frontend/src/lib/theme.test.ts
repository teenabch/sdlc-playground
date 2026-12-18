import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, readTheme, saveTheme, THEME_KEY } from './theme'

const html = document.documentElement

afterEach(() => vi.restoreAllMocks())

describe('readTheme', () => {
  it('gives light when nothing is saved', () => {
    expect(readTheme()).toBe('light')
  })

  it('gives dark when dark is saved', () => {
    localStorage.setItem(THEME_KEY, 'dark')
    expect(readTheme()).toBe('dark')
  })

  it('gives light for a value it does not know', () => {
    localStorage.setItem(THEME_KEY, 'sepia')
    expect(readTheme()).toBe('light')
  })

  it('gives light when storage throws on reading', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(readTheme()).toBe('light')
  })
})

describe('saveTheme', () => {
  it('saves what readTheme reads back', () => {
    saveTheme('dark')
    expect(readTheme()).toBe('dark')
    saveTheme('light')
    expect(readTheme()).toBe('light')
  })

  it('still lets the mode switch when storage throws on writing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(() => saveTheme('dark')).not.toThrow()
    applyTheme('dark')
    expect(html).toHaveAttribute('data-theme', 'dark')
  })
})

describe('applyTheme', () => {
  it('sets data-theme and color-scheme on <html> for dark, and removes both for light', () => {
    applyTheme('dark')
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(html.style.colorScheme).toBe('dark')
    applyTheme('light')
    expect(html).not.toHaveAttribute('data-theme')
    expect(html).not.toHaveAttribute('style')
  })
})

describe("index.html's inline script", () => {
  const page = readFileSync(path.join(import.meta.dirname, '..', '..', 'index.html'), 'utf8')
  const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? ''
  const run = () => new Function(script)()

  it('is a classic script at the top of <head>, before anything that draws', () => {
    expect(script).not.toBe('')
    expect(page.indexOf('<script>')).toBeLessThan(page.indexOf('<link'))
  })

  it('applies a saved dark, under the key theme.ts uses', () => {
    localStorage.setItem(THEME_KEY, 'dark')
    run()
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(html.style.colorScheme).toBe('dark')
  })

  it('leaves light alone, including when storage throws', () => {
    localStorage.setItem(THEME_KEY, 'light')
    run()
    expect(html).not.toHaveAttribute('data-theme')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(run).not.toThrow()
    expect(html).not.toHaveAttribute('data-theme')
  })
})
