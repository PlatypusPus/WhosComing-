import { expect, test } from '@playwright/test'

// Locally this finds marked sample places. Against a deployed site it makes one real, paid search.
test('the organiser finds a restaurant and picks it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/new')
  const place = page.getByLabel('Place')
  await place.fill('Meghana Foods Koramangala')
  await place.press('Enter')
  const first = page.locator('.found button').first()
  const name = (await first.locator('b').textContent())!
  await expect(page.getByRole('link', { name: 'Data sources' })).toBeVisible()
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(extra).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/screens/places-360.png' })
  await first.click()
  await expect(place).toHaveValue(new RegExp(`^${name}`))
  await expect(place).toBeFocused()
  await expect(page.locator('.found')).toHaveCount(0)
})

test('a failed search keeps what was typed', async ({ page }) => {
  await page.route('**/places', (route) => route.abort())
  await page.goto('/new')
  await page.getByLabel('Place').fill('Corner Kitchen')
  await page.getByRole('button', { name: 'Find' }).click()
  await expect(page.getByText('No connection.')).toBeVisible()
  await expect(page.getByLabel('Place')).toHaveValue('Corner Kitchen')
})
