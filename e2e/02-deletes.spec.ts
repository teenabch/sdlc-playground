// Criterion 2 and R8: every delete asks first, with real counts, and the linked records end
// up as the dialog said. A delete from a record page returns to its table (R3.4).

import { expect, test } from './fixtures'
import { apiGet, row } from './helpers'

type Contact = { id: number; name: string; organization_id: number | null }
type Deal = { id: number; name: string; stage: string; value: number; organization_id: number | null; main_contact_id: number | null; main_contact_name: string | null }
type Org = { id: number; name: string }

test('deleting an organization keeps its contacts and deals, with no organization', async ({ page }) => {
  const org = (await apiGet<Org[]>(page, '/organizations')).find((o) => o.name === 'Northwind Freight')!
  const impact = await apiGet<{ contacts: number; deals: number }>(page, `/organizations/${org.id}/delete-impact`)
  const theirContacts = (await apiGet<Contact[]>(page, '/contacts')).filter((c) => c.organization_id === org.id)
  const theirDeals = (await apiGet<Deal[]>(page, '/deals')).filter((d) => d.organization_id === org.id)
  expect([impact.contacts, impact.deals]).toEqual([theirContacts.length, theirDeals.length])

  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Delete Northwind Freight' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete Northwind Freight?' })
  await expect(dialog).toContainText(`Its ${impact.contacts} contacts and ${impact.deals} deals will stay, with no organization.`)
  await expect(dialog).toContainText("This can't be undone.")
  await dialog.getByRole('button', { name: 'Delete Northwind Freight' }).click()
  await expect(dialog).toBeHidden()
  await expect(row(page, 'Northwind Freight')).toHaveCount(0)

  await page.goto(`/contacts?q=${encodeURIComponent(theirContacts[0].name)}`)
  await expect(row(page, theirContacts[0].name)).toContainText('None')
  await page.goto(`/deals?q=${encodeURIComponent(theirDeals[0].name)}`)
  await expect(row(page, theirDeals[0].name)).toContainText('None')
  expect((await apiGet<Contact[]>(page, '/contacts')).filter((c) => theirContacts.some((t) => t.id === c.id)).every((c) => c.organization_id === null)).toBe(true)
})

test("deleting a contact keeps their deals, with no main contact, and deletes the contact's activities", async ({ page }) => {
  const deals = await apiGet<Deal[]>(page, '/deals')
  const withContact = deals.find((d) => d.main_contact_name)!
  const name = withContact.main_contact_name!
  const contactId = withContact.main_contact_id!
  const impact = await apiGet<{ deals: number; activities: number }>(page, `/contacts/${contactId}/delete-impact`)
  expect(impact.deals).toBe(deals.filter((d) => d.main_contact_id === contactId).length)

  await page.goto(`/contacts?q=${encodeURIComponent(name)}`)
  await page.getByRole('button', { name: `Delete ${name}` }).click()
  const dialog = page.getByRole('dialog', { name: `Delete ${name}?` })
  const dealWord = impact.deals === 1 ? 'deal' : 'deals'
  await expect(dialog).toContainText(`${name}'s ${impact.deals} ${dealWord} will stay, with no main contact.`)
  if (impact.activities) {
    await expect(dialog).toContainText(`${name}'s ${impact.activities} ${impact.activities === 1 ? 'activity' : 'activities'} will be deleted.`)
  }
  await dialog.getByRole('button', { name: `Delete ${name}` }).click()
  await expect(dialog).toBeHidden()

  await page.goto(`/deals?q=${encodeURIComponent(withContact.name)}`)
  await expect(row(page, withContact.name)).toContainText('None')
  const reply = await page.request.get(`http://127.0.0.1:8766/api/contacts/${contactId}/timeline`)
  expect(reply.status()).toBe(404)
  // The deal's own entries stay with the deal.
  const dealTimeline = await apiGet<{ entries: { contact: unknown }[] }>(page, `/deals/${withContact.id}/timeline`)
  expect(dealTimeline.entries.length).toBeGreaterThan(0)
})

test("a won deal stays in the dashboard's revenue after its organization is deleted", async ({ page }) => {
  const won = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.stage === 'won' && d.organization_id !== null)!
  const before = (await apiGet<{ revenue: { revenue: number } }>(page, '/dashboard?range=12m')).revenue.revenue
  const org = (await apiGet<Org[]>(page, '/organizations')).find((o) => o.id === won.organization_id)!

  await page.goto(`/organizations?q=${encodeURIComponent(org.name)}`)
  await page.getByRole('button', { name: `Delete ${org.name}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: `Delete ${org.name}` }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  const after = (await apiGet<{ revenue: { revenue: number } }>(page, '/dashboard?range=12m')).revenue.revenue
  expect(after).toBe(before)
  expect((await apiGet<Deal[]>(page, '/deals')).find((d) => d.id === won.id)!.stage).toBe('won')
})

test("a won deal's delete dialog says its revenue leaves the dashboard", async ({ page }) => {
  const won = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.stage === 'won')!
  const impact = await apiGet<{ timeline_entries: number }>(page, `/deals/${won.id}/delete-impact`)
  await page.goto(`/deals?q=${encodeURIComponent(won.name)}`)
  await page.getByRole('button', { name: `Delete ${won.name}` }).click()
  const dialog = page.getByRole('dialog', { name: `Delete ${won.name}?` })
  await expect(dialog).toContainText(`Its ${impact.timeline_entries} timeline entries will be deleted.`)
  await expect(dialog).toContainText(`It was won, so its $${won.value.toLocaleString('en-US')} will leave the dashboard's revenue.`)
  await dialog.getByRole('button', { name: `Delete ${won.name}` }).click()
  await expect(dialog).toBeHidden()
  expect((await apiGet<Deal[]>(page, '/deals')).some((d) => d.id === won.id)).toBe(false)
  expect((await page.request.get(`http://127.0.0.1:8766/api/deals/${won.id}/timeline`)).status()).toBe(404)
})

test('Cancel deletes nothing', async ({ page }) => {
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Delete Tidewater Hotels' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await apiGet<Org[]>(page, '/organizations')).length).toBe(16)
})

for (const [section, noun] of [
  ['organizations', 'organization'],
  ['contacts', 'contact'],
  ['deals', 'deal'],
] as const) {
  test(`deleting from a ${noun}'s page returns to the ${section} table`, async ({ page }) => {
    const record = (await apiGet<{ id: number; name: string }[]>(page, `/${section}`))[0]
    await page.goto(`/${section}/${record.id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(record.name)
    await page.getByRole('button', { name: `Delete ${noun}` }).click()
    const dialog = page.getByRole('dialog', { name: `Delete ${record.name}?` })
    await expect(dialog).toContainText("This can't be undone.")
    await dialog.getByRole('button', { name: `Delete ${record.name}` }).click()
    await expect(page).toHaveURL(`/${section}`)
    await expect(page.getByRole('table')).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: record.name })).toHaveCount(0)
    expect((await apiGet<{ id: number }[]>(page, `/${section}`)).some((r) => r.id === record.id)).toBe(false)
  })
}
