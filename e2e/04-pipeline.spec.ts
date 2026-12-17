// Criterion 4, R5: the pipeline board. Dragging between and within columns, the R5.2 rules,
// figures that change before the server replies, refused moves, "+", late cards, the Won and
// Lost columns, and moving cards with the keyboard.

import type { Page } from '@playwright/test'
import { API_URL, expect, test } from './fixtures'
import { apiGet, dragCard, dragCardOnto } from './helpers'

type StageKey = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost'
type Deal = {
  id: number
  name: string
  stage: StageKey
  value: number
  probability: number
  close_date: string
  is_late: boolean
  main_contact_id: number | null
  main_contact_name: string | null
}
type Column = { stage: StageKey; count: number; value: number; expected_revenue: number | null; deals: Deal[] }
type Board = { columns: Column[]; totals: { count: number; value: number; expected_revenue: number }; closed_since: string }

const LABEL: Record<StageKey, string> = { new: 'New', qualified: 'Qualified', proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won', lost: 'Lost' }
const ORDER = Object.keys(LABEL) as StageKey[]
const money = (n: number) => `$${n.toLocaleString('en-US')}`

const column = (page: Page, stage: StageKey) => page.getByRole('region', { name: `${LABEL[stage]} column` })
const card = (page: Page, id: number) => page.locator(`[data-deal-id="${id}"]`)
const idsIn = (page: Page, stage: StageKey) => column(page, stage).locator('[data-deal-id]').evaluateAll((nodes) => nodes.map((n) => Number((n as HTMLElement).dataset.dealId)))
const countOf = (page: Page, stage: StageKey) => column(page, stage).getByLabel(/^\d+ deals?$/)
const summary = (page: Page) => page.getByRole('region', { name: 'Pipeline summary' })

const board = (page: Page) => apiGet<Board>(page, '/pipeline')
const today = async (page: Page) => (await apiGet<{ today: string }>(page, '/dashboard')).today

async function openBoard(page: Page) {
  await page.goto('/pipeline')
  await expect(column(page, 'lost')).toBeVisible()
  await expect(column(page, 'new').locator('[data-deal-id]').first()).toBeVisible()
}

test('six columns in order, each headed by its stage color', async ({ page }) => {
  await openBoard(page)
  const headings = await page.getByRole('region', { name: / column$/ }).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))
  expect(headings).toEqual(ORDER.map((s) => `${LABEL[s]} column`))
  const fills = await page.getByRole('region', { name: / column$/ }).evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n.firstElementChild!).backgroundColor))
  expect(fills).toEqual(['rgb(16, 127, 164)', 'rgb(255, 193, 69)', 'rgb(247, 140, 107)', 'rgb(7, 59, 76)', 'rgb(6, 214, 160)', 'rgb(205, 216, 219)'])
})

test('the figures change the moment a card lands, before the reply, and the Deals table then shows Qualified at 20%', async ({ page }) => {
  const before = await board(page)
  const moved = before.columns[0].deals[0]
  const qualified = before.columns[1]
  await openBoard(page)
  await expect(countOf(page, 'qualified')).toHaveText(String(qualified.count))

  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**/api/deals/${moved.id}/move`, async (route) => {
    await held
    await route.continue()
  })
  await dragCard(page, card(page, moved.id), column(page, 'qualified').locator('[data-deal-id]').first())

  // The reply is still held back, and the figures have already changed.
  await expect(countOf(page, 'qualified')).toHaveText(String(qualified.count + 1))
  await expect(countOf(page, 'new')).toHaveText(String(before.columns[0].count - 1))
  const newExpected = before.totals.expected_revenue - Math.floor((moved.value * moved.probability + 50) / 100) + Math.floor((moved.value * 20 + 50) / 100)
  await expect(summary(page)).toContainText(money(newExpected))
  await expect(card(page, moved.id)).toContainText('20%')
  release()

  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${moved.id}`)).stage).toBe('qualified')
  await page.goto(`/deals?q=${encodeURIComponent(moved.name)}`)
  const row = page.getByRole('row').filter({ hasText: moved.name })
  await expect(row).toContainText('Qualified')
  await expect(row).toContainText('20%')
})

test('a drop at the top, middle or bottom of a column, or higher or lower in its own, stays after a reload', async ({ page }) => {
  await openBoard(page)
  const proposal = await idsIn(page, 'proposal')
  const fromNew = await idsIn(page, 'new')

  // To the top of Proposal.
  await dragCardOnto(page, card(page, fromNew[0]), card(page, proposal[0]), 'top')
  await expect.poll(() => idsIn(page, 'proposal')).toEqual([fromNew[0], ...proposal])
  // Between Proposal's second and third cards.
  await dragCardOnto(page, card(page, fromNew[1]), card(page, proposal[1]), 'bottom')
  await expect.poll(() => idsIn(page, 'proposal')).toEqual([fromNew[0], proposal[0], proposal[1], fromNew[1], ...proposal.slice(2)])
  // To the bottom of Proposal.
  const last = card(page, (await idsIn(page, 'proposal')).at(-1)!)
  await last.scrollIntoViewIfNeeded()
  await dragCardOnto(page, card(page, fromNew[2]), last, 'bottom')
  await expect.poll(async () => (await idsIn(page, 'proposal')).at(-1)).toBe(fromNew[2])
  // Lower, then higher, in its own column.
  const negotiation = await idsIn(page, 'negotiation')
  await dragCardOnto(page, card(page, negotiation[0]), card(page, negotiation[2]), 'bottom')
  await expect.poll(() => idsIn(page, 'negotiation')).toEqual([negotiation[1], negotiation[2], negotiation[0], ...negotiation.slice(3)])
  await dragCardOnto(page, card(page, negotiation[2]), card(page, negotiation[1]), 'top')
  await expect.poll(() => idsIn(page, 'negotiation')).toEqual([negotiation[2], negotiation[1], negotiation[0], ...negotiation.slice(3)])

  const proposalAfter = await idsIn(page, 'proposal')
  const negotiationAfter = await idsIn(page, 'negotiation')
  await expect.poll(async () => (await board(page)).columns[3].deals.map((d) => d.id)).toEqual(negotiationAfter)
  await page.reload()
  await expect(column(page, 'proposal').locator('[data-deal-id]').first()).toBeVisible()
  expect(await idsIn(page, 'proposal')).toEqual(proposalAfter)
  expect(await idsIn(page, 'negotiation')).toEqual(negotiationAfter)
})

test.describe('an empty column', () => {
  test.use({ resetTo: 'empty' })

  test('takes a dropped card', async ({ page }) => {
    const orgReply = await page.request.post(`${API_URL}/api/organizations`, { data: { name: 'Lone Pine Co' } })
    const org = (await orgReply.json()) as { id: number }
    const dealReply = await page.request.post(`${API_URL}/api/deals`, { data: { name: 'First deal', organization_id: org.id, stage: 'new', value: 1000, close_date: '2027-06-01' } })
    const deal = (await dealReply.json()) as { id: number }
    await openBoard(page)
    await expect(column(page, 'qualified')).toContainText('No deals')
    await dragCard(page, card(page, deal.id), column(page, 'qualified').getByText('No deals'))
    await expect.poll(() => idsIn(page, 'qualified')).toEqual([deal.id])
    await page.reload()
    await expect(column(page, 'qualified').locator(`[data-deal-id="${deal.id}"]`)).toBeVisible()
  })
})

test('a drop on Won says what changed, sets today and 100%, logs it, makes the contact a customer, and clears Late', async ({ page }) => {
  const day = await today(page)
  const before = await board(page)
  const late = before.columns.flatMap((c) => c.deals).find((d) => d.is_late && d.main_contact_id !== null)!
  const contact = await apiGet<{ status: string }>(page, `/contacts/${late.main_contact_id}`)
  expect(contact.status).not.toBe('customer')
  await openBoard(page)
  await expect(card(page, late.id)).toContainText('Late')
  await expect(card(page, late.id)).toHaveCSS('background-color', 'rgb(253, 236, 241)')

  await dragCard(page, card(page, late.id), column(page, 'won').locator('[data-deal-id]').first())
  await expect(page.getByText(`Marked as Won. Close date set to today. ${late.main_contact_name} is now a customer.`)).toBeVisible()
  await expect(column(page, 'won').locator(`[data-deal-id="${late.id}"]`)).toBeVisible()

  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${late.id}`)).stage).toBe('won')
  const won = await apiGet<Deal>(page, `/deals/${late.id}`)
  expect([won.probability, won.close_date, won.is_late]).toEqual([100, day, false])

  await page.goto(`/deals/${late.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(late.name)
  await expect(page.locator('main')).not.toContainText('Late')
  await expect(page.getByRole('list', { name: 'Timeline entries' }).getByRole('listitem').first()).toContainText(/^Moved from \w+ to Won/)
  await page.goto(`/contacts/${late.main_contact_id}`)
  await expect(page.locator('main').getByText('Customer', { exact: true }).first()).toBeVisible()
})

test('a drop on Lost gives 0%', async ({ page }) => {
  const deal = (await board(page)).columns[2].deals[0]
  await openBoard(page)
  await dragCard(page, card(page, deal.id), column(page, 'lost').locator('[data-deal-id]').first())
  await expect(page.getByText('Marked as Lost. Close date set to today.')).toBeVisible()
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${deal.id}`)).probability).toBe(0)
})

test('a deal with no main contact can be won, and the message names no contact', async ({ page }) => {
  const deal = (await board(page)).columns.filter((c) => c.stage !== 'won' && c.stage !== 'lost').flatMap((c) => c.deals).find((d) => d.main_contact_id === null)!
  await openBoard(page)
  await dragCard(page, card(page, deal.id), column(page, 'won').locator('[data-deal-id]').first())
  await expect(page.getByText(/^Marked as Won\. Close date set to today\.$/)).toBeVisible()
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('won')
})

test('a deal dragged back from Won takes the open stage, keeps its close date, and its contact stays a customer', async ({ page }) => {
  const won = (await board(page)).columns[4].deals.find((d) => d.main_contact_id !== null)!
  await openBoard(page)
  await dragCard(page, card(page, won.id), column(page, 'negotiation').locator('[data-deal-id]').first())
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${won.id}`)).stage).toBe('negotiation')
  const reopened = await apiGet<Deal>(page, `/deals/${won.id}`)
  expect([reopened.probability, reopened.close_date]).toEqual([70, won.close_date])
  expect((await apiGet<{ status: string }>(page, `/contacts/${won.main_contact_id}`)).status).toBe('customer')
})

test('a probability set by hand stays until the stage changes', async ({ page }) => {
  const [first, second] = (await board(page)).columns[1].deals
  const reply = await page.request.patch(`${API_URL}/api/deals/${first.id}`, { data: { probability: 33 } })
  expect(reply.ok()).toBe(true)
  await openBoard(page)
  await expect(card(page, first.id)).toContainText('33%')
  // Within its own column: still 33%.
  await dragCardOnto(page, card(page, first.id), card(page, second.id), 'bottom')
  await expect.poll(() => idsIn(page, 'qualified').then((ids) => ids.indexOf(first.id))).toBe(1)
  expect((await apiGet<Deal>(page, `/deals/${first.id}`)).probability).toBe(33)
  // To another stage: its usual probability.
  await dragCard(page, card(page, first.id), column(page, 'proposal').locator('[data-deal-id]').first())
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${first.id}`)).probability).toBe(40)
})

test.describe('refused moves', () => {
  test('a refused move puts its card back, with a message', async ({ page, expectConsoleError }) => {
    expectConsoleError(/Failed to load resource: the server responded with a status of 500/)
    const deal = (await board(page)).columns[0].deals[0]
    await openBoard(page)
    const before = await idsIn(page, 'new')
    await page.route(`**/api/deals/${deal.id}/move`, (route) => route.fulfill({ status: 500, body: 'refused' }))
    await dragCard(page, card(page, deal.id), column(page, 'proposal').locator('[data-deal-id]').first())
    await expect(page.getByText(`Couldn't move ${deal.name}, so it's back where it was. Try again.`)).toBeVisible()
    await expect.poll(() => idsIn(page, 'new')).toEqual(before)
    expect((await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('new')
  })

  test('with two moves and one refused, the allowed one stays', async ({ page, expectConsoleError }) => {
    expectConsoleError(/Failed to load resource: the server responded with a status of 500/)
    const [refused, allowed] = (await board(page)).columns[0].deals
    await openBoard(page)
    await page.route(`**/api/deals/${refused.id}/move`, (route) => route.fulfill({ status: 500, body: 'refused' }))
    await dragCard(page, card(page, refused.id), column(page, 'proposal').locator('[data-deal-id]').first())
    await dragCard(page, card(page, allowed.id), column(page, 'negotiation').locator('[data-deal-id]').first())
    await expect(page.getByText(`Couldn't move ${refused.name}, so it's back where it was. Try again.`)).toBeVisible()
    await expect(column(page, 'new').locator(`[data-deal-id="${refused.id}"]`)).toBeVisible()
    await expect(column(page, 'negotiation').locator(`[data-deal-id="${allowed.id}"]`)).toBeVisible()
    await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${allowed.id}`)).stage).toBe('negotiation')
    expect((await apiGet<Deal>(page, `/deals/${refused.id}`)).stage).toBe('new')
  })
})

test('a click opens the deal, and a short drag that ends where it began does not', async ({ page }) => {
  const deal = (await board(page)).columns[1].deals[0]
  await openBoard(page)
  const box = (await card(page, deal.id).boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 20, y + 10, { steps: 4 })
  await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/pipeline$/)
  expect((await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('qualified')

  await card(page, deal.id).click()
  await expect(page).toHaveURL(`/deals/${deal.id}`)
})

test('"+" adds a deal at that stage, at the top of the column', async ({ page }) => {
  await openBoard(page)
  await column(page, 'proposal').getByRole('button', { name: 'Add deal at Proposal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add deal at Proposal' })
  await expect(dialog.getByLabel(/^Stage/)).toHaveValue('proposal')
  await expect(dialog.getByLabel(/^Probability/)).toHaveValue('40')
  await dialog.getByLabel(/^Name/).fill('Warehouse scanners')
  await dialog.getByRole('combobox', { name: 'Organization' }).click()
  await page.getByRole('listbox', { name: 'Suggestions' }).getByRole('option').first().click()
  await dialog.getByLabel(/^Value/).fill('12000')
  await dialog.getByLabel(/close date/i).fill('2027-04-30')
  await dialog.getByRole('button', { name: 'Save deal' }).click()
  await expect(dialog).toBeHidden()
  await expect(column(page, 'proposal').locator('[data-deal-id]').first()).toContainText('Warehouse scanners')
})

test('Won and Lost show only the last 30 days, with no expected revenue, and stay out of the board totals', async ({ page }) => {
  const [deals, pipeline] = [await apiGet<Deal[]>(page, '/deals'), await board(page)]
  const open = deals.filter((d) => !['won', 'lost'].includes(d.stage))
  const day = await today(page)
  for (const stage of ['won', 'lost'] as const) {
    const expected = deals.filter((d) => d.stage === stage && d.close_date >= pipeline.closed_since && d.close_date <= day)
    expect(pipeline.columns.find((c) => c.stage === stage)!.deals.map((d) => d.id).sort()).toEqual(expected.map((d) => d.id).sort())
  }
  expect(deals.filter((d) => d.stage === 'won').length).toBeGreaterThan(pipeline.columns[4].count)

  await openBoard(page)
  for (const stage of ['won', 'lost'] as const) {
    await expect(column(page, stage)).toContainText('Last 30 days')
    await expect(column(page, stage)).not.toContainText('expected')
    await expect(countOf(page, stage)).toHaveText(String(pipeline.columns.find((c) => c.stage === stage)!.count))
  }
  const openValue = open.reduce((sum, d) => sum + d.value, 0)
  await expect(summary(page)).toContainText(money(openValue))
  await expect(summary(page)).toContainText(`${open.length} open deals`)
})

test('the keyboard: Space picks up, the arrows move within and across columns, Space drops, and Enter opens', async ({ page }) => {
  const before = await board(page)
  const deal = before.columns[0].deals[0]
  const qualified = before.columns[1].deals
  await openBoard(page)
  // The keyboard sensor starts listening on the tick after a pickup, as a person's next key would.
  const press = async (key: string) => {
    await page.keyboard.press(key)
    await page.waitForTimeout(80)
  }
  await card(page, deal.id).focus()
  await press('Space')
  await press('ArrowRight')
  await press('ArrowDown')
  await press('Space')
  await expect.poll(() => idsIn(page, 'qualified')).toEqual([qualified[0].id, deal.id, ...qualified.slice(1).map((d) => d.id)])
  await expect(card(page, deal.id)).toBeFocused()
  await expect.poll(async () => (await apiGet<Deal>(page, `/deals/${deal.id}`)).stage).toBe('qualified')

  // Escape puts a card back.
  await press('Space')
  await press('ArrowRight')
  await press('Escape')
  await expect(column(page, 'qualified').locator(`[data-deal-id="${deal.id}"]`)).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`/deals/${deal.id}`)
})
