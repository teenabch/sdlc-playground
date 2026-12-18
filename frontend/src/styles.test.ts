// The color tokens (spec D2.2, R13.1, R13.5): light values are the ones in the spec, the
// dark block only sets tokens that exist, small text meets 4.5:1 in both modes, and no
// file but styles.css names a color.

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = import.meta.dirname
const css = readFileSync(path.join(SRC, 'styles.css'), 'utf8')
const spec = readFileSync(path.join(SRC, '..', '..', 'docs', 'spec.md'), 'utf8')

type Tokens = Record<string, string>

/** The `--color-*` declarations in a block of CSS, by name without the prefix. */
function declarations(block: string): Tokens {
  const tokens: Tokens = {}
  for (const [, name, value] of block.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)) tokens[name] = value.trim()
  return tokens
}

/** The text between a selector's braces, matching nested braces. */
function blockAfter(selector: string): string {
  const start = css.indexOf(selector)
  if (start === -1) return ''
  const open = css.indexOf('{', start)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i)
  }
  throw new Error(`${selector} is not closed`)
}

const light = declarations(blockAfter('@theme'))
const darkBlock = blockAfter("[data-theme='dark']")
const dark: Tokens = { ...light, ...declarations(darkBlock) }

/** D2.2's table: each token's light and dark hex values, where the spec gives one. */
type SpecRow = { token: string; light?: string; dark?: string }

function specTable(): SpecRow[] {
  const section = spec.slice(spec.indexOf('### D2.2'), spec.indexOf('### D2.3'))
  const rows: SpecRow[] = []
  for (const line of section.split('\n').filter((l) => l.startsWith('| `--'))) {
    const [names, lightCell, darkCell] = line.split('|').slice(1, 4)
    const tokens = [...names.matchAll(/`--([a-z-]+)`/g)].map((m) => m[1])
    const hexes = (cell: string) => [...cell.matchAll(/`(#[0-9A-Fa-f]{6})`/g)].map((m) => m[1].toLowerCase())
    const [l, d] = [hexes(lightCell), hexes(darkCell)]
    tokens.forEach((token, i) =>
      rows.push({
        token,
        light: l.length === tokens.length ? l[i] : undefined,
        dark: d.length === tokens.length ? d[i] : undefined,
      }),
    )
  }
  return rows
}

/** A six-digit hex color, or a short one such as #fff, as 0 to 255 channels. */
function rgb(hex: string): [number, number, number] {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number]
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two tokens' colors. */
function contrast(tokens: Tokens, a: string, b: string): number {
  const [la, lb] = [luminance(tokens[a]), luminance(tokens[b])].sort((x, y) => y - x)
  return (la + 0.05) / (lb + 0.05)
}

// Small text and what it sits on (D2.2): at least 4.5:1 in both modes.
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'panel'],
  ['ink', 'bg'],
  ['ink-muted', 'panel'],
  ['ink-muted', 'bg'],
  ['ink', 'late-tint'],
  ['ink-on-dark', 'midnight'],
  ['primary-text', 'panel'],
  ['secondary-text', 'panel'],
  ['tertiary-text', 'panel'],
  ['info-text', 'panel'],
  ['alert-text', 'panel'],
  ['secondary-text', 'qualified-chip-bg'],
  ['primary-text', 'customer-chip-bg'],
  ['white', 'info-chip'],
  ['white', 'alert-chip'],
  ['midnight', 'primary'],
  ['midnight', 'secondary'],
  ['midnight', 'tertiary'],
  ['midnight', 'neutral'],
  ['negotiation-text', 'negotiation'],
  ['selected-text', 'selected-bg'],
  ['toast-text', 'toast-bg'],
]
// Light mode had these below the rule before dark mode (3.83:1 and 4.00:1), and light mode
// mustn't change (R13.1), so they're checked in dark mode only and left to the owner
// (docs/STATUS.md).
const DARK_ONLY_TEXT_PAIRS: [string, string][] = [
  ['info-text', 'lead-chip-bg'],
  ['alert-text', 'late-tint'],
]
// Focus rings and checkbox edges: at least 3:1. Light checkbox edges are 2.18:1, as above.
const EDGE_PAIRS: [string, string][] = [
  ['info', 'panel'],
  ['info', 'bg'],
]
const DARK_ONLY_EDGE_PAIRS: [string, string][] = [['tick-edge', 'panel']]

describe('the color tokens', () => {
  it('give every token the light value in D2.2', () => {
    const rows = specTable().filter((r) => r.light)
    expect(rows.length).toBeGreaterThan(25)
    for (const { token, light: value } of rows) expect(light[token], `--${token}`).toBe(value)
  })

  it('give every token the dark value in D2.2', () => {
    const rows = specTable().filter((r) => r.dark)
    expect(rows.length).toBeGreaterThan(25)
    for (const { token, dark: value } of rows) expect(dark[token], `--${token}`).toBe(value)
  })

  it('set in the dark block only variables that @theme defines', () => {
    const names = (block: string) => [...block.matchAll(/(--[a-z-]+):/g)].map((m) => m[1])
    const defined = new Set(names(blockAfter('@theme')))
    const set = names(darkBlock)
    expect(set.length).toBeGreaterThan(25)
    expect(set.filter((name) => !defined.has(name))).toEqual([])
  })

  it('turn the browser controls dark with the mode', () => {
    expect(darkBlock).toMatch(/color-scheme:\s*dark;/)
  })

  for (const [mode, tokens] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it(`keep small text at 4.5:1 and edges at 3:1 in ${mode} mode`, () => {
      for (const [text, behind] of mode === 'dark' ? [...TEXT_PAIRS, ...DARK_ONLY_TEXT_PAIRS] : TEXT_PAIRS)
        expect(contrast(tokens, text, behind), `${text} on ${behind}`).toBeGreaterThanOrEqual(4.5)
      for (const [edge, behind] of mode === 'dark' ? [...EDGE_PAIRS, ...DARK_ONLY_EDGE_PAIRS] : EDGE_PAIRS)
        expect(contrast(tokens, edge, behind), `${edge} on ${behind}`).toBeGreaterThanOrEqual(3)
    })
  }
})

describe('colors in one place', () => {
  it('names no color outside styles.css', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
      (f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'styles.css',
    )
    expect(files.length).toBeGreaterThan(20)
    const offenders = files.filter((f) =>
      /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(readFileSync(path.join(SRC, f), 'utf8')),
    )
    expect(offenders).toEqual([])
  })
})
