import { describe, expect, it } from 'vitest'
import { labelOnFill, moneyLabelColor } from './revenueLabels'

// SVG y grows downward: a label below the fill's top has a larger y.
const FILL_TOP = 200

describe('a money label on the revenue chart', () => {
  it('is on the fill when its middle is below the fill top, and takes Midnight', () => {
    expect(labelOnFill(320, FILL_TOP)).toBe(true)
    expect(moneyLabelColor(320, FILL_TOP)).toBe('var(--color-midnight)')
  })

  it('is on the panel when its middle is above the fill top, and takes ink', () => {
    expect(labelOnFill(80, FILL_TOP)).toBe(false)
    expect(moneyLabelColor(80, FILL_TOP)).toBe('var(--color-ink)')
  })

  it('decides right at the edge by its middle', () => {
    expect(labelOnFill(FILL_TOP + 0.5, FILL_TOP)).toBe(true)
    expect(labelOnFill(FILL_TOP, FILL_TOP)).toBe(false)
    expect(labelOnFill(FILL_TOP - 0.5, FILL_TOP)).toBe(false)
  })

  it('goes by its middle when it lies across the edge', () => {
    // A 16px label from y 195 to 211: its middle, 203, is on the fill.
    expect(labelOnFill(203, FILL_TOP)).toBe(true)
    // From 189 to 205: its middle, 197, is above it.
    expect(labelOnFill(197, FILL_TOP)).toBe(false)
  })
})
