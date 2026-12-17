// Criterion 2 and R9.4: npm run empty and npm run seed, while the app runs.

import { expect, test } from './fixtures'
import { apiGet, runData } from './helpers'

const SECTIONS = [
  { path: '/organizations', empty: 'No organizations yet. Add the first one.', add: 'Add organization' },
  { path: '/contacts', empty: 'No contacts yet. Add the first one.', add: 'Add contact' },
  { path: '/deals', empty: 'No deals yet. Add the first one.', add: 'Add deal' },
]

test('empty, then seed, while the app runs', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/organizations')
  await expect(page.locator('tbody tr')).toHaveCount(16)

  const emptied = await runData('empty', ['--yes'])
  expect(emptied.code, emptied.stderr).toBe(0)
  for (const section of SECTIONS) {
    await page.goto(section.path)
    await expect(page.getByText(section.empty)).toBeVisible()
  }

  // The first record can be added.
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).last().click()
  await page.getByRole('dialog').getByLabel(/^Name/).fill('Our first customer')
  await page.getByRole('dialog').getByRole('button', { name: 'Save organization' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)

  const seeded = await runData('seed', ['--yes'])
  expect(seeded.code, seeded.stderr).toBe(0)
  await page.reload()
  await expect(page.locator('tbody tr')).toHaveCount(16)
  expect((await apiGet<unknown[]>(page, '/deals')).length).toBe(60)
})

test('without --yes and with no keyboard, it stops and changes nothing', async ({ page }) => {
  for (const command of ['seed', 'empty'] as const) {
    const result = await runData(command)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('Nothing was deleted')
  }
  expect((await apiGet<unknown[]>(page, '/organizations')).length).toBe(16)
})
