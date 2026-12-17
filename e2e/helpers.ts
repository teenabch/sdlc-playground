// Helpers shared by the end-to-end specs.

import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'

export const repoRoot = path.resolve(import.meta.dirname, '..')

export function e2eDbPath(): string {
  const db = process.env.ACCOUNTABLE_E2E_DB
  if (!db) throw new Error('ACCOUNTABLE_E2E_DB is not set. Run the end-to-end tests with npm test.')
  return db
}

/** Drags with the mouse in 12 small steps, because dnd-kit needs to see the pointer travel. */
export async function dragCard(page: Page, from: Locator, to: Locator): Promise<void> {
  await from.scrollIntoViewIfNeeded()
  const start = await from.boundingBox()
  const end = await to.boundingBox()
  if (!start || !end) throw new Error('dragCard: the card or the target is not on screen.')
  const startX = start.x + start.width / 2
  const startY = start.y + start.height / 2
  const endX = end.x + end.width / 2
  const endY = end.y + end.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(startX + ((endX - startX) * step) / 12, startY + ((endY - startY) * step) / 12)
  }
  await page.mouse.up()
}

/**
 * Drags a card onto the top or bottom edge of another card, as a person would: it moves to
 * the target in 12 small steps, then follows the target as the slot opening moves it, and
 * drops just inside the edge where the target is drawn at that moment.
 */
export async function dragCardOnto(page: Page, from: Locator, target: Locator, edge: 'top' | 'bottom'): Promise<void> {
  await from.scrollIntoViewIfNeeded()
  const start = await from.boundingBox()
  if (!start) throw new Error('dragCardOnto: the card is not on screen.')
  const startX = start.x + start.width / 2
  const startY = start.y + start.height / 2
  const aim = async () => {
    const box = await target.boundingBox()
    if (!box) throw new Error('dragCardOnto: the target is not on screen.')
    return { x: box.x + box.width / 2, y: edge === 'top' ? box.y + 6 : box.y + box.height - 6 }
  }
  let to = await aim()
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  for (let step = 1; step <= 12; step++) await page.mouse.move(startX + ((to.x - startX) * step) / 12, startY + ((to.y - startY) * step) / 12)
  for (let settle = 0; settle < 3; settle++) {
    to = await aim()
    await page.mouse.move(to.x, to.y, { steps: 3 })
  }
  await page.mouse.up()
}

export type CommandResult = { code: number | null; stdout: string; stderr: string }

function runNode(script: string, args: string[], env: Record<string, string>, input?: string): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: repoRoot,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', reject)
    child.on('exit', (code) => resolve({ code, stdout, stderr }))
    if (input !== undefined) child.stdin.write(input)
    child.stdin.end()
  })
}

/** Runs npm run seed or npm run empty on the test database, never the real one. */
export function runData(command: 'seed' | 'empty', args: string[] = [], input?: string): Promise<CommandResult> {
  return runNode(path.join(repoRoot, 'scripts', 'data.mjs'), [command, ...args], { ACCOUNTABLE_DB_PATH: e2eDbPath() }, input)
}

export const OWN_WEB_PORT = 5175
export const OWN_API_PORT = 8767

export type OwnCopy = {
  url: string
  apiUrl: string
  dbPath: string
  output: () => string
  /** Sends Ctrl+C and waits for the app to stop. Gives the exit code. */
  stop: () => Promise<number | null>
  /** Removes the copy's database folder. */
  cleanUp: () => void
}

type OwnCopyOptions = { dbPath?: string; env?: Record<string, string>; timeoutMs?: number }

/** Runs scripts/dev.mjs on ports 5175 and 8767, in a process group of its own. */
function spawnOwnCopy(options: OwnCopyOptions) {
  const dir = options.dbPath ? path.dirname(options.dbPath) : mkdtempSync(path.join(tmpdir(), 'accountable-own-'))
  const dbPath = options.dbPath ?? path.join(dir, 'accountable.db')
  const windows = process.platform === 'win32'
  const child: ChildProcess = spawn(process.execPath, [path.join(repoRoot, 'scripts', 'dev.mjs')], {
    cwd: repoRoot,
    // Its own process group, so stop() can signal every process in it, as Ctrl+C in a terminal does.
    detached: !windows,
    env: {
      ...process.env,
      ACCOUNTABLE_WEB_PORT: String(OWN_WEB_PORT),
      ACCOUNTABLE_API_PORT: String(OWN_API_PORT),
      ACCOUNTABLE_DB_PATH: dbPath,
      ACCOUNTABLE_VITE_CACHE: path.join(repoRoot, 'node_modules', '.vite-own'),
      ...options.env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout?.on('data', (d) => (output += d))
  child.stderr?.on('data', (d) => (output += d))
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)))
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      if (windows) child.kill('SIGINT')
      else process.kill(-child.pid!, 'SIGINT')
    }
    return exited
  }
  return { dir, dbPath, output: () => output, exited, stop }
}

/**
 * Runs scripts/dev.mjs on ports 5175 and 8767 with a database of its own, for the tests
 * that stop and restart the app, and waits for it to print its address. Pass the dbPath of
 * an earlier copy to restart on it.
 */
export async function startOwnCopy(options: OwnCopyOptions = {}): Promise<OwnCopy> {
  const run = spawnOwnCopy(options)
  const started = await Promise.race([
    new Promise<boolean>((resolve) => {
      const check = () => (run.output().includes('Accountable is running at') ? resolve(true) : setTimeout(check, 100))
      check()
    }),
    run.exited.then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), options.timeoutMs ?? 120_000)),
  ])
  const copy: OwnCopy = {
    url: `http://localhost:${OWN_WEB_PORT}`,
    apiUrl: `http://127.0.0.1:${OWN_API_PORT}`,
    dbPath: run.dbPath,
    output: run.output,
    stop: run.stop,
    cleanUp: () => rmSync(run.dir, { recursive: true, force: true }),
  }
  if (!started) {
    await copy.stop()
    throw new Error(`The app's own copy did not start:\n${run.output()}`)
  }
  return copy
}

/** Runs a start that should stop by itself, such as one on a taken port, and gives its result. */
export async function startOwnCopyUntilExit(options: OwnCopyOptions = {}): Promise<{ code: number | null; output: string }> {
  const run = spawnOwnCopy(options)
  const code = await Promise.race([run.exited, new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), options.timeoutMs ?? 60_000))])
  if (code === 'timeout') {
    await run.stop()
    throw new Error(`The start didn't stop by itself:\n${run.output()}`)
  }
  if (!options.dbPath) rmSync(run.dir, { recursive: true, force: true })
  return { code, output: run.output() }
}

/** Runs npm run seed or npm run empty on a copy's database. */
export function runDataOn(dbPath: string, command: 'seed' | 'empty', args: string[] = []): Promise<CommandResult> {
  return runNode(path.join(repoRoot, 'scripts', 'data.mjs'), [command, ...args], { ACCOUNTABLE_DB_PATH: dbPath })
}

/** True when nothing is listening on the port, found by binding it for a moment. */
export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => server.close(() => resolve(true)))
  })
}

/** The table row holding this text. */
export function row(page: Page, text: string): Locator {
  return page.getByRole('row').filter({ hasText: text })
}

/**
 * The text of each body row's cell in this column, by heading. It waits for the rows, and,
 * given the sort a click just asked for, until the column shows it, so it never reads the
 * table before React has redrawn it.
 */
export async function columnText(page: Page, heading: string, sorted?: 'ascending' | 'descending'): Promise<string[]> {
  await page.locator('tbody tr').first().waitFor()
  if (sorted) await expect(page.getByRole('columnheader', { name: heading, exact: true })).toHaveAttribute('aria-sort', sorted)
  const headings = await page.getByRole('columnheader').allTextContents()
  const index = headings.findIndex((h) => h.trim() === heading)
  if (index === -1) throw new Error(`No column headed ${heading}. Headings: ${headings.join(', ')}`)
  return page.locator('tbody tr').evaluateAll((rows, i) => rows.map((r) => (r.children[i] as HTMLElement).innerText.trim()), index)
}

export const dollars = (text: string) => Number(text.replace(/[$,]/g, ''))

/** Chooses an option in a RecordPicker, typing to find it. */
export async function pick(page: Page, label: string | RegExp, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click()
  await page.getByPlaceholder(/^Search/).last().fill(option)
  await page.getByRole('option', { name: new RegExp(`^${option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first().click()
}

/** GET from the test API, outside the page. */
export async function apiGet<T>(page: Page, path: string): Promise<T> {
  const reply = await page.request.get(`http://127.0.0.1:8766/api${path}`)
  if (!reply.ok()) throw new Error(`GET ${path} failed: ${reply.status()}`)
  return (await reply.json()) as T
}
