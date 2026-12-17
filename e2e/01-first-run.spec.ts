import { expect, test } from './fixtures'
import { apiGet } from './helpers'

// Criterion 1, R9.2, R9.5: the app opens on the dashboard with sample data, every route renders
// inside the shell with no console errors, and the fonts come from the app itself.

const SECTIONS = [
  { path: '/', title: 'Dashboard', nav: 'Dashboard' },
  { path: '/organizations', title: 'Organizations', nav: 'Organizations' },
  { path: '/contacts', title: 'Contacts', nav: 'Contacts' },
  { path: '/deals', title: 'Deals', nav: 'Deals' },
  { path: '/pipeline', title: 'Pipeline', nav: 'Pipeline' },
]

test('/ opens on the dashboard with the greeting, revenue above zero, and data in every chart and list', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard')
  await expect(page.getByText(/^Good (morning|afternoon|evening)\. Here's where sales stand\.$/)).toBeVisible()
  const revenue = page.getByRole('region', { name: 'Revenue won', exact: true })
  await expect(revenue.locator('.text-hero')).toHaveText(/^\$[1-9][\d,]*$/)
  // Each chart draws its marks, and each list has items, rather than an empty state.
  await expect(revenue.locator('.recharts-area path').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Deals won and lost' }).locator('.recharts-bar-rectangle path').first()).toBeAttached()
  await expect(page.getByRole('region', { name: 'Sales funnel' }).locator('.recharts-funnel-trapezoid path').first()).toBeAttached()
  await expect(page.getByRole('region', { name: 'Open pipeline' }).getByRole('link', { name: /^New: / })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Follow-ups due' }).getByRole('listitem').first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Recent activity entries' }).getByRole('listitem')).toHaveCount(10)
})

test('every section renders inside the shell, with its nav item current', async ({ page }) => {
  for (const section of SECTIONS) {
    await page.goto(section.path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(section.title)
    const nav = page.getByRole('navigation', { name: 'Sections' })
    await expect(nav.getByRole('link')).toHaveText(SECTIONS.map((s) => s.nav))
    await expect(nav.getByRole('link', { name: section.nav })).toHaveAttribute('aria-current', 'page')
  }
})

test('the nav moves between sections, and back and forward work', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Sections' })
  await nav.getByRole('link', { name: 'Contacts' }).click()
  await expect(page).toHaveURL(/\/contacts$/)
  await nav.getByRole('link', { name: 'Pipeline' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pipeline')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacts')
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pipeline')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pipeline')
})

test('record addresses render inside the shell', async ({ page }) => {
  // Ids are never reused, so after a reset the records' ids come from the API.
  for (const section of ['organizations', 'contacts', 'deals']) {
    const [first] = await apiGet<{ id: number; name: string }[]>(page, `/${section}`)
    await page.goto(`/${section}/${first.id}`)
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(first.name)
  }
})

test("an address that couldn't be a record says it no longer exists, without calling the API", async ({ page }) => {
  const calls: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) calls.push(request.url())
  })
  for (const [path, noun, back] of [
    ['/deals/abc', 'deal', 'Back to Deals'],
    ['/organizations/0', 'organization', 'Back to Organizations'],
    ['/contacts/1.5', 'contact', 'Back to Contacts'],
  ]) {
    await page.goto(path)
    await expect(page.getByText(`This ${noun} no longer exists.`)).toBeVisible()
    await expect(page.getByRole('link', { name: back })).toBeVisible()
  }
  expect(calls).toEqual([])
})

test('an unknown address says the page no longer exists, with a link to the dashboard', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page.getByText('This page no longer exists.')).toBeVisible()
  await page.getByRole('link', { name: 'Back to the dashboard' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard')
})

test('the three brand fonts load from the app itself', async ({ page }) => {
  const fontRequests: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fontRequests.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard')
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', ''))
  })
  expect(new Set(loaded)).toEqual(new Set(['Instrument Sans Variable', 'JetBrains Mono Variable', 'Instrument Serif']))
  expect(fontRequests.length).toBeGreaterThan(0)
  for (const url of fontRequests) expect(new URL(url).host).toBe('localhost:5174')
})
