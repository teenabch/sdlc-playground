// Criterion 2, R1 and R2: add, find, sort, edit and keep records in the three tables.

import { expect, test } from './fixtures'
import { apiGet, columnText, dollars, pick, row } from './helpers'

type Deal = { id: number; name: string; stage: string; probability: number; close_date: string; organization_id: number | null; main_contact_id: number | null }
type Contact = { id: number; name: string; status: string; organization_id: number | null }

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test.describe('organizations', () => {
  test('add (required messages first), find, sort, edit, and still there after a reload', async ({ page }) => {
    await page.goto('/organizations')
    await page.getByRole('button', { name: 'Add organization' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add organization' })
    await dialog.getByRole('button', { name: 'Save organization' }).click()
    await expect(dialog.getByText('Enter a name.')).toBeVisible()

    await dialog.getByLabel(/^Name/).fill('Initech Systems')
    await dialog.getByLabel('Website').fill('initech.example')
    await dialog.getByLabel('Industry').fill('Software')
    await dialog.getByRole('button', { name: 'Save organization' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Organization saved.')).toBeVisible()

    await page.getByRole('searchbox', { name: 'Search organizations' }).fill('INITECH')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(row(page, 'Initech Systems')).toContainText('initech.example')
    await page.getByRole('searchbox', { name: 'Search organizations' }).fill('')

    await page.getByRole('button', { name: 'Open value' }).click()
    const up = (await columnText(page, 'Open value', 'ascending')).map(dollars)
    expect(up).toEqual([...up].sort((a, b) => a - b))
    await page.getByRole('button', { name: 'Open value' }).click()
    const down = (await columnText(page, 'Open value', 'descending')).map(dollars)
    expect(down).toEqual([...down].sort((a, b) => b - a))

    await page.getByRole('searchbox', { name: 'Search organizations' }).fill('Initech')
    await page.getByRole('button', { name: 'Edit Initech Systems' }).click()
    await page.getByRole('dialog', { name: 'Edit organization' }).getByLabel('Notes').fill('Prefers email.')
    await page.getByRole('dialog').getByRole('button', { name: 'Save organization' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()

    await page.reload()
    await expect(page.getByRole('searchbox', { name: 'Search organizations' })).toHaveValue('Initech')
    await page.getByRole('button', { name: 'Edit Initech Systems' }).click()
    await expect(page.getByRole('dialog').getByLabel('Notes')).toHaveValue('Prefers email.')
    await expect(page.getByRole('dialog').getByLabel('Website')).toHaveValue('https://initech.example')
  })

  test('clicking a row opens the record, and coming back returns to the same view', async ({ page }) => {
    await page.goto('/organizations?q=wind&sort=-name')
    await row(page, 'Northwind Freight').getByText('Northwind Freight').click()
    await expect(page).toHaveURL(/\/organizations\/\d+$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/organizations\?q=wind&sort=-name$/)
    await expect(page.getByRole('searchbox')).toHaveValue('wind')
    const names = await columnText(page, 'Name')
    expect(names).toEqual([...names].sort().reverse())
  })

  test('an empty search offers to clear it', async ({ page }) => {
    await page.goto('/organizations')
    await page.getByRole('searchbox').fill('no such company')
    await expect(page.getByText('Nothing matches “no such company”.')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page.locator('tbody tr')).toHaveCount(16)
  })
})

test.describe('contacts', () => {
  test('a lead added with no organization shows None, and stays blank after an unrelated edit', async ({ page }) => {
    await page.goto('/contacts')
    await page.getByRole('button', { name: 'Add contact' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add contact' })
    await dialog.getByRole('button', { name: 'Save contact' }).click()
    await expect(dialog.getByText('Enter a name.')).toBeVisible()
    await dialog.getByLabel(/^Name/).fill('Lena Lead')
    await expect(dialog.getByRole('combobox', { name: 'Organization' })).toHaveText('None')
    await expect(dialog.getByLabel(/^Status/)).toHaveValue('lead')
    await dialog.getByRole('button', { name: 'Save contact' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('searchbox').fill('Lena')
    await expect(row(page, 'Lena Lead')).toContainText('None')
    await expect(row(page, 'Lena Lead')).toContainText('Lead')

    await page.getByRole('button', { name: 'Edit Lena Lead' }).click()
    await page.getByRole('dialog').getByLabel('Phone').fill('(312) 555-0199')
    await page.getByRole('dialog').getByRole('button', { name: 'Save contact' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await page.reload()
    await expect(row(page, 'Lena Lead')).toContainText('None')
    const lena = (await apiGet<Contact[]>(page, '/contacts')).find((c) => c.name === 'Lena Lead')!
    expect(lena.organization_id).toBeNull()
  })

  test("a contact's status can be changed by hand", async ({ page }) => {
    await page.goto('/contacts?status=lead')
    await expect(page.locator('tbody tr').first()).toBeVisible()
    const first = (await columnText(page, 'Name'))[0]
    await page.getByRole('button', { name: `Edit ${first}` }).click()
    await page.getByRole('dialog').getByLabel(/^Status/).selectOption('qualified')
    await page.getByRole('dialog').getByRole('button', { name: 'Save contact' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(row(page, first)).toHaveCount(0) // it left the Lead filter
    await page.goto('/contacts?status=qualified')
    await expect(row(page, first)).toContainText('Qualified')
  })

  test('the status filter works with search, with counts for each', async ({ page }) => {
    await page.goto('/contacts')
    const filter = page.getByRole('group', { name: 'Status' })
    await expect(filter.getByRole('button', { name: /^All/ })).toHaveText('All 50')
    await filter.getByRole('button', { name: /^Customer/ }).click()
    await expect(page).toHaveURL(/status=customer/)
    const customers = Number((await filter.getByRole('button', { name: /^Customer/ }).textContent())!.replace(/\D/g, ''))
    await expect(page.locator('tbody tr')).toHaveCount(Math.min(customers, 25))
    await page.getByRole('searchbox').fill('northwindfreight') // their emails
    await expect(filter.getByRole('button', { name: /^All/ })).toHaveText('All 4')
    for (const status of await columnText(page, 'Status')) expect(status).toBe('Customer')
  })

  test('pages past 25 rows', async ({ page }) => {
    await page.goto('/contacts')
    await expect(page.locator('tbody tr')).toHaveCount(25)
    await expect(page.getByLabel('Rows shown')).toHaveText('1–25 of 50')
    await page.getByRole('button', { name: 'Next page' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.getByLabel('Rows shown')).toHaveText('26–50 of 50')
    await page.reload()
    await expect(page.getByLabel('Rows shown')).toHaveText('26–50 of 50')
  })
})

test.describe('deals', () => {
  test('add with the required messages first, find, sort, edit, and still there after a reload', async ({ page }) => {
    await page.goto('/deals')
    await page.getByRole('button', { name: 'Add deal' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add deal' })
    await dialog.getByRole('button', { name: 'Save deal' }).click()
    for (const message of ['Enter a name.', 'Choose an organization.', 'Enter a value of zero or more, in whole dollars.', 'Enter a close date.']) {
      await expect(dialog.getByText(message)).toBeVisible()
    }
    await dialog.getByLabel(/^Name/).fill('Kiosk upgrade')
    await pick(page, 'Organization', 'Tidewater Hotels')
    await dialog.getByLabel(/^Value/).fill('18000')
    await dialog.getByLabel(/close date/i).fill('2027-03-15')
    await dialog.getByRole('button', { name: 'Save deal' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('searchbox').fill('tidewater') // deals match their organization's name
    await expect(row(page, 'Kiosk upgrade')).toContainText('$18,000')
    await expect(row(page, 'Kiosk upgrade')).toContainText('$900') // 5% of $18,000

    await page.getByRole('button', { name: 'Value' }).click()
    const up = (await columnText(page, 'Value', 'ascending')).map(dollars)
    expect(up).toEqual([...up].sort((a, b) => a - b))
    await page.getByRole('button', { name: 'Value' }).click()
    const down = (await columnText(page, 'Value', 'descending')).map(dollars)
    expect(down).toEqual([...down].sort((a, b) => b - a))

    await page.getByRole('button', { name: 'Edit Kiosk upgrade' }).click()
    await page.getByRole('dialog').getByLabel(/^Value/).fill('21000')
    await page.getByRole('dialog').getByRole('button', { name: 'Save deal' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await page.reload()
    await expect(row(page, 'Kiosk upgrade')).toContainText('$21,000')
  })

  test('the stage sorts in pipeline order', async ({ page }) => {
    await page.goto('/deals?sort=stage')
    const order = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']
    const stages = await columnText(page, 'Stage', 'ascending')
    expect(stages).toEqual([...stages].sort((a, b) => order.indexOf(a) - order.indexOf(b)))
  })

  test('a missing organization is added from the picker and selected, with the deal form still open', async ({ page }) => {
    await page.goto('/deals')
    await page.getByRole('button', { name: 'Add deal' }).first().click()
    await page.getByRole('combobox', { name: 'Organization' }).click()
    await page.getByPlaceholder('Search organizations', { exact: true }).fill('Umbrella Labs')
    await page.getByRole('option', { name: 'Add organization “Umbrella Labs”' }).click()
    const inner = page.getByRole('dialog', { name: 'Add organization' })
    await expect(inner.getByLabel(/^Name/)).toHaveValue('Umbrella Labs')
    await inner.getByRole('button', { name: 'Save organization' }).click()
    await expect(inner).toBeHidden()
    const form = page.getByRole('dialog', { name: 'Add deal' })
    await expect(form).toBeVisible()
    await expect(form.getByRole('combobox', { name: 'Organization' })).toHaveText('Umbrella Labs')
    await expect(form.getByText('Enter a name.')).toHaveCount(0) // the deal form wasn't submitted
  })

  test("the deal form lists the organization's contacts first, and fills in the organization", async ({ page }) => {
    await page.goto('/deals')
    await page.getByRole('button', { name: 'Add deal' }).first().click()
    const form = page.getByRole('dialog', { name: 'Add deal' })
    await pick(page, 'Organization', 'Northwind Freight')
    await form.getByRole('combobox', { name: 'Main contact' }).click()
    const list = page.getByRole('listbox')
    await expect(list.getByText('At Northwind Freight')).toBeVisible()
    const northwind = (await apiGet<Contact[]>(page, '/contacts')).filter((c) => c.organization_id === 1).map((c) => c.name).sort()
    const shown = await list.getByRole('option').allTextContents()
    // After None, Northwind's contacts come first, each shown with its job title.
    northwind.forEach((name, i) => expect(shown[i + 1].startsWith(name)).toBe(true))
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Add deal' }).first().click()
    await pick(page, 'Main contact', 'Lauren Shaw')
    await expect(page.getByRole('dialog').getByRole('combobox', { name: 'Organization' })).toHaveText('Riverstone Property Management')
  })

  test('changing stage in the form shows the new probability and close date, and what is shown is saved', async ({ page }) => {
    await page.goto('/deals?q=Mobile%20app')
    await page.getByRole('button', { name: 'Edit Mobile app' }).click()
    const form = page.getByRole('dialog', { name: 'Edit deal' })
    await form.getByLabel(/^Stage/).selectOption('negotiation')
    await expect(form.getByLabel(/^Probability/)).toHaveValue('70')
    await form.getByLabel(/^Probability/).fill('80')
    await form.getByRole('button', { name: 'Save deal' }).click()
    await expect(form).toBeHidden()
    let deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.name === 'Mobile app')!
    expect([deal.stage, deal.probability]).toEqual(['negotiation', 80])

    await page.getByRole('button', { name: 'Edit Mobile app' }).click()
    await form.getByLabel(/^Stage/).selectOption('won')
    await expect(form.getByLabel(/^Probability/)).toHaveValue('100')
    await expect(form.getByLabel(/^Close date/)).toHaveValue(today())
    await form.getByRole('button', { name: 'Save deal' }).click()
    await expect(form).toBeHidden()
    deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.name === 'Mobile app')!
    expect([deal.stage, deal.probability, deal.close_date]).toEqual(['won', 100, today()])
    await expect(row(page, 'Mobile app')).toContainText('Won')
  })

  test('a future close date on a won deal is refused', async ({ page }) => {
    await page.goto('/deals?q=Mobile%20app')
    await page.getByRole('button', { name: 'Edit Mobile app' }).click()
    const form = page.getByRole('dialog', { name: 'Edit deal' })
    await form.getByLabel(/^Stage/).selectOption('won')
    await form.getByLabel(/^Close date/).fill(tomorrow())
    await form.getByRole('button', { name: 'Save deal' }).click()
    await expect(form.getByText("A won or lost deal can't close in the future. Enter today or an earlier date.")).toBeVisible()
    const deal = (await apiGet<Deal[]>(page, '/deals')).find((d) => d.name === 'Mobile app')!
    expect(deal.stage).not.toBe('won')
  })

  test('a late deal shows the Late chip beside its close date', async ({ page }) => {
    const late = (await apiGet<(Deal & { is_late: boolean })[]>(page, '/deals')).filter((d) => d.is_late)
    expect(late.length).toBeGreaterThanOrEqual(5)
    await page.goto(`/deals?q=${encodeURIComponent(late[0].name)}`)
    await expect(row(page, late[0].name).getByText('Late', { exact: true })).toBeVisible()
    const onTime = (await apiGet<(Deal & { is_late: boolean })[]>(page, '/deals')).find((d) => !d.is_late && d.stage === 'new')!
    await page.goto(`/deals?q=${encodeURIComponent(onTime.name)}`)
    await expect(row(page, onTime.name).getByText('Late', { exact: true })).toHaveCount(0)
  })
})
