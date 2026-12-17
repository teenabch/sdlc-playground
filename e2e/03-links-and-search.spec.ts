// Criterion 3, R2.6, R3, R7: the status filter's counts, the record pages and their links,
// "no longer exists" for missing records, and the global search in the top bar.

import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { apiGet } from './helpers'

type Contact = { id: number; name: string; email: string | null; status: string; organization_id: number | null; organization_name: string | null }
type Deal = { id: number; name: string; stage: string; organization_id: number | null; organization_name: string | null; main_contact_id: number | null; main_contact_name: string | null }
type Entry = { kind: string; id: number; type: string; description: string; contact: { id: number; name: string } | null; deal: { id: number; name: string } | null }
type Timeline = { entries: Entry[]; has_more: boolean }
type OrgDetail = { id: number; name: string; contacts: Contact[]; deals: Deal[] }

const timelineEntries = (page: Page) => page.getByRole('list', { name: 'Timeline entries' }).getByRole('listitem')

test("the status filter's counts match the contacts, and follow the search", async ({ page }) => {
  const contacts = await apiGet<Contact[]>(page, '/contacts')
  const term = 'an'
  const matching = contacts.filter((c) => c.name.toLowerCase().includes(term) || (c.email ?? '').toLowerCase().includes(term))
  await page.goto('/contacts')
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill(term)
  const filter = page.getByRole('group', { name: 'Status' })
  await expect(filter.getByRole('button', { name: /^All/ })).toHaveText(`All ${matching.length}`)
  for (const [status, label] of [['lead', 'Lead'], ['qualified', 'Qualified'], ['customer', 'Customer']]) {
    await expect(filter.getByRole('button', { name: new RegExp(`^${label}`) })).toHaveText(`${label} ${matching.filter((c) => c.status === status).length}`)
  }
})

test('an organization page shows its contacts, its deals and one timeline with sources and no repeats', async ({ page }) => {
  const orgs = await apiGet<{ id: number; name: string; contact_count: number }[]>(page, '/organizations')
  const org = orgs.reduce((a, b) => (b.contact_count > a.contact_count ? b : a))
  const detail = await apiGet<OrgDetail>(page, `/organizations/${org.id}`)
  const timeline = await apiGet<Timeline>(page, `/organizations/${org.id}/timeline?limit=50`)

  await page.goto('/organizations')
  await page.getByRole('row').filter({ hasText: org.name }).getByText(org.name, { exact: true }).click()
  await expect(page).toHaveURL(`/organizations/${org.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(org.name)

  const contactsPanel = page.getByRole('region', { name: 'Contacts' })
  for (const c of detail.contacts) await expect(contactsPanel.getByRole('link', { name: c.name })).toHaveAttribute('href', `/contacts/${c.id}`)
  const dealsPanel = page.getByRole('region', { name: 'Deals' })
  for (const d of detail.deals) await expect(dealsPanel.getByRole('link', { name: d.name })).toHaveAttribute('href', `/deals/${d.id}`)

  await expect(timelineEntries(page)).toHaveCount(timeline.entries.length)
  const keys = await timelineEntries(page).evaluateAll((items) => items.map((i) => i.getAttribute('data-entry')))
  expect(new Set(keys).size).toBe(keys.length)
  // Every entry names the contact or deal it came from.
  const sources = await timelineEntries(page).evaluateAll((items) => items.map((i) => i.querySelector('a')?.getAttribute('href') ?? null))
  expect(sources.every((href) => href !== null && /^\/(contacts|deals)\/\d+$/.test(href))).toBe(true)
  expect(new Set(sources.filter((s) => s!.startsWith('/deals/'))).size).toBeGreaterThan(0)
})

test("a contact page shows their organization, their deals, and a timeline with those deals' stage changes", async ({ page }) => {
  const deals = await apiGet<Deal[]>(page, '/deals')
  const deal = deals.find((d) => d.main_contact_id !== null && d.stage !== 'new' && d.organization_id !== null)!
  const contact = await apiGet<Contact & { deals: Deal[] }>(page, `/contacts/${deal.main_contact_id}`)
  const timeline = await apiGet<Timeline>(page, `/contacts/${contact.id}/timeline?limit=50`)
  const stageChange = timeline.entries.find((e) => e.kind === 'stage_change' && e.deal?.id === deal.id)!
  expect(stageChange).toBeDefined()

  await page.goto(`/contacts/${contact.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(contact.name)
  const details = page.getByRole('region', { name: 'Details' })
  if (contact.organization_id !== null) {
    await expect(details.getByRole('link', { name: contact.organization_name! })).toHaveAttribute('href', `/organizations/${contact.organization_id}`)
  }
  const dealsPanel = page.getByRole('region', { name: 'Deals' })
  for (const d of contact.deals) await expect(dealsPanel.getByRole('link', { name: d.name })).toBeVisible()

  const entry = page.locator(`[data-entry="stage_change-${stageChange.id}"]`)
  await expect(entry).toContainText(stageChange.description)
  await expect(entry.getByRole('link', { name: deal.name })).toHaveAttribute('href', `/deals/${deal.id}`)
})

test("a deal page links to its organization and main contact", async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.main_contact_id !== null && d.organization_id !== null)!
  await page.goto(`/deals/${deal.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.name)
  const details = page.getByRole('region', { name: 'Details' })
  await details.getByRole('link', { name: deal.organization_name! }).click()
  await expect(page).toHaveURL(`/organizations/${deal.organization_id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.organization_name!)
  await page.goBack()
  await details.getByRole('link', { name: deal.main_contact_name! }).click()
  await expect(page).toHaveURL(`/contacts/${deal.main_contact_id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.main_contact_name!)
})

test('a deal with no main contact shows None', async ({ page }) => {
  const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.main_contact_id === null)!
  await page.goto(`/deals/${deal.id}`)
  const details = page.getByRole('region', { name: 'Details' })
  await expect(details.getByText('Main contact').locator('..')).toContainText('None')
})

for (const [section, noun, title] of [
  ['deals', 'deal', 'Deals'],
  ['organizations', 'organization', 'Organizations'],
  ['contacts', 'contact', 'Contacts'],
] as const) {
  test(`/${section}/abc and /${section}/999999 say "This ${noun} no longer exists", with a link back`, async ({ page, expectConsoleError }) => {
    // The 404 for the missing record is logged by Chrome, and expected.
    expectConsoleError(/Failed to load resource: the server responded with a status of 404/)
    const apiCalls: string[] = []
    page.on('request', (r) => r.url().includes('/api/') && apiCalls.push(r.url()))

    await page.goto(`/${section}/abc`)
    await expect(page.getByText(`This ${noun} no longer exists.`)).toBeVisible()
    expect(apiCalls.filter((u) => u.includes(`/api/${section}/`))).toEqual([])

    await page.goto(`/${section}/999999`)
    await expect(page.getByText(`This ${noun} no longer exists.`)).toBeVisible()
    // No timeline is read for a record that isn't there.
    expect(apiCalls.filter((u) => u.includes('/timeline'))).toEqual([])
    await page.getByRole('link', { name: `Back to ${title}` }).click()
    await expect(page).toHaveURL(`/${section}`)
  })
}

test.describe('global search', () => {
  const box = (page: Page) => page.getByPlaceholder('Search organizations, contacts, deals')
  const results = (page: Page) => page.getByRole('listbox', { name: 'Search results' })

  test('opens with "/", groups its results, and opens the record on Enter', async ({ page }) => {
    const found = await apiGet<{ organizations: { id: number; name: string }[]; contacts: { id: number; name: string }[]; deals: { id: number; name: string }[] }>(page, '/search?q=nor')
    await page.goto('/deals')
    await expect(page.getByRole('table')).toBeVisible()
    await page.keyboard.press('/')
    await expect(box(page)).toBeFocused()
    // Screen readers are told the list is open only while it shows.
    await expect(box(page)).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.type('NOR')
    await expect(box(page)).toHaveAttribute('aria-expanded', 'true')
    // Grouped by type, at most 5 each, in the order the API gives them.
    await expect(results(page).locator('[cmdk-group-heading]')).toHaveText(['Organizations', 'Contacts', 'Deals'])
    for (const [group, rows] of [['Organizations', found.organizations], ['Contacts', found.contacts], ['Deals', found.deals]] as const) {
      expect(rows.length).toBeLessThanOrEqual(5)
      const options = results(page).getByRole('group', { name: group }).getByRole('option')
      await expect(options).toHaveCount(rows.length)
      for (const [i, row] of rows.entries()) await expect(options.nth(i)).toContainText(row.name)
    }
    // The first result is selected, so Enter opens it.
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(`/organizations/${found.organizations[0].id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(found.organizations[0].name)
    await expect(box(page)).toHaveValue('')
    await expect(box(page)).toHaveAttribute('aria-expanded', 'false')
  })

  test('opens with Ctrl+K from inside another field, and a click opens a deal', async ({ page }) => {
    const deal = (await apiGet<{ id: number; name: string }[]>(page, '/deals'))[0]
    await page.goto('/contacts')
    await page.getByRole('searchbox', { name: 'Search contacts' }).click()
    // "/" in a text field is just a character...
    await page.keyboard.press('/')
    await expect(page.getByRole('searchbox', { name: 'Search contacts' })).toHaveValue('/')
    // ...while Ctrl+K jumps to the top bar's search from anywhere.
    await page.keyboard.press('Control+k')
    await expect(box(page)).toBeFocused()
    await page.keyboard.type(deal.name)
    await results(page).getByRole('group', { name: 'Deals' }).getByRole('option', { name: new RegExp(`^${deal.name}`) }).first().click()
    await expect(page).toHaveURL(`/deals/${deal.id}`)
  })

  test('says when nothing matches, and Escape closes it', async ({ page }) => {
    await page.goto('/')
    await box(page).click()
    await page.keyboard.type('zzqx')
    await expect(results(page)).toContainText('No organizations, contacts or deals match “zzqx”.')
    await page.keyboard.press('Escape')
    await expect(results(page)).toHaveCount(0)
    await expect(box(page)).not.toBeFocused()
  })
})
