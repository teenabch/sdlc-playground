// Criterion 6, R6: the dashboard. Every figure is checked against totals this test works out
// itself from GET /api/deals, for each range. Also the "so far" marks and tooltips, the
// funnel, follow-ups with ticks and Undo, recent activity, the stage band's link, and the
// dashboard following a win on the board and a new follow-up.

import type { Page } from '@playwright/test'
import { API_URL, expect, test } from './fixtures'
import { apiGet, dragCard } from './helpers'

type Deal = { id: number; name: string; stage: string; value: number; probability: number; expected_revenue: number; close_date: string; main_contact_id: number | null }
type Dashboard = {
  today: string
  funnel: { stage: string; label: string; value: number }[]
  follow_ups: { overdue: { description: string }[]; today: { description: string }[]; upcoming: { description: string }[]; overdue_count: number; upcoming_count: number }
  recent: { description: string }[]
}

const money = (n: number) => `$${n.toLocaleString('en-US')}`
const RANGES = [
  { key: '3m', button: '3 months', label: 'last 3 months', before: 2 },
  { key: '6m', button: '6 months', label: 'last 6 months', before: 5 },
  { key: '12m', button: '12 months', label: 'last 12 months', before: 11 },
  { key: 'ytd', button: 'This year', label: 'this year', before: null },
] as const

/** The first day of the range: this month and the months before it, or January for this year. */
function rangeStart(today: string, before: number | null): string {
  const [year, month] = today.split('-').map(Number)
  const back = before ?? month - 1
  const index = year * 12 + (month - 1) - back
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`
}

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function openDashboard(page: Page, path = '/') {
  await page.goto(path)
  await expect(region(page, 'Sales funnel')).toBeVisible()
}

test('for each range, the label and every figure match the deals', async ({ page }) => {
  const deals = await apiGet<Deal[]>(page, '/deals')
  const { today } = await apiGet<Dashboard>(page, '/dashboard')
  const open = deals.filter((d) => !['won', 'lost'].includes(d.stage))
  const pipelineValue = open.reduce((s, d) => s + d.value, 0)
  const expected = open.reduce((s, d) => s + d.expected_revenue, 0)

  await openDashboard(page)
  for (const range of RANGES) {
    await page.getByRole('group', { name: 'Range' }).getByRole('button', { name: range.button }).click()
    const start = rangeStart(today, range.before)
    const inRange = (d: Deal) => d.close_date >= start && d.close_date <= today
    const won = deals.filter((d) => d.stage === 'won' && inRange(d))
    const lost = deals.filter((d) => d.stage === 'lost' && inRange(d))
    const revenue = region(page, 'Revenue won')
    await expect(revenue.getByRole('heading')).toHaveText(`Revenue won, ${range.label}`)
    await expect(revenue).toContainText(money(won.reduce((s, d) => s + d.value, 0)))
    await expect(revenue).toContainText(`${won.length} ${won.length === 1 ? 'deal' : 'deals'} won, ${lost.length} lost`)

    // Open pipeline and expected revenue are figures for now, whatever the range.
    const strip = region(page, 'Open pipeline')
    await expect(strip).toContainText(money(pipelineValue))
    await expect(strip).toContainText(`${open.length} open deals`)
    await expect(strip).toContainText(money(expected))
    await expect(strip).toContainText(`${Math.round((expected / pipelineValue) * 100)}% of the open pipeline`)
  }
})

test('the range is kept in the address, and after a reload', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('group', { name: 'Range' }).getByRole('button', { name: '6 months' }).click()
  await expect(page).toHaveURL(/\?range=6m$/)
  await page.reload()
  await expect(page.getByRole('button', { name: '6 months' })).toHaveAttribute('aria-pressed', 'true')
  await expect(region(page, 'Revenue won').getByRole('heading')).toHaveText('Revenue won, last 6 months')
})

test('both charts mark the current month "so far", and hovering shows a tooltip', async ({ page }) => {
  await openDashboard(page)
  const revenue = region(page, 'Revenue won')
  const bars = region(page, 'Deals won and lost')
  await expect(revenue.locator('svg text').filter({ hasText: /so far$/ })).toHaveCount(1)
  await expect(bars.locator('svg text').filter({ hasText: /^so far$/ })).toHaveCount(1)

  const box = (await revenue.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.75)
  await expect(page.locator('.recharts-tooltip-wrapper').first()).toContainText(/\w+ 20\d\d\s*\$[\d,]+\s*won/)

  // Under the current month's "so far" mark, in its column of the plot.
  const soFar = (await bars.locator('svg text').filter({ hasText: /^so far$/ }).boundingBox())!
  await page.mouse.move(soFar.x + soFar.width / 2, soFar.y + 60)
  await expect(bars.locator('.recharts-tooltip-wrapper')).toContainText(/so far/)
})

test('the funnel shows the value reaching each stage, from New down to Won', async ({ page }) => {
  const { funnel } = await apiGet<Dashboard>(page, '/dashboard')
  await openDashboard(page)
  const texts = await region(page, 'Sales funnel').locator('svg text').allTextContents()
  const joined = texts.join(' ')
  let at = -1
  for (const stage of funnel) {
    const found = joined.indexOf(stage.label, at + 1)
    expect(found, `${stage.label} after the stage above`).toBeGreaterThan(at)
    at = found
    expect(joined).toContain(money(stage.value))
  }
  expect(joined).not.toContain('Lost')
})

test('follow-ups list overdue first, with the Raspberry chip and the counts in the heading', async ({ page }) => {
  const { follow_ups } = await apiGet<Dashboard>(page, '/dashboard')
  expect(follow_ups.overdue.length).toBeGreaterThan(0)
  await openDashboard(page)
  const panel = region(page, 'Follow-ups')
  await expect(panel).toContainText(`${follow_ups.overdue_count} overdue, ${follow_ups.upcoming_count} upcoming`)
  const items = panel.getByRole('list', { name: 'Follow-ups due' }).getByRole('listitem')
  const shown = [...follow_ups.overdue, ...follow_ups.today, ...follow_ups.upcoming].map((f) => f.description)
  await expect(items).toHaveCount(shown.length)
  for (const [i, description] of shown.slice(0, 3).entries()) await expect(items.nth(i)).toContainText(description)
  const chip = items.first().getByText(/^\d+ days? late$/)
  await expect(chip).toBeVisible()
  await expect(chip).toHaveCSS('background-color', 'rgb(210, 62, 98)')
})

test('recent activity shows the 10 newest, each linked to its record', async ({ page }) => {
  const { recent } = await apiGet<Dashboard>(page, '/dashboard')
  await openDashboard(page)
  const items = region(page, 'Recent activity').getByRole('listitem')
  await expect(items).toHaveCount(10)
  for (const [i, entry] of recent.entries()) {
    await expect(items.nth(i)).toContainText(entry.description)
    await expect(items.nth(i).getByRole('link')).toHaveAttribute('href', /^\/(deals|contacts)\/\d+$/)
  }
  await items.first().getByRole('link').click()
  await expect(page).toHaveURL(/\/(deals|contacts)\/\d+$/)
})

test('the stage band links to the Pipeline', async ({ page }) => {
  await openDashboard(page)
  await region(page, 'Open pipeline').getByRole('link', { name: /^Proposal: / }).click()
  await expect(page).toHaveURL('/pipeline')
})

test("a deal won on the board adds its value to this month's revenue", async ({ page }) => {
  await openDashboard(page)
  const before = await region(page, 'Revenue won').locator('.text-hero').innerText()
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.stage === 'negotiation')!
  await page.goto('/pipeline')
  await dragCard(page, page.locator(`[data-deal-id="${deal.id}"]`), page.getByRole('region', { name: 'Won column' }).locator('[data-deal-id]').first())
  await expect(page.getByText(/^Marked as Won\./)).toBeVisible()
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('won')
  await openDashboard(page)
  await expect(region(page, 'Revenue won').locator('.text-hero')).toHaveText(money(Number(before.replace(/[$,]/g, '')) + deal.value))
})

test('a new follow-up appears, and a tick shows "Marked done", with Undo bringing it back', async ({ page }) => {
  const { today } = await apiGet<Dashboard>(page, '/dashboard')
  const deal = (await apiGet<Deal[]>(page, '/deals'))[0]
  const reply = await page.request.post(`${API_URL}/api/activities`, { data: { type: 'call', description: 'Call about the signed order', follow_up_date: today, deal_id: deal.id } })
  expect(reply.ok()).toBe(true)

  await openDashboard(page)
  const panel = region(page, 'Follow-ups')
  const item = panel.getByRole('listitem').filter({ hasText: 'Call about the signed order' })
  await expect(item).toContainText('Today')
  await expect(item.getByRole('link', { name: deal.name })).toBeVisible()

  await item.getByRole('checkbox').click()
  await expect(page.getByText('Marked done')).toBeVisible()
  await expect(item).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(item).toHaveCount(1)
  await expect(item.getByRole('checkbox')).not.toBeChecked()
})
