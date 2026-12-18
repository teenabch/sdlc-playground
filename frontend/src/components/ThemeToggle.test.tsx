import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { readTheme, THEME_KEY } from '../lib/theme'
import { ThemeToggle } from './ThemeToggle'

const html = document.documentElement
const toggle = () => screen.getByRole('button', { name: 'Dark mode' })

describe('ThemeToggle', () => {
  it('is a Dark mode button, not pressed in light mode', () => {
    render(<ThemeToggle />)
    expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    expect(html).not.toHaveAttribute('data-theme')
  })

  it('turns dark mode on and saves it, then back off, keeping its label', async () => {
    render(<ThemeToggle />)
    await userEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-pressed', 'true')
    expect(html).toHaveAttribute('data-theme', 'dark')
    expect(readTheme()).toBe('dark')

    await userEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    expect(html).not.toHaveAttribute('data-theme')
    expect(readTheme()).toBe('light')
  })

  it('starts pressed when dark is saved', () => {
    localStorage.setItem(THEME_KEY, 'dark')
    render(<ThemeToggle />)
    expect(toggle()).toHaveAttribute('aria-pressed', 'true')
  })

  it('switches with Enter and with Space', async () => {
    render(<ThemeToggle />)
    toggle().focus()
    await userEvent.keyboard('{Enter}')
    expect(html).toHaveAttribute('data-theme', 'dark')
    await userEvent.keyboard(' ')
    expect(html).not.toHaveAttribute('data-theme')
  })
})
