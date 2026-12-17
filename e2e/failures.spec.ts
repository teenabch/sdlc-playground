// R11: when things go wrong. Each failure is made with page.route, and each test names the
// console error it expects, so any other error still fails it (plan risk 11).

import { expect, test } from './fixtures'
import { apiGet } from './helpers'

const FAILED_500 = /Failed to load resource: the server responded with a status of 500/
const FAILED_502 = /Failed to load resource: the server responded with a status of 502/
const isGet = (method: string) => method === 'GET'

test("when the backend can't be reached, the app says so, and recovers when it's back", async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_502)
  await page.route('**/api/**', (route) => route.fulfill({ status: 502, headers: { 'X-Accountable-Unreachable': '1' }, body: '' }))
  await page.goto('/organizations')
  await expect(page.getByRole('alert').filter({ hasText: "Can't reach Accountable. Check that it's still running." })).toBeVisible()
  // Never a blank screen: the shell and the page's own message are there.
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible()
  await expect(page.getByText("Couldn't load this.")).toBeVisible()

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // The app keeps trying, so the banner goes by itself.
  await expect(page.getByText("Can't reach Accountable. Check that it's still running.")).toBeHidden({ timeout: 10_000 })
  await expect(page.getByRole('table')).toBeVisible()
})

test('a plain server error is not "unreachable"', async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  await page.route('**/api/organizations', (route) => route.fulfill({ status: 500, body: 'boom' }))
  await page.goto('/organizations')
  await expect(page.getByText("Couldn't load this.")).toBeVisible()
  await expect(page.getByText("Can't reach Accountable.")).toHaveCount(0)
})

test('a failed dashboard read says so, and Try again works afterwards', async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  await page.route('**/api/dashboard?*', (route) => route.fulfill({ status: 500, body: 'boom' }))
  await page.goto('/')
  await expect(page.getByText("Couldn't load this.")).toBeVisible()
  // No figures shown as if they were real.
  await expect(page.getByRole('region', { name: 'Revenue won', exact: true })).toHaveCount(0)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('region', { name: 'Revenue won', exact: true })).toBeVisible()
})

test('a failed refresh keeps the old rows, with the stale note', async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  const deal = (await apiGet<{ id: number; name: string }[]>(page, '/deals'))[0]
  await page.goto(`/deals?q=${encodeURIComponent(deal.name)}`)
  await expect(page.getByRole('row').filter({ hasText: deal.name })).toBeVisible()
  // Reads of the list now fail; saving still works.
  await page.route('**/api/deals', (route) => (isGet(route.request().method()) ? route.fulfill({ status: 500, body: 'boom' }) : route.continue()))
  await page.getByRole('button', { name: `Edit ${deal.name}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit deal' })
  await dialog.getByLabel(/^Value/).fill('12345')
  await dialog.getByRole('button', { name: 'Save deal' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("Couldn't refresh this, so it may be out of date.")).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: deal.name })).toBeVisible()
})

test('a double-clicked Save sends one request', async ({ page }) => {
  let posts = 0
  await page.route('**/api/organizations', async (route) => {
    if (route.request().method() === 'POST') {
      posts++
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    await route.continue()
  })
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add organization' })
  await dialog.getByLabel(/^Name/).fill('Twice Clicked Ltd')
  await dialog.getByRole('button', { name: 'Save organization' }).dblclick()
  await expect(dialog).toBeHidden()
  expect(posts).toBe(1)
  const named = (await apiGet<{ name: string }[]>(page, '/organizations')).filter((o) => o.name === 'Twice Clicked Ltd')
  expect(named).toHaveLength(1)
})

test('a failed save keeps the dialog open, with what was typed and a message', async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  await page.route('**/api/organizations', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, body: 'boom' }) : route.continue()))
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add organization' })
  await dialog.getByLabel(/^Name/).fill('Kept Typing Co')
  await dialog.getByRole('button', { name: 'Save organization' }).click()
  await expect(dialog.getByText("Couldn't save this. Check that Accountable is still running, then try again.")).toBeVisible()
  await expect(dialog.getByLabel(/^Name/)).toHaveValue('Kept Typing Co')
  await expect(dialog.getByRole('button', { name: 'Save organization' })).toBeEnabled()
})

test("a form whose pickers can't load closes, and says so", async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  await page.route('**/api/organizations', (route) => route.fulfill({ status: 500, body: 'boom' }))
  await page.goto('/contacts')
  await expect(page.getByRole('table')).toBeVisible()
  await page.getByRole('button', { name: 'Add contact' }).first().click()
  await expect(page.getByText("Couldn't load the organizations this form needs, so it was closed. Try again.")).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Add contact' })).toBeHidden()
})

test('a refused follow-up tick rolls back, with a message', async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  await page.route('**/api/activities/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 500, body: 'boom' }) : route.continue()))
  await page.goto('/')
  const item = page.getByRole('list', { name: 'Follow-ups due' }).getByRole('listitem').first()
  const description = await item.locator('.truncate').first().innerText()
  await item.getByRole('checkbox').click()
  await expect(page.getByText(`Couldn't mark “${description}” as done, so it's back on the list. Try again.`)).toBeVisible()
  await expect(item.getByRole('checkbox')).not.toBeChecked()
  await expect(item).toContainText(description)
})

test("a delete whose counts can't be read is blocked", async ({ page, expectConsoleError }) => {
  expectConsoleError(FAILED_500)
  const org = (await apiGet<{ name: string }[]>(page, '/organizations'))[0]
  await page.route('**/delete-impact', (route) => route.fulfill({ status: 500, body: 'boom' }))
  await page.goto('/organizations')
  await page.getByRole('button', { name: `Delete ${org.name}` }).click()
  const dialog = page.getByRole('dialog', { name: `Delete ${org.name}?` })
  await expect(dialog).toContainText("Couldn't check what deleting this would change, so it can't be deleted right now.")
  await expect(dialog.getByRole('button', { name: `Delete ${org.name}` })).toHaveCount(0)
})
