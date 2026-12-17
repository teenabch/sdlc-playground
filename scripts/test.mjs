// npm test: sets up if needed, then runs the type check, Vitest, pytest and Playwright.
// Every layer runs even when one fails, and the exit code is 1 if any failed.
//
// npm test -- pytest playwright   runs only the layers named.
// npm test -- --coverage          also fails Vitest or pytest below 80% unit test coverage.
// Anything after a second --, as in npm test -- playwright -- e2e/01-first-run.spec.ts,
// is passed to each layer run.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { exitOnSetupError, repoRoot, runSetup, spawnTool } from './setup.mjs'

const LAYERS = ['typecheck', 'vitest', 'pytest', 'playwright']

const argv = process.argv.slice(2)
const split = argv.indexOf('--')
const options = split === -1 ? argv : argv.slice(0, split)
const coverage = options.includes('--coverage')
const chosen = options.filter((arg) => arg !== '--coverage')
const passThrough = split === -1 ? [] : argv.slice(split + 1)
const unknown = chosen.filter((name) => !LAYERS.includes(name))
if (unknown.length) {
  console.error(`Unknown test layer: ${unknown.join(', ')}. The layers are ${LAYERS.join(', ')}.`)
  process.exit(1)
}
const layers = chosen.length ? LAYERS.filter((name) => chosen.includes(name)) : LAYERS

function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawnTool(cmd, args, { env })
    child.on('exit', (code) => resolve(code === 0))
    child.on('error', () => resolve(false))
  })
}

async function chromeLaunches() {
  try {
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch({ channel: 'chrome' })
    await browser.close()
    return true
  } catch {
    return false
  }
}

async function main() {
  runSetup()

  // One test database path, picked once here and passed down, so the servers and the
  // resets in every Playwright worker use the same file (plan risk 1).
  const tempDir = mkdtempSync(path.join(tmpdir(), 'accountable-test-'))
  const e2eEnv = { ACCOUNTABLE_E2E_DB: path.join(tempDir, 'accountable.e2e.db') }

  const steps = {
    typecheck: async () =>
      (await run('npx', ['tsc', '-p', 'frontend/tsconfig.json', '--noEmit'])) &&
      (await run('npx', ['tsc', '-p', 'e2e/tsconfig.json', '--noEmit'])),
    // A US time zone, to catch dates read as UTC (plan risk 10).
    vitest: () =>
      run('npx', ['vitest', 'run', ...(coverage ? ['--coverage'] : []), ...passThrough], {
        TZ: 'America/Los_Angeles',
      }),
    pytest: () => run('uv', ['run', '--no-sync', 'pytest', ...(coverage ? ['--cov'] : []), ...passThrough]),
    playwright: async () => {
      if (!(await chromeLaunches())) {
        console.error('Google Chrome is needed for the end-to-end tests. Install it from https://www.google.com/chrome/, then run npm test again.')
        return false
      }
      return run('npx', ['playwright', 'test', ...passThrough], e2eEnv)
    },
  }

  const results = []
  try {
    for (const name of layers) {
      console.log(`\n=== ${name} ===\n`)
      results.push([name, await steps[name]()])
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }

  console.log('')
  for (const [name, passed] of results) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`)
  process.exitCode = results.every(([, passed]) => passed) ? 0 : 1
}

main().catch(exitOnSetupError)
