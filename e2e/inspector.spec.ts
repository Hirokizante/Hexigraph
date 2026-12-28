import { expect, test } from '@playwright/test'

test('the shared manifest opens a working panel and resettable Bandit demo', async ({ request, page, baseURL }) => {
  const response = await request.get('manifest.json', { headers: { Origin: 'https://www.owlbear.rodeo' } })
  expect(response.headers()['content-type']).toContain('application/json')
  expect(['*', 'https://www.owlbear.rodeo']).toContain(response.headers()['access-control-allow-origin'])
  const manifest = await response.json()
  for (const icon of [manifest.icon, manifest.action.icon]) {
    const asset = await request.get(new URL(icon, response.url()).href)
    expect(asset.headers()['content-type']).toContain('image/svg+xml')
  }
  const panel = new URL(manifest.action.popover, response.url()).href
  expect(panel).toBe(baseURL)
  const loaded = new Set<string>()
  page.on('response', asset => {
    if (asset.ok() && asset.url().startsWith(panel)) loaded.add(asset.request().resourceType())
  })
  await page.goto(panel)
  await expect(page.getByRole('heading', { name: 'Bandit 4' })).toBeVisible()
  await expect(page.locator('header img')).not.toHaveJSProperty('naturalWidth', 0)
  await page.evaluate(() => document.fonts.ready)
  for (const resource of ['document', 'script', 'stylesheet', 'image', 'font']) {
    expect(loaded).toContain(resource)
  }
  await expect(page.locator('output')).toContainText('25/30 HP')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('25 / 30')).toBeVisible()
  await page.getByText('Undo').click()
  await expect(page.getByText('7 / 30')).toBeVisible()
  await page.getByText('Apply damage').click()
  await page.getByText('Reset').click()
  await expect(page.getByText('7 / 30')).toBeVisible()
})
