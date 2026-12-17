import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECHECK_MS, useToday } from './useToday'

describe('useToday', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 16, 23, 59, 30)) // local time
  })
  afterEach(() => vi.useRealTimers())

  it("gives today's local date", () => {
    const { result } = renderHook(() => useToday())
    expect(result.current).toBe('2026-12-16')
  })

  it('changes at midnight', () => {
    const { result } = renderHook(() => useToday())
    act(() => vi.advanceTimersByTime(RECHECK_MS))
    expect(result.current).toBe('2026-12-17')
  })

  it('is rechecked when the window is used again', () => {
    const { result } = renderHook(() => useToday())
    vi.setSystemTime(new Date(2026, 11, 18, 9, 0)) // the laptop slept for two days
    expect(result.current).toBe('2026-12-16')
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current).toBe('2026-12-18')
  })
})
