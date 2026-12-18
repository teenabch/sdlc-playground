// R13: dark mode. Light by default, the toggle in the sidebar on every screen, remembered
// after a reload with no flash of light, untouched by a reset, keeping what's on screen, by
// keyboard, and followed by dialogs, pickers, search, messages, native controls, the board
// and the charts. Ends with a contrast sweep of the HTML text in both modes (R13.5).

import type { Locator, Page } from '@playwright/test'
import { expect, resetData, test } from './fixtures'
import { apiGet, pick } from './helpers'

const LIGHT = { bg: 'rgb(240, 244, 245)', panel: 'rgb(255, 255, 255)', ink: 'rgb(7, 59, 76)' }
const DARK = { bg: 'rgb(4, 35, 46)', panel: 'rgb(0, 0, 0)', ink: 'rgb(205, 216, 219)' }

const toggle = (page: Page) => page.getByRole('complementary').getByRole('button', { name: 'Dark mode' })
const html = (page: Page) => page.locator('html')
const panel = (page: Page) => page.locator('main .bg-panel').first()

async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Loading...')).toHaveCount(0)
}

/** The page, a panel and the ink are all in the mode's colors, and the toggle says so. */
async function expectMode(page: Page, mode: 'light' | 'dark') {
  const colors = mode === 'dark' ? DARK : LIGHT
  if (mode === 'dark') await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  else await expect(html(page)).not.toHaveAttribute('data-theme')
  await expect(page.locator('body')).toHaveCSS('background-color', colors.bg)
  await expect(page.locator('body')).toHaveCSS('color', colors.ink)
  await expect(panel(page)).toHaveCSS('background-color', colors.panel)
  await expect(toggle(page)).toHaveAttribute('aria-pressed', String(mode === 'dark'))
}

async function turnDark(page: Page) {
  await toggle(page).click()
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
}

test('1. light by default, and the toggle switches both ways', async ({ page }) => {
  await page.goto('/')
  await settle(page)
  await expectMode(page, 'light')
  await toggle(page).click()
  await expectMode(page, 'dark')
  await toggle(page).click()
  await expectMode(page, 'light')
})

test('2. remembered after a reload and on a new page, both ways', async ({ page, context }) => {
  await page.goto('/organizations')
  await settle(page)
  await turnDark(page)
  await page.reload()
  await settle(page)
  await expectMode(page, 'dark')

  const second = await context.newPage()
  await second.goto('/deals')
  await settle(second)
  await expectMode(second, 'dark')
  await second.close()

  await toggle(page).click()
  await page.reload()
  await settle(page)
  await expectMode(page, 'light')
})

/**
 * The color Chrome painted at a point, read from a screenshot inside the page. The screenshot
 * comes straight from Chrome, because Playwright's waits for the page, which is held.
 */
async function paintedAt(page: Page, x: number, y: number): Promise<number[]> {
  const cdp = await page.context().newCDPSession(page)
  const { data: png } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  await cdp.detach()
  return page.evaluate(
    async ({ png, x, y }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return [...context.getImageData(x, y, 1, 1).data.slice(0, 3)]
    },
    { png, x, y },
  )
}

test('3. no flash of light: dark is on before the app starts', async ({ page }) => {
  await page.goto('/')
  await settle(page)
  await turnDark(page)

  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/src/main.tsx', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'commit' })
  await page.waitForFunction(() => document.readyState !== 'loading')
  // The app hasn't started: no styles and no sidebar yet.
  await expect(page.locator('aside')).toHaveCount(0)
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  expect(await html(page).evaluate((el) => getComputedStyle(el).colorScheme)).toBe('dark')
  const [r, g, b] = await paintedAt(page, 720, 450)
  expect(Math.max(r, g, b), `painted rgb(${r}, ${g}, ${b})`).toBeLessThan(60)

  release()
  await settle(page)
  await expectMode(page, 'dark')
})

test('4. a reset of the data leaves the mode alone', async ({ page, request }) => {
  await page.goto('/')
  await settle(page)
  await turnDark(page)
  await resetData(request, 'sample')
  await page.reload()
  await settle(page)
  await expectMode(page, 'dark')
})

async function recordPaths(page: Page): Promise<string[]> {
  const [org] = await apiGet<{ id: number }[]>(page, '/organizations')
  const [contact] = await apiGet<{ id: number }[]>(page, '/contacts')
  const [deal] = await apiGet<{ id: number }[]>(page, '/deals')
  return [`/organizations/${org.id}`, `/contacts/${contact.id}`, `/deals/${deal.id}`]
}

/** The toggle shows on this screen and switches the mode there, both ways. */
async function toggleWorksHere(page: Page) {
  await expect(toggle(page)).toBeVisible()
  await toggle(page).click()
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  await toggle(page).click()
  await expect(html(page)).not.toHaveAttribute('data-theme')
}

test('5. the toggle is on every screen', async ({ page, expectConsoleError }) => {
  expectConsoleError(/Failed to load resource: the server responded with a status of (404|502)/)
  for (const path of ['/', '/organizations', '/contacts', '/deals', '/pipeline', ...(await recordPaths(page))]) {
    await page.goto(path)
    await settle(page)
    await test.step(path, () => toggleWorksHere(page))
  }
  await page.goto('/deals/999999')
  await expect(page.getByText('This deal no longer exists.')).toBeVisible()
  await test.step('a missing record', () => toggleWorksHere(page))
  await page.goto('/nowhere')
  await expect(page.getByText('This page no longer exists')).toBeVisible()
  await test.step('an unknown address', () => toggleWorksHere(page))

  await page.route('**/api/**', (route) => route.fulfill({ status: 502, headers: { 'X-Accountable-Unreachable': '1' }, body: '' }))
  await page.goto('/organizations')
  await expect(page.getByRole('alert').filter({ hasText: "Can't reach Accountable." })).toBeVisible()
  await test.step('with the connection-lost banner', () => toggleWorksHere(page))
})

test('6. switching keeps the address, the rows, the scroll and the range, with no reload', async ({ page }) => {
  await page.goto('/deals')
  await settle(page)
  await page.getByRole('searchbox', { name: 'Search deals' }).fill('a')
  await page.getByRole('button', { name: 'Value' }).click()
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page).toHaveURL(/page=2/)
  const main = page.locator('main')
  await main.evaluate((el) => el.scrollTo(0, 200))
  const before = {
    url: page.url(),
    rows: await page.locator('tbody tr').allInnerTexts(),
    scroll: await main.evaluate((el) => el.scrollTop),
  }
  expect(before.scroll).toBeGreaterThan(0)
  await page.evaluate(() => ((window as unknown as { marker: string }).marker = 'still here'))

  await toggle(page).click()
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  expect(page.url()).toBe(before.url)
  expect(await page.locator('tbody tr').allInnerTexts()).toEqual(before.rows)
  expect(await main.evaluate((el) => el.scrollTop)).toBe(before.scroll)
  expect(await page.evaluate(() => (window as unknown as { marker?: string }).marker)).toBe('still here')

  await page.goto('/')
  await settle(page)
  const range = page.getByRole('group', { name: 'Range' })
  await range.getByRole('button', { name: '6 months' }).click()
  await expect(range.getByRole('button', { name: '6 months' })).toHaveAttribute('aria-pressed', 'true')
  await toggle(page).click()
  await expect(html(page)).not.toHaveAttribute('data-theme')
  await expect(range.getByRole('button', { name: '6 months' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: /Revenue won, last 6 months/ })).toBeVisible()
})

/** The toggle's focus ring: a solid outline at least 1px wide. */
async function hasFocusRing(locator: Locator): Promise<boolean> {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el)
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1
  })
}

test('7. Tab reaches the toggle after the five sections, with a focus ring, and Enter and Space switch it', async ({ page }) => {
  await page.goto('/')
  await settle(page)
  await page.locator('body').focus()
  const reached: string[] = []
  for (let press = 0; press < 10; press++) {
    await page.keyboard.press('Tab')
    const name = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
    reached.push(name)
    if (name === 'Dark mode') break
  }
  expect(reached).toEqual(['Dashboard', 'Organizations', 'Contacts', 'Deals', 'Pipeline', 'Dark mode'])
  await expect(toggle(page)).toBeFocused()
  expect(await hasFocusRing(toggle(page))).toBe(true)

  await page.keyboard.press('Enter')
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  expect(await hasFocusRing(toggle(page))).toBe(true)
  await page.keyboard.press('Space')
  await expect(html(page)).not.toHaveAttribute('data-theme')
  await page.keyboard.press('Space')
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
})

/** Adds a deal through the Add deal dialog, which shows the "Deal saved." message. */
async function addDeal(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add deal' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add deal' })
  await dialog.getByLabel(/^Name/).fill(name)
  await pick(page, 'Organization', 'Tidewater Hotels')
  await dialog.getByLabel(/^Value/).fill('18000')
  await dialog.getByLabel(/close date/i).fill('2027-03-15')
  await dialog.getByRole('button', { name: 'Save deal' }).click()
  await expect(dialog).toBeHidden()
}

/** Every "Deal saved." message on screen is in these colors. */
async function expectToasts(page: Page, background: string, color: string) {
  const toasts = page.locator('[data-sonner-toast]').filter({ hasText: 'Deal saved.' })
  await expect(toasts.first()).toBeVisible()
  for (const toast of await toasts.all()) {
    await expect(toast).toHaveCSS('background-color', background)
    await expect(toast).toHaveCSS('color', color)
  }
}

test('8. dialogs, pickers, search, messages and native controls follow the mode', async ({ page }) => {
  await page.goto('/deals')
  await settle(page)
  await turnDark(page)

  await page.getByRole('button', { name: 'Add deal' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add deal' })
  await expect(dialog).toHaveCSS('background-color', DARK.panel)
  await expect(page.locator('[data-state="open"].fixed.inset-0')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.6)')
  for (const input of [dialog.getByLabel(/close date/i), dialog.getByLabel(/^Stage/)])
    expect(await input.evaluate((el) => getComputedStyle(el).colorScheme)).toBe('dark')
  await page.getByRole('combobox', { name: 'Organization' }).click()
  await expect(page.getByRole('option', { name: /^Tidewater Hotels/ })).toBeVisible()
  await expect(page.locator('[data-radix-popper-content-wrapper] > div').last()).toHaveCSS('background-color', DARK.panel)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await addDeal(page, 'Night shift rota')
  await expectToasts(page, DARK.ink, LIGHT.ink)

  await page.getByPlaceholder('Search organizations, contacts, deals').fill('nor')
  const results = page.getByRole('listbox', { name: 'Search results' })
  await expect(results.getByRole('option').first()).toBeVisible()
  await expect(page.locator('[data-radix-popper-content-wrapper] > div').last()).toHaveCSS('background-color', DARK.panel)
  await page.keyboard.press('Escape')

  await toggle(page).click()
  await addDeal(page, 'Day shift rota')
  await expectToasts(page, LIGHT.ink, 'rgb(255, 255, 255)')
})

type Board = { columns: { deals: { id: number; is_late: boolean }[] }[] }

test('9. the board and the charts take their dark colors, and go back', async ({ page }) => {
  const late = (await apiGet<Board>(page, '/pipeline')).columns.flatMap((c) => c.deals).find((d) => d.is_late)!
  const card = page.locator(`[data-deal-id="${late.id}"]`)
  const header = (stage: string) => page.getByRole('region', { name: `${stage} column` }).locator('> div').first()
  await page.goto('/pipeline')
  await expect(card).toBeVisible()
  await turnDark(page)
  await expect(header('Negotiation')).toHaveCSS('background-color', 'rgb(42, 118, 144)')
  await expect(header('Negotiation')).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(card).toHaveCSS('background-color', 'rgb(38, 11, 18)')
  await expect(card.getByText('Late', { exact: true })).toHaveCSS('background-color', 'rgb(210, 62, 98)')

  await toggle(page).click()
  const fills = await page.getByRole('region', { name: / column$/ }).evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n.firstElementChild!).backgroundColor))
  expect(fills).toEqual(['rgb(16, 127, 164)', 'rgb(255, 193, 69)', 'rgb(247, 140, 107)', 'rgb(7, 59, 76)', 'rgb(6, 214, 160)', 'rgb(205, 216, 219)'])
  await expect(card).toHaveCSS('background-color', 'rgb(253, 236, 241)')

  await page.goto('/')
  await settle(page)
  const grid = page.getByRole('region', { name: 'Deals won and lost' }).locator('.recharts-cartesian-grid-horizontal line').first()
  await expect(grid).toHaveCSS('stroke', 'rgb(227, 234, 236)')
  await turnDark(page)
  await expect(grid).toHaveCSS('stroke', 'rgba(205, 216, 219, 0.14)')
})

type LowContrast = { text: string; ratio: number; color: string; background: string }

/**
 * Every visible HTML text on the page that is below 4.5:1 against the first opaque
 * background up its ancestors. Disabled controls and SVG text are left out (plan risk 10).
 */
function lowContrastText(page: Page): Promise<LowContrast[]> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const paint = canvas.getContext('2d', { willReadFrequently: true })!
    // Any CSS color, oklab and color-mix included, as 0 to 255 channels and an alpha.
    const rgba = (color: string) => {
      paint.clearRect(0, 0, 1, 1)
      paint.fillStyle = color
      paint.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
      return { r, g, b, a: a / 255 }
    }
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const [lr, lg, lb] = [r, g, b].map((c) => {
        const s = c / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
    }
    const backgroundOf = (el: Element | null): string => {
      for (let node = el; node; node = node.parentElement) {
        const background = getComputedStyle(node).backgroundColor
        if (rgba(background).a === 1) return background
      }
      return getComputedStyle(document.body).backgroundColor
    }
    const found: LowContrast[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      const text = node.textContent?.trim()
      if (!el || !text || el.closest('svg, [aria-hidden="true"], .sr-only, :disabled, [aria-disabled="true"]')) continue
      const style = getComputedStyle(el)
      if (style.visibility !== 'visible' || el.getClientRects().length === 0) continue
      const background = backgroundOf(el)
      const behind = rgba(background)
      const fore = rgba(style.color)
      // Text with some transparency, blended over what it sits on.
      const blended = { r: fore.r * fore.a + behind.r * (1 - fore.a), g: fore.g * fore.a + behind.g * (1 - fore.a), b: fore.b * fore.a + behind.b * (1 - fore.a) }
      const [hi, lo] = [luminance(blended), luminance(behind)].sort((a, b) => b - a)
      const ratio = (hi + 0.05) / (lo + 0.05)
      if (ratio < 4.5) found.push({ text: text.slice(0, 40), ratio: Math.round(ratio * 100) / 100, color: style.color, background })
    }
    return found
  })
}

// Light mode had these below 4.5:1 before dark mode, and light mode mustn't change (R13.1):
// the Lead chip's label (3.83:1) and a late card's close date on its tint (4.00:1). They're
// left to the owner (docs/STATUS.md). Each is matched by its text as well as its colors, so a
// new text in the same colors still fails. Dark mode has no exceptions.
const LIGHT_BEFORE_DARK_MODE = [
  { text: /^Lead$/, color: 'rgb(16, 127, 164)', background: 'rgb(220, 238, 245)' },
  { text: /^[A-Z][a-z]{2} \d{1,2}$/, color: 'rgb(210, 62, 98)', background: 'rgb(253, 236, 241)' },
]
const knownInLight = (f: LowContrast) =>
  LIGHT_BEFORE_DARK_MODE.some((known) => known.text.test(f.text) && known.color === f.color && known.background === f.background)

for (const mode of ['light', 'dark'] as const) {
  test(`10. contrast sweep in ${mode} mode: every HTML text is at least 4.5:1`, async ({ page }) => {
    const late = (await apiGet<Board>(page, '/pipeline')).columns.flatMap((c) => c.deals).find((d) => d.is_late)!
    await page.goto('/')
    await settle(page)
    if (mode === 'dark') await turnDark(page)
    const sweep = async (where: string) => {
      const found = (await lowContrastText(page)).filter((f) => mode === 'dark' || !knownInLight(f))
      expect(found, where).toEqual([])
    }
    await sweep('dashboard')
    for (const path of ['/organizations', '/deals', `/deals/${late.id}`, '/pipeline']) {
      await page.goto(path)
      await settle(page)
      await sweep(path)
    }
    await page.goto('/contacts')
    await settle(page)
    await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: /^Lead/ }).click()
    await sweep('contacts, Lead filter')
    await page.goto('/deals')
    await settle(page)
    await page.getByRole('button', { name: 'Add deal' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Add deal' })).toBeVisible()
    await sweep('the Add deal dialog')
  })
}
