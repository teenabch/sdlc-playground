// R12, D12: only this computer can reach the app, and other websites open in the same browser
// can't read or change its data. Checked against the running test servers, through Vite and
// straight to the API.

import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { API_URL, expect, test } from './fixtures'
import { e2eDbPath, repoRoot } from './helpers'

const WEB_URL = 'http://localhost:5174'

test('Vite refuses /@fs/ requests for the database and for pyproject.toml', async ({ request }) => {
  for (const file of [e2eDbPath(), path.join(repoRoot, 'pyproject.toml')]) {
    const reply = await request.get(`${WEB_URL}/@fs${file}`)
    expect(reply.status(), file).toBe(403)
    expect(await reply.text()).not.toContain('[project]')
  }
})

test('a foreign Origin gets no CORS header from Vite or from the API', async ({ request }) => {
  const headers = { Origin: 'http://evil.example' }
  for (const url of [`${WEB_URL}/api/organizations`, `${API_URL}/api/organizations`, `${WEB_URL}/src/main.tsx`]) {
    const reply = await request.get(url, { headers })
    expect(reply.headers()['access-control-allow-origin'], url).toBeUndefined()
    // A preflight from another site is not approved either.
    const preflight = await request.fetch(url, { method: 'OPTIONS', headers: { ...headers, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } })
    expect(preflight.headers()['access-control-allow-origin'], `${url} preflight`).toBeUndefined()
  }
})

test('a body that is not JSON is refused, through Vite and straight to the API', async ({ request }) => {
  for (const url of [`${WEB_URL}/api/organizations`, `${API_URL}/api/organizations`]) {
    // A plain form post is what another website could send without asking first.
    const reply = await request.post(url, { headers: { 'Content-Type': 'text/plain' }, data: '{"name":"Sneaky Ltd"}' })
    expect(reply.status(), url).toBe(415)
  }
  const names = ((await (await request.get(`${API_URL}/api/organizations`)).json()) as { name: string }[]).map((o) => o.name)
  expect(names).not.toContain('Sneaky Ltd')
})

test('a request with a foreign Host is refused', async ({ request }) => {
  const reply = await request.get(`${API_URL}/api/organizations`, { headers: { Host: 'evil.example' } })
  expect(reply.status()).toBe(400)
})

test("the API and Vite don't answer on the computer's other network addresses", async ({ request }) => {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && !a.internal && a.family === 'IPv4')
    .map((a) => a!.address)
  test.skip(addresses.length === 0, 'This computer has no network address besides loopback.')
  for (const address of addresses) {
    for (const port of [8766, 5174]) {
      const answered = await request
        .get(`http://${address}:${port}/api/meta`, { timeout: 2000 })
        .then(() => true)
        .catch(() => false)
      expect(answered, `${address}:${port} answered`).toBe(false)
    }
  }
})

test("a javascript: website can't be saved", async ({ page }) => {
  await page.goto('/organizations')
  await page.getByRole('button', { name: 'Add organization' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add organization' })
  await dialog.getByLabel(/^Name/).fill('Script Kiddie Co')
  await dialog.getByLabel(/^Website/).fill('javascript:alert(1)')
  await dialog.getByRole('button', { name: 'Save organization' }).click()
  await expect(dialog.getByText('Enter a website address starting with http:// or https://.')).toBeVisible()
  await expect(dialog).toBeVisible()
  const reply = await page.request.post(`${API_URL}/api/organizations`, { data: { name: 'Script Kiddie Co', website: 'javascript:alert(1)' } })
  expect(reply.status()).toBe(422)
})
