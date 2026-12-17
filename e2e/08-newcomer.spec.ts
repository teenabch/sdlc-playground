// Criterion 8: someone new, with only the sample data, can answer each of five questions within
// two clicks of the dashboard. Every click is counted, and each answer is checked on screen.

import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { apiGet } from './helpers'

/** Clicks, counting each one, from a fresh dashboard. */
async function fromDashboard(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Sales funnel' })).toBeVisible()
  let clicks = 0
  return {
    click: async (target: Locator) => {
      clicks++
      await target.click()
    },
    clicks: () => clicks,
  }
}

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name })

test('which companies we deal with', async ({ page }) => {
  const organizations = await apiGet<{ name: string }[]>(page, '/organizations')
  const run = await fromDashboard(page)
  await run.click(nav(page, 'Organizations'))
  await expect(page.getByRole('row').filter({ hasText: organizations[0].name }).first()).toBeVisible()
  expect(run.clicks()).toBeLessThanOrEqual(2)
})

test('who our contacts are', async ({ page }) => {
  const run = await fromDashboard(page)
  await run.click(nav(page, 'Contacts'))
  await expect(page.getByRole('group', { name: 'Status' })).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(25)
  expect(run.clicks()).toBeLessThanOrEqual(2)
})

test("what's in the pipeline", async ({ page }) => {
  const run = await fromDashboard(page)
  // The stage band on the dashboard opens the board.
  await run.click(page.getByRole('region', { name: 'Open pipeline' }).getByRole('link', { name: /^New: / }))
  await expect(page.getByRole('region', { name: 'Negotiation column' }).locator('[data-deal-id]').first()).toBeVisible()
  expect(run.clicks()).toBeLessThanOrEqual(2)
})

test('what happened last with a customer', async ({ page }) => {
  const run = await fromDashboard(page)
  const latest = page.getByRole('list', { name: 'Recent activity entries' }).getByRole('listitem').first()
  const description = (await latest.innerText()).split('\n')[0]
  await run.click(latest.getByRole('link'))
  // The record's timeline leads with what happened.
  await expect(page.getByRole('list', { name: 'Timeline entries' }).getByRole('listitem').first()).toContainText(description)
  expect(run.clicks()).toBeLessThanOrEqual(2)
})

test('what needs doing next', async ({ page }) => {
  const run = await fromDashboard(page)
  const next = page.getByRole('list', { name: 'Follow-ups due' }).getByRole('listitem').first()
  const description = await next.locator('.truncate').first().innerText()
  await run.click(next.getByRole('link'))
  await expect(page.getByRole('list', { name: 'Timeline entries' }).getByRole('listitem').filter({ hasText: description })).toBeVisible()
  expect(run.clicks()).toBeLessThanOrEqual(2)
})
