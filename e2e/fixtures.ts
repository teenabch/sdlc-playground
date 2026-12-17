// The base test every spec file uses. Before each test it resets the test database to the
// sample data (or the data named with test.use({ resetTo })). It fails a test on any console
// error or page error the test didn't name in advance, and on any request to a host outside
// this computer.

import { type APIRequestContext, test as base, expect } from '@playwright/test'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
export const API_URL = 'http://127.0.0.1:8766'

export type ResetTo = 'sample' | 'empty' | 'stress'

/** Resets the test database. The route exists only on the test server (ACCOUNTABLE_TEST=1). */
export async function resetData(request: APIRequestContext, data: ResetTo): Promise<void> {
  const reply = await request.post(`${API_URL}/api/test/reset`, { data: { data } })
  if (!reply.ok()) throw new Error(`Resetting the test database failed: ${reply.status()} ${await reply.text()}`)
}

type Guards = {
  /** What the database is reset to before the test. */
  resetTo: ResetTo
  /** Allows console errors matching the pattern, for tests that expect a failure (plan risk 11). */
  expectConsoleError: (pattern: RegExp) => void
}

type GuardState = { allowed: RegExp[]; errors: string[]; outside: string[] }

export const test = base.extend<Guards & { guardState: GuardState; resetBeforeTest: void }>({
  resetTo: ['sample', { option: true }],

  resetBeforeTest: [
    async ({ request, resetTo }, use) => {
      await resetData(request, resetTo)
      await use()
    },
    { auto: true },
  ],

  guardState: async ({}, use) => {
    await use({ allowed: [], errors: [], outside: [] })
  },

  context: async ({ context, guardState }, use) => {
    // Requests leaving the computer are refused and recorded (spec R9.5).
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.protocol.startsWith('http') && !LOCAL_HOSTS.has(url.hostname)) {
        guardState.outside.push(url.href)
        return route.abort('blockedbyclient')
      }
      return route.continue()
    })
    await use(context)
  },

  page: async ({ page, guardState }, use) => {
    page.on('console', (message) => {
      if (message.type() === 'error') guardState.errors.push(`console: ${message.text()}`)
    })
    page.on('pageerror', (error) => guardState.errors.push(`page error: ${error.message}`))

    await use(page)

    const unexpected = guardState.errors.filter((text) => !guardState.allowed.some((p) => p.test(text)))
    expect(guardState.outside, 'requests to hosts outside this computer').toEqual([])
    expect(unexpected, 'unexpected console errors').toEqual([])
  },

  expectConsoleError: async ({ guardState }, use) => {
    await use((pattern) => {
      guardState.allowed.push(pattern)
    })
  },
})

export { expect }
