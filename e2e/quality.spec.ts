// R10.2, R10.4, R10.5, D4.1: no console errors anywhere, the dashboard on one screen, no
// sideways scrolling, long names and big values, every control reachable by keyboard with a
// visible focus ring, no motion when reduced motion is on, and saving while "offline".

import type { Page } from '@playwright/test'
import { API_URL, expect, test } from './fixtures'
import { apiGet, dragCard } from './helpers'

type Deal = { id: number; name: string; stage: string }

async function recordPaths(page: Page): Promise<string[]> {
  const [org] = await apiGet<{ id: number }[]>(page, '/organizations')
  const [contact] = await apiGet<{ id: number }[]>(page, '/contacts')
  const [deal] = await apiGet<{ id: number }[]>(page, '/deals')
  return [`/organizations/${org.id}`, `/contacts/${contact.id}`, `/deals/${deal.id}`]
}

const SECTIONS = ['/', '/organizations', '/contacts', '/deals', '/pipeline']

async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Loading...')).toHaveCount(0)
}

test('every route and main action logs no console errors', async ({ page }) => {
  // The fixture fails the test on any console error; this visits everything and opens every form.
  for (const path of [...SECTIONS, ...(await recordPaths(page))]) {
    await page.goto(path)
    await settle(page)
  }
  for (const [path, button] of [
    ['/organizations', 'Add organization'],
    ['/contacts', 'Add contact'],
    ['/deals', 'Add deal'],
    ['/pipeline', 'Add deal'],
  ]) {
    await page.goto(path)
    await page.getByRole('button', { name: button }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  }
})

async function scrollsSideways(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')!
    return document.documentElement.scrollWidth > window.innerWidth || main.scrollWidth > main.clientWidth
  })
}

test('the dashboard fits 1440 by 900 and 1280 by 720 with no page scroll', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Sales funnel' })).toBeVisible()
    const scrolls = await page.evaluate(() => {
      const main = document.querySelector('main')!
      return document.documentElement.scrollHeight > window.innerHeight || main.scrollHeight > main.clientHeight || main.scrollWidth > main.clientWidth
    })
    expect(scrolls, `the dashboard scrolls at ${width} by ${height}`).toBe(false)
  }
})

test('no screen scrolls sideways at 1280 or 1024 pixels wide (the board only inside itself)', async ({ page }) => {
  const paths = [...SECTIONS, ...(await recordPaths(page))]
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    for (const path of paths) {
      await page.goto(path)
      await settle(page)
      expect(await scrollsSideways(page), `${path} scrolls sideways at ${width}px`).toBe(false)
    }
  }
})

test("a very long organization name and a $12,500,000 deal don't break the dashboard, a table or a card", async ({ page }) => {
  const longName = 'The Exceptionally Long Named International Holding Company of Greater Northern Industries and Partners Limited'
  const org = await (await page.request.post(`${API_URL}/api/organizations`, { data: { name: longName } })).json()
  const deal = await (
    await page.request.post(`${API_URL}/api/deals`, { data: { name: `Enterprise rollout for ${longName}`, organization_id: org.id, stage: 'negotiation', value: 12_500_000, close_date: '2027-03-31' } })
  ).json()

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Open pipeline' })).toContainText('$13,339,500')
  const overflowing = await page.evaluate(() => [...document.querySelectorAll('main section')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.getAttribute('aria-label')))
  expect(overflowing).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false)

  for (const path of ['/organizations', '/deals']) {
    await page.goto(`${path}?q=Exceptionally`)
    await expect(page.getByRole('row').filter({ hasText: 'Exceptionally' }).first()).toBeVisible()
    expect(await scrollsSideways(page), `${path} scrolls sideways`).toBe(false)
  }
  await expect(page.getByRole('row').filter({ hasText: 'Exceptionally' })).toContainText('$12,500,000')

  await page.goto('/pipeline')
  const card = page.locator(`[data-deal-id="${deal.id}"]`)
  await card.scrollIntoViewIfNeeded()
  await expect(card).toContainText('$12,500,000')
  // Text that doesn't fit is cut off inside the card, with the full text on hover.
  const fits = await card.evaluate((node) => [node, ...node.querySelectorAll('*')].every((el) => el.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1))
  expect(fits).toBe(true)
  await expect(card.getByTitle(`Enterprise rollout for ${longName}`)).toBeAttached()

  await page.goto(`/organizations/${org.id}`)
  expect(await scrollsSideways(page)).toBe(false)
})

/**
 * Tabs through the page and checks every visible control was reached, each showing a focus
 * ring. Controls are buttons, links, fields, checkboxes and the board's cards.
 */
async function tabReachesEverything(page: Page) {
  const total = await page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([type=hidden]), select, textarea, [tabindex="0"]')].filter(
      (el) =>
        el.getClientRects().length > 0 &&
        !el.closest('[aria-hidden="true"]') &&
        getComputedStyle(el).visibility !== 'hidden' &&
        // A radio group is one stop for Tab, on its chosen option; the arrows move within it.
        !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked),
    )
    controls.forEach((el, i) => (el.dataset.control = String(i)))
    return controls.length
  })
  expect(total).toBeGreaterThan(5)
  const reached = new Set<string>()
  const withoutRing: string[] = []
  await page.locator('body').focus()
  for (let press = 0; press < total + 40 && reached.size < total; press++) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      // The ring is on the control, or on the box it sits in, as with the top bar's search.
      const hasRing = (node: HTMLElement | null) => {
        if (!node) return false
        const style = getComputedStyle(node)
        return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1) || style.boxShadow !== 'none'
      }
      const ring = hasRing(el) || hasRing(el.parentElement)
      return { id: el.dataset.control ?? null, ring, what: `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30)}` }
    })
    if (!focused?.id) continue
    reached.add(focused.id)
    if (!focused.ring) withoutRing.push(focused.what)
  }
  const missed = await page.evaluate(
    (seen) => [...document.querySelectorAll<HTMLElement>('[data-control]')].filter((el) => !seen.includes(el.dataset.control!)).map((el) => `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30)}`),
    [...reached],
  )
  expect(missed, 'controls Tab never reached').toEqual([])
  expect(withoutRing, 'controls with no visible focus ring').toEqual([])
}

test('Tab reaches every control on the dashboard, a table, a record page and the board, each with a focus ring', async ({ page }) => {
  const [, , dealPage] = await recordPaths(page)
  for (const path of ['/', '/organizations', dealPage, '/pipeline']) {
    await page.goto(path)
    await settle(page)
    await page.waitForTimeout(300)
    await test.step(path, () => tabReachesEverything(page))
  }
})

test('with reduced motion on, nothing animates after a dialog and a drag', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/deals')
  await page.getByRole('button', { name: 'Add deal' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  await page.keyboard.press('Escape')

  await page.goto('/pipeline')
  const deal = (await apiGet<{ columns: { deals: Deal[] }[] }>(page, '/pipeline')).columns[0].deals[0]
  const card = page.locator(`[data-deal-id="${deal.id}"]`)
  const target = page.getByRole('region', { name: 'Proposal column' }).locator('[data-deal-id]').first()
  const a = (await card.boundingBox())!
  const b = (await target.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  for (let step = 1; step <= 12; step++) await page.mouse.move(a.x + a.width / 2 + ((b.x - a.x) * step) / 12, a.y + a.height / 2 + ((b.y - a.y) * step) / 12)
  // Mid-drag, with the slot open: still nothing animating.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  await page.mouse.up()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
})

test.describe('after the page is told it is offline', () => {
  test.beforeEach(async ({ page }) => {
    // The browser reports being offline, but the backend is on this computer (plan risk 5).
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true })
      window.addEventListener('load', () => window.dispatchEvent(new Event('offline')))
    })
  })

  test('a drag still saves', async ({ page }) => {
    const deal = (await apiGet<{ columns: { deals: Deal[] }[] }>(page, '/pipeline')).columns[0].deals[0]
    await page.goto('/pipeline')
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    await dragCard(page, page.locator(`[data-deal-id="${deal.id}"]`), page.getByRole('region', { name: 'Proposal column' }).locator('[data-deal-id]').first())
    await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('proposal')
  })

  test('a follow-up tick still saves', async ({ page }) => {
    await page.goto('/')
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    const item = page.getByRole('list', { name: 'Follow-ups due' }).getByRole('listitem').first()
    await item.getByRole('checkbox').click()
    await expect(page.getByText('Marked done')).toBeVisible()
  })
})
