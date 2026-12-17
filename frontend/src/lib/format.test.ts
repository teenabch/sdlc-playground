// Runs with TZ=America/Los_Angeles (scripts/test.mjs), to catch dates read as UTC.
import { describe, expect, it } from 'vitest'
import { axisMoney, date, dateTime, dayAndTime, money, percent, relativeTime, shortDate, time } from './format'

describe('money', () => {
  it('always shows the currency, in whole dollars', () => {
    expect(money(12500)).toBe('$12,500')
    expect(money(0)).toBe('$0')
    expect(money(12_500_000)).toBe('$12,500,000')
    expect(money(999)).toBe('$999')
  })
})

describe('axisMoney', () => {
  it('shortens to k and M', () => {
    expect(axisMoney(40_000)).toBe('$40k')
    expect(axisMoney(1_200_000)).toBe('$1.2M')
    expect(axisMoney(2_500)).toBe('$2.5k')
    expect(axisMoney(0)).toBe('$0')
    expect(axisMoney(500)).toBe('$500')
    expect(axisMoney(1_000_000)).toBe('$1M')
  })
})

describe('percent', () => {
  it('rounds a share to a whole percent', () => {
    expect(percent(0.4123)).toBe('41%')
    expect(percent(0)).toBe('0%')
    expect(percent(1)).toBe('100%')
  })
})

describe('dates', () => {
  it('reads Mar 12, 2026', () => {
    expect(date('2026-03-12')).toBe('Mar 12, 2026')
  })

  it('shows a plain date on its own day, not the day before', () => {
    expect(new Date().getTimezoneOffset()).toBeGreaterThan(0) // the US time zone is on
    expect(date('2026-10-31')).toBe('Oct 31, 2026')
    expect(shortDate('2026-10-31')).toBe('Oct 31')
  })

  it('shows a UTC time in local time, on the right day near midnight', () => {
    // 06:30 UTC on Oct 31 is 11:30 PM on Oct 30 in Los Angeles.
    expect(dateTime('2026-10-31T06:30:00Z')).toBe('Oct 30, 2026, 11:30 PM')
    expect(time('2026-12-16T18:05:00Z')).toBe('10:05 AM')
  })
})

describe('relativeTime', () => {
  const now = new Date('2026-12-16T20:00:00Z') // 12:00 PM in Los Angeles

  it('says how long ago', () => {
    expect(relativeTime('2026-12-16T19:59:40Z', now)).toBe('Just now')
    expect(relativeTime('2026-12-16T19:55:00Z', now)).toBe('5 minutes ago')
    expect(relativeTime('2026-12-16T17:00:00Z', now)).toBe('3 hours ago')
    expect(relativeTime('2026-12-15T20:00:00Z', now)).toBe('Yesterday')
    expect(relativeTime('2026-12-13T20:00:00Z', now)).toBe('3 days ago')
    expect(relativeTime('2026-10-01T20:00:00Z', now)).toBe('Oct 1, 2026')
  })

  it('counts days by the local calendar', () => {
    // 07:30 UTC on Dec 16 is 11:30 PM on Dec 15 in Los Angeles: yesterday, though 12 hours ago.
    expect(relativeTime('2026-12-16T07:30:00Z', now)).toBe('Yesterday')
  })

  it('names the day for recent activity', () => {
    expect(dayAndTime('2026-12-16T18:20:00Z', now)).toBe('Today, 10:20 AM')
    expect(dayAndTime('2026-12-16T00:40:00Z', now)).toBe('Yesterday, 4:40 PM')
    expect(dayAndTime('2026-12-12T18:00:00Z', now)).toBe('Dec 12, 10:00 AM')
  })
})
