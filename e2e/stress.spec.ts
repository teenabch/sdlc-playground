// R10.1 at the stress sizes: 1,000 contacts, 500 deals and 5,000 activities. Runs last, in its
// own project. Each check takes the median of five readings, so one slow moment on the
// computer doesn't fail the run.

import type { Page } from '@playwright/test'
import { API_URL, expect, test } from './fixtures'

test.use({ resetTo: 'stress' })

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/** Drags a card across the board, recording every browser task over 50ms while it moves. */
async function longestTaskDuringDrag(page: Page, from: string, to: string, steps = 30): Promise<number> {
  await page.evaluate(() => {
    const w = window as unknown as { longTasks: number[]; observer?: PerformanceObserver }
    w.observer?.disconnect()
    w.longTasks = []
    w.observer = new PerformanceObserver((list) => w.longTasks.push(...list.getEntries().map((e) => e.duration)))
    w.observer.observe({ type: 'longtask' })
  })
  const source = page.getByRole('region', { name: `${from} column` }).locator('[data-deal-id]').nth(1)
  const target = page.getByRole('region', { name: `${to} column` }).locator('[data-deal-id]').nth(2)
  const a = (await source.boundingBox())!
  const b = (await target.boundingBox())!
  const [x0, y0, x1, y1] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2]
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  for (let step = 1; step <= steps; step++) await page.mouse.move(x0 + ((x1 - x0) * step) / steps, y0 + ((y1 - y0) * step) / steps)
  // Wandering up and down the target column moves the slot through its cards.
  for (let step = 1; step <= 10; step++) await page.mouse.move(x1, y1 + (step % 2 ? 160 : -60))
  // Let any task started by the last move finish and be recorded before reading.
  await page.waitForTimeout(150)
  const longest = await page.evaluate(() => Math.max(0, ...(window as unknown as { longTasks: number[] }).longTasks))
  await page.keyboard.press('Escape')
  await page.mouse.up()
  return longest
}

test('dragging a card across the 500-deal board, into a long Won column too, has no task over 100ms', async ({ page }) => {
  await page.goto('/pipeline')
  await expect(page.getByRole('region', { name: 'Won column' }).locator('[data-deal-id]').nth(20)).toBeAttached()
  await page.waitForTimeout(500)

  for (const [from, to] of [
    ['New', 'Negotiation'],
    ['Proposal', 'Won'],
  ]) {
    const readings: number[] = []
    for (let run = 0; run < 5; run++) readings.push(await longestTaskDuringDrag(page, from, to))
    console.log(`Longest task while dragging from ${from} to ${to}, five drags: ${readings.map(Math.round).join(', ')} ms`)
    expect(median(readings), `longest task while dragging from ${from} to ${to}, in ms: ${readings.map(Math.round).join(', ')}`).toBeLessThan(100)
  }
})

test('GET /api/dashboard replies in under 300ms', async ({ request }) => {
  const readings: number[] = []
  for (let run = 0; run < 5; run++) {
    const started = performance.now()
    const reply = await request.get(`${API_URL}/api/dashboard?range=12m`)
    readings.push(performance.now() - started)
    expect(reply.ok()).toBe(true)
  }
  console.log(`GET /api/dashboard, five readings: ${readings.map(Math.round).join(', ')} ms`)
  expect(median(readings), `GET /api/dashboard, in ms: ${readings.map(Math.round).join(', ')}`).toBeLessThan(300)
})

test('each table shows within a second of being opened', async ({ page }) => {
  for (const section of ['Organizations', 'Contacts', 'Deals']) {
    const readings: number[] = []
    for (let run = 0; run < 5; run++) {
      // A fresh load each time, so the table's rows aren't already in the browser.
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard')
      const started = performance.now()
      await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: section }).click()
      await expect(page.locator('tbody tr').first()).toBeVisible()
      readings.push(performance.now() - started)
    }
    console.log(`Opening ${section}, five readings: ${readings.map(Math.round).join(', ')} ms`)
    expect(median(readings), `opening ${section}, in ms: ${readings.map(Math.round).join(', ')}`).toBeLessThan(1000)
  }
})

test('a search keystroke updates the rows within 100ms', async ({ page }) => {
  for (const section of ['contacts', 'deals']) {
    await page.goto(`/${section}`)
    const box = page.getByRole('searchbox', { name: `Search ${section}` })
    const readings: number[] = []
    for (const letter of ['q', 'z', 'x', 'j', 'k']) {
      await box.fill('')
      await expect(page.locator('tbody tr')).toHaveCount(25)
      // Measured in the page: from the keydown to the first frame after the table changes.
      await page.evaluate(() => {
        const w = window as unknown as { keystroke: Promise<number> }
        const table = document.querySelector('main')!
        w.keystroke = new Promise((resolve) => {
          document.addEventListener(
            'keydown',
            (event) => {
              const pressed = event.timeStamp
              const observer = new MutationObserver(() => {
                observer.disconnect()
                requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - pressed)))
              })
              observer.observe(table, { childList: true, subtree: true, characterData: true })
            },
            { capture: true, once: true },
          )
        })
      })
      await box.press(letter)
      readings.push(await page.evaluate(() => (window as unknown as { keystroke: Promise<number> }).keystroke))
      await expect(box).toHaveValue(letter)
    }
    console.log(`A search keystroke on ${section}, five readings: ${readings.map(Math.round).join(', ')} ms`)
    expect(median(readings), `a search keystroke on ${section}, in ms: ${readings.map(Math.round).join(', ')}`).toBeLessThan(100)
  }
})
