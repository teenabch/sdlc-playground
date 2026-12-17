// Criteria 1 and 2, R9.3, R9.5, R11.1: starting and stopping the app as a person does, with
// npm run dev's own script on ports 5175 and 8767 and a database of its own. The tests run in
// order on one copy's database: each start, stop and restart builds on the one before.

import { rmSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  OWN_API_PORT,
  OWN_WEB_PORT,
  dragCardOnto,
  portIsFree,
  runDataOn,
  startOwnCopy,
  startOwnCopyUntilExit,
  type OwnCopy,
} from './helpers'

test.describe.configure({ mode: 'serial', timeout: 180_000 })

type Organization = { id: number; name: string }
type Board = { columns: { stage: string; deals: { id: number }[] }[] }

// Every proxy setting that npm, uv and Node read, pointed at a port nothing listens on.
const DEAD = 'http://127.0.0.1:9'
const DEAD_PROXY = {
  HTTP_PROXY: DEAD,
  HTTPS_PROXY: DEAD,
  ALL_PROXY: DEAD,
  http_proxy: DEAD,
  https_proxy: DEAD,
  all_proxy: DEAD,
  npm_config_proxy: DEAD,
  npm_config_https_proxy: DEAD,
}

const NOTE = 'Asked us to call back in January.'

let copy: OwnCopy | undefined
let dbPath = ''
let moved = 0
let qualifiedAfter: number[] = []

async function stopCopy(): Promise<number | null> {
  const code = await copy!.stop()
  copy = undefined
  return code
}

async function ownGet<T>(page: Page, route: string): Promise<T> {
  const reply = await page.request.get(`http://127.0.0.1:${OWN_API_PORT}/api${route}`)
  if (!reply.ok()) throw new Error(`GET ${route} failed: ${reply.status()}`)
  return (await reply.json()) as T
}

const qualifiedIds = (board: Board) => board.columns.find((c) => c.stage === 'qualified')!.deals.map((d) => d.id)
const column = (page: Page, label: string) => page.getByRole('region', { name: `${label} column` })

async function expectDashboardWithData(page: Page) {
  await page.goto(`http://localhost:${OWN_WEB_PORT}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard')
  await expect(page.getByRole('region', { name: 'Revenue won', exact: true }).locator('.text-hero')).toHaveText(/^\$[1-9][\d,]*$/)
  await expect(page.getByRole('list', { name: 'Recent activity entries' }).getByRole('listitem')).toHaveCount(10)
}

test.afterAll(async () => {
  await copy?.stop()
  if (dbPath) rmSync(path.dirname(dbPath), { recursive: true, force: true })
})

test('npm run dev prints the address, and the app opens on the dashboard with the sample data', async ({ page }) => {
  expect(await portIsFree(OWN_WEB_PORT), `port ${OWN_WEB_PORT} is free before the test`).toBe(true)
  expect(await portIsFree(OWN_API_PORT), `port ${OWN_API_PORT} is free before the test`).toBe(true)
  copy = await startOwnCopy()
  dbPath = copy.dbPath
  expect(copy.output()).toContain(`Accountable is running at http://localhost:${OWN_WEB_PORT}`)
  expect(copy.output()).toContain('Press Ctrl+C to stop.')
  await expectDashboardWithData(page)
})

test('a second start while it runs stops with the port message, and the first keeps working', async ({ page }) => {
  const second = await startOwnCopyUntilExit()
  expect(second.code).toBe(1)
  expect(second.output).toContain(`Port ${OWN_WEB_PORT} is in use. Is Accountable already running?`)
  await expectDashboardWithData(page)
})

test("a change, and a card's place on the board, survive Ctrl+C and a restart", async ({ page }) => {
  const [organization] = await ownGet<Organization[]>(page, '/organizations')
  await page.goto(`${copy!.url}/organizations/${organization.id}`)
  await page.getByRole('button', { name: 'Edit organization' }).click()
  await page.getByRole('dialog', { name: 'Edit organization' }).getByLabel('Notes').fill(NOTE)
  await page.getByRole('dialog').getByRole('button', { name: 'Save organization' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  // The first New card goes below the second Qualified card.
  const before = await ownGet<Board>(page, '/pipeline')
  moved = before.columns.find((c) => c.stage === 'new')!.deals[0].id
  const qualified = qualifiedIds(before)
  qualifiedAfter = [qualified[0], qualified[1], moved, ...qualified.slice(2)]
  await page.goto(`${copy!.url}/pipeline`)
  const target = column(page, 'Qualified').locator(`[data-deal-id="${qualified[1]}"]`)
  await expect(target).toBeVisible()
  await dragCardOnto(page, page.locator(`[data-deal-id="${moved}"]`), target, 'bottom')
  await expect.poll(async () => qualifiedIds(await ownGet<Board>(page, '/pipeline'))).toEqual(qualifiedAfter)

  // Leave the app before stopping it: an open page would keep trying to reach it (the next test covers that).
  await page.goto('about:blank')
  expect(await stopCopy()).toBe(0)
  copy = await startOwnCopy({ dbPath })

  await page.goto(`${copy.url}/organizations/${organization.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(organization.name)
  await expect(page.getByText(NOTE)).toBeVisible()
  await page.goto(`${copy.url}/pipeline`)
  await expect(column(page, 'Qualified').locator(`[data-deal-id="${moved}"]`)).toBeVisible()
  const shown = await column(page, 'Qualified')
    .locator('[data-deal-id]')
    .evaluateAll((nodes) => nodes.map((n) => Number((n as HTMLElement).dataset.dealId)))
  expect(shown).toEqual(qualifiedAfter)
})

test('stopping the app while the page is open shows the connection banner, and Ctrl+C leaves both ports free', async ({ page, expectConsoleError }) => {
  // Each read the page makes after the stop fails to connect, and Chrome logs it.
  expectConsoleError(/Failed to load resource: net::ERR_CONNECTION_REFUSED/)
  await expectDashboardWithData(page)
  await expect(page.getByText("Can't reach Accountable. Check that it's still running.")).toHaveCount(0)

  expect(await stopCopy()).toBe(0)
  expect(await portIsFree(OWN_WEB_PORT), `port ${OWN_WEB_PORT} is free after Ctrl+C`).toBe(true)
  expect(await portIsFree(OWN_API_PORT), `port ${OWN_API_PORT} is free after Ctrl+C`).toBe(true)

  // Choosing another range makes the page read again.
  await page.getByRole('group', { name: 'Range' }).getByRole('button', { name: '3 months' }).click()
  await expect(page.getByText("Can't reach Accountable. Check that it's still running.")).toBeVisible()
})

test('an emptied database stays empty after a restart', async ({ page }) => {
  const emptied = await runDataOn(dbPath, 'empty', ['--yes'])
  expect(emptied.code, emptied.stderr).toBe(0)
  copy = await startOwnCopy({ dbPath })
  for (const route of ['/organizations', '/contacts', '/deals']) {
    expect(await ownGet<unknown[]>(page, route), route).toEqual([])
  }
  await page.goto(`${copy.url}/organizations`)
  await expect(page.getByText('No organizations yet. Add the first one.')).toBeVisible()
  await page.goto(copy.url)
  await expect(page.getByRole('region', { name: 'Revenue won', exact: true }).locator('.text-hero')).toHaveText('$0')
  expect(await stopCopy()).toBe(0)
})

test('a start with every proxy setting pointed at a dead port works, and loads nothing from outside the computer', async ({ page }) => {
  const seeded = await runDataOn(dbPath, 'seed', ['--yes'])
  expect(seeded.code, seeded.stderr).toBe(0)
  copy = await startOwnCopy({ dbPath, env: DEAD_PROXY })
  // Nothing needed installing, so nothing tried the network.
  expect(copy.output()).not.toContain('Installing the packages')
  expect(copy.output()).not.toContain('npm install failed')

  // The fixture fails the test on any request to a host outside this computer.
  await expectDashboardWithData(page)
  for (const [route, title] of [
    ['/organizations', 'Organizations'],
    ['/contacts', 'Contacts'],
    ['/deals', 'Deals'],
    ['/pipeline', 'Pipeline'],
  ]) {
    await page.goto(`${copy.url}${route}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  }
  await expect(column(page, 'New').locator('[data-deal-id]').first()).toBeVisible()
  expect(await stopCopy()).toBe(0)
})
