// R10.3, R6.10: after a reset to empty, every screen shows its designed empty state and invites
// the first record, nothing reads "NaN", "Infinity" or "undefined", and the first
// organization, contact and deal can be added.

import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { pick } from './helpers'

test.use({ resetTo: 'empty' })

async function noBadText(page: Page) {
  const text = await page.locator('body').innerText()
  for (const bad of ['NaN', 'Infinity', 'undefined', 'null']) expect(text, `the page shows "${bad}"`).not.toContain(bad)
}

test('every screen shows its empty state', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Revenue won', exact: true })).toContainText('$0')
  await expect(page.getByText('No deals won in the last 12 months yet.')).toBeVisible()
  await expect(page.getByText('No deals won or lost in this range yet.')).toBeVisible()
  await expect(page.getByText('No deals created in this range yet.')).toBeVisible()
  await expect(page.getByText('No follow-ups due.')).toBeVisible()
  await expect(page.getByText('Nothing has happened yet.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Open pipeline' }).getByRole('link', { name: 'Add one on the Pipeline' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Open pipeline' })).toContainText('0% of the open pipeline')
  await noBadText(page)

  for (const [path, message, button] of [
    ['/organizations', 'No organizations yet. Add the first one.', 'Add organization'],
    ['/contacts', 'No contacts yet. Add the first one.', 'Add contact'],
    ['/deals', 'No deals yet. Add the first one.', 'Add deal'],
  ]) {
    await page.goto(path)
    await expect(page.getByText(message)).toBeVisible()
    // The empty state has its own Add button, beside the page's.
    await expect(page.getByRole('button', { name: button })).toHaveCount(2)
    await noBadText(page)
  }

  await page.goto('/pipeline')
  await expect(page.getByText('No deals yet. Add the first one.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pipeline summary' })).toContainText('$0')
  await expect(page.getByRole('region', { name: 'Pipeline summary' })).toContainText('0 open deals')
  await noBadText(page)
})

test('the first organization, contact and deal can be added, and show everywhere', async ({ page }) => {
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).first().click()
  let dialog = page.getByRole('dialog', { name: 'Add organization' })
  await dialog.getByLabel(/^Name/).fill('First Light Bakery')
  await dialog.getByRole('button', { name: 'Save organization' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'First Light Bakery' })).toBeVisible()

  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Add contact' }).first().click()
  dialog = page.getByRole('dialog', { name: 'Add contact' })
  await dialog.getByLabel(/^Name/).fill('Rosa Baker')
  await pick(page, 'Organization', 'First Light Bakery')
  await dialog.getByRole('button', { name: 'Save contact' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Rosa Baker' })).toContainText('First Light Bakery')

  await page.goto('/pipeline')
  await page.getByRole('button', { name: 'Add deal at Qualified' }).click()
  dialog = page.getByRole('dialog', { name: 'Add deal at Qualified' })
  await dialog.getByLabel(/^Name/).fill('Wholesale bread order')
  await pick(page, 'Main contact', 'Rosa Baker')
  await dialog.getByLabel(/^Value/).fill('8000')
  await dialog.getByLabel(/close date/i).fill('2027-02-01')
  await dialog.getByRole('button', { name: 'Save deal' }).click()
  await expect(page.getByRole('region', { name: 'Qualified column' })).toContainText('Wholesale bread order')
  await expect(page.getByText('No deals yet. Add the first one.')).toHaveCount(0)

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Open pipeline' })).toContainText('$8,000')
  await expect(page.getByRole('region', { name: 'Sales funnel' })).toContainText('$8,000')
  await noBadText(page)
})
