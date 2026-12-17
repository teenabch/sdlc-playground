// Criterion 5, R4: activities and follow-ups logged on contacts and deals, stage-change
// entries, ticking follow-ups done and back, editing and deleting, and Show more. What should
// reach the dashboard is checked on its screen as well as in its reply.

import type { Page } from '@playwright/test'
import { API_URL, expect, test } from './fixtures'
import { apiGet } from './helpers'

type Deal = { id: number; name: string; stage: string; organization_id: number | null; organization_name: string | null; main_contact_id: number | null; main_contact_name: string | null }
type Contact = { id: number; name: string; organization_id: number | null }
type FollowUp = { id: number; description: string }
type Dashboard = {
  today: string
  follow_ups: { overdue: FollowUp[]; today: FollowUp[]; upcoming: FollowUp[] }
  recent: { description: string }[]
}

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' })
const entries = (page: Page) => timeline(page).getByRole('list', { name: 'Timeline entries' }).getByRole('listitem')
const entry = (page: Page, text: string) => entries(page).filter({ hasText: text })

async function logActivity(page: Page, type: 'Note' | 'Call' | 'Email', description: string, followUp?: string) {
  const form = timeline(page)
  await form.getByRole('radio', { name: type }).check()
  await form.getByLabel(/^Description/).fill(description)
  if (followUp) await form.getByLabel(/^Follow-up date/).fill(followUp)
  await form.getByRole('button', { name: 'Log activity' }).click()
  await expect(entries(page).first()).toContainText(description)
  // The form clears itself, ready for the next one.
  await expect(form.getByLabel(/^Description/)).toHaveValue('')
}

const dashboardFollowUps = async (page: Page) => {
  const { follow_ups } = await apiGet<Dashboard>(page, '/dashboard')
  return [...follow_ups.overdue, ...follow_ups.today, ...follow_ups.upcoming].map((f) => f.description)
}

test('a note, call and email logged on a contact and on a deal show newest first, with the follow-up', async ({ page }) => {
  const { today } = await apiGet<Dashboard>(page, '/dashboard')
  const contact = (await apiGet<Contact[]>(page, '/contacts'))[0]
  const deal = (await apiGet<Deal[]>(page, '/deals'))[0]

  for (const [path, who] of [[`/contacts/${contact.id}`, contact.name], [`/deals/${deal.id}`, deal.name]]) {
    await page.goto(path)
    await logActivity(page, 'Note', `Note on ${who}`)
    await logActivity(page, 'Call', `Call on ${who}`, today)
    await logActivity(page, 'Email', `Email on ${who}`)
    const firstThree = (await entries(page).allInnerTexts()).slice(0, 3)
    expect(firstThree.map((t) => t.split('\n')[0])).toEqual([`Email on ${who}`, `Call on ${who}`, `Note on ${who}`])
    await expect(entry(page, `Email on ${who}`).getByRole('img', { name: 'Email' })).toBeVisible()
    await expect(entry(page, `Call on ${who}`).getByRole('img', { name: 'Call' })).toBeVisible()
    await expect(entry(page, `Call on ${who}`)).toContainText('Follow up today')
    await expect(entry(page, `Note on ${who}`).getByRole('img', { name: 'Note' })).toBeVisible()
  }
  // The follow-up is now on the dashboard as a task.
  expect(await dashboardFollowUps(page)).toEqual(expect.arrayContaining([`Call on ${contact.name}`, `Call on ${deal.name}`]))
})

test("a deal's activity shows on its main contact and its organization, once each", async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.main_contact_id !== null && d.organization_id !== null)!
  await page.goto(`/deals/${deal.id}`)
  await logActivity(page, 'Call', 'Talked through the rollout plan')

  await page.goto(`/contacts/${deal.main_contact_id}`)
  await expect(entry(page, 'Talked through the rollout plan')).toHaveCount(1)
  await expect(entry(page, 'Talked through the rollout plan').getByRole('link', { name: deal.name })).toBeVisible()
  await page.goto(`/organizations/${deal.organization_id}`)
  await expect(entry(page, 'Talked through the rollout plan')).toHaveCount(1)
  await expect(entry(page, 'Talked through the rollout plan').getByRole('link', { name: deal.name })).toBeVisible()
})

test('"Moved from Proposal to Negotiation" shows on the deal, its contact, its organization and in recent activity', async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.stage === 'proposal' && d.main_contact_id !== null && d.organization_id !== null)!
  await page.goto(`/deals/${deal.id}`)
  await page.getByRole('button', { name: 'Edit deal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit deal' })
  await dialog.getByLabel(/^Stage/).selectOption('negotiation')
  await dialog.getByRole('button', { name: 'Save deal' }).click()
  await expect(dialog).toBeHidden()

  const moved = 'Moved from Proposal to Negotiation'
  await expect(entries(page).first()).toContainText(moved)
  // Stage changes can't be edited or deleted.
  await expect(entries(page).first().getByRole('button')).toHaveCount(0)
  await expect(entries(page).first().getByRole('img', { name: 'Stage change' })).toBeVisible()

  for (const path of [`/contacts/${deal.main_contact_id}`, `/organizations/${deal.organization_id}`]) {
    await page.goto(path)
    await expect(entries(page).first()).toContainText(moved)
    await expect(entries(page).first().getByRole('link', { name: deal.name })).toBeVisible()
  }
  expect((await apiGet<Dashboard>(page, '/dashboard')).recent[0].description).toBe(moved)
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'Recent activity entries' }).getByRole('listitem').first()).toContainText(moved)
})

test('marking a follow-up done in a timeline takes it off the dashboard and keeps it, done; undoing brings it back', async ({ page }) => {
  const { today } = await apiGet<Dashboard>(page, '/dashboard')
  const contact = (await apiGet<Contact[]>(page, '/contacts'))[0]
  await page.goto(`/contacts/${contact.id}`)
  await logActivity(page, 'Call', 'Send the signed order form', today)
  expect(await dashboardFollowUps(page)).toContain('Send the signed order form')

  const box = entry(page, 'Send the signed order form').getByRole('checkbox')
  await box.click()
  await expect(box).toBeChecked()
  await expect(entry(page, 'Send the signed order form')).toContainText('Follow-up done')
  await expect.poll(() => dashboardFollowUps(page)).not.toContain('Send the signed order form')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Follow-ups', exact: true })).not.toContainText('Send the signed order form')
  await page.goto(`/contacts/${contact.id}`)

  // Still in the timeline after a reload, marked done.
  await page.reload()
  await expect(entry(page, 'Send the signed order form').getByRole('checkbox')).toBeChecked()

  await entry(page, 'Send the signed order form').getByRole('checkbox').click()
  await expect(entry(page, 'Send the signed order form').getByRole('checkbox')).not.toBeChecked()
  await expect.poll(() => dashboardFollowUps(page)).toContain('Send the signed order form')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Follow-ups', exact: true })).toContainText('Send the signed order form')
})

test('an activity can be edited and deleted, and stage changes have no Edit or Delete', async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.stage !== 'new')!
  await page.goto(`/deals/${deal.id}`)
  await logActivity(page, 'Note', 'Quote sent on Monday')

  await entry(page, 'Quote sent on Monday').getByRole('button', { name: 'Edit Quote sent on Monday' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit activity' })
  await expect(dialog.getByLabel(/^Description/)).toHaveValue('Quote sent on Monday')
  await dialog.getByLabel(/^Description/).fill('Quote sent on Tuesday')
  await dialog.getByRole('radio', { name: 'Email' }).check()
  await dialog.getByRole('button', { name: 'Save activity' }).click()
  await expect(dialog).toBeHidden()
  await expect(entry(page, 'Quote sent on Tuesday').getByRole('img', { name: 'Email' })).toBeVisible()
  await expect(entry(page, 'Quote sent on Monday')).toHaveCount(0)

  await entry(page, 'Quote sent on Tuesday').getByRole('button', { name: 'Delete Quote sent on Tuesday' }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete “Quote sent on Tuesday”?' })
  await expect(confirm).toContainText('It will be removed from every timeline and from the dashboard.')
  await confirm.getByRole('button', { name: 'Delete activity' }).click()
  await expect(confirm).toBeHidden()
  await expect(entry(page, 'Quote sent on Tuesday')).toHaveCount(0)

  const stageEntries = entries(page).filter({ hasText: /^Moved from/ })
  expect(await stageEntries.count()).toBeGreaterThan(0)
  for (const stageEntry of await stageEntries.all()) await expect(stageEntry.getByRole('button')).toHaveCount(0)
})

test('a timeline shows 50 entries, then Show more reaches the end', async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals'))[0]
  for (let i = 1; i <= 55; i++) {
    const reply = await page.request.post(`${API_URL}/api/activities`, { data: { type: 'note', description: `Bulk note ${i}`, deal_id: deal.id } })
    expect(reply.ok()).toBe(true)
  }
  const total = (await apiGet<{ entries: unknown[] }>(page, `/deals/${deal.id}/timeline?limit=200`)).entries.length
  expect(total).toBeGreaterThan(55)

  await page.goto(`/deals/${deal.id}`)
  await expect(entries(page)).toHaveCount(50)
  await timeline(page).getByRole('button', { name: 'Show more' }).click()
  await expect(entries(page)).toHaveCount(Math.min(total, 100))
  if (total > 100) await timeline(page).getByRole('button', { name: 'Show more' }).click()
  await expect(entries(page)).toHaveCount(total)
  await expect(timeline(page).getByRole('button', { name: 'Show more' })).toHaveCount(0)
})
