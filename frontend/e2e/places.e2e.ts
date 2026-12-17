import { expect, test } from '@playwright/test'
import { planAndPlace } from './create'

// Locally this finds marked sample places. Against a deployed site it makes one real, paid search.
test('the organiser finds a restaurant and picks it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await planAndPlace(page, 'Lunch', 'x')
  await page.goBack() // to the place question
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
  await planAndPlace(page, 'Lunch', 'x')
  await page.goBack() // to the place question
  await page.getByLabel('Place').fill('Corner Kitchen')
  await page.getByRole('button', { name: 'Find' }).click()
  await expect(page.getByText('No connection.')).toBeVisible()
  await expect(page.getByLabel('Place')).toHaveValue('Corner Kitchen')
})

test('a day is needed, works from the keyboard, and survives going back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/new')
  await page.getByRole('button', { name: 'Team lunch' }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Pick a day first.')).toBeVisible()
  await page.locator('[data-day][tabindex="0"]').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const day = page.locator('[data-day][aria-pressed=true]')
  await expect(day).toBeFocused()
  const picked = await day.getAttribute('data-day')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Dinner', exact: true }).last().click()
  await page.getByRole('button', { name: '15 minutes later' }).click()
  await expect(page.locator('.facts')).toContainText('8:15 pm')
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
  await page.screenshot({ path: 'test-results/screens/create-when-360.png', fullPage: true })
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.goBack() // the phone's back button
  await expect(page.getByRole('button', { name: '15 minutes later' })).toBeVisible()
  await page.goBack()
  await expect(day).toHaveAttribute('data-day', picked!)
  await page.goBack()
  await expect(page.getByLabel('What is it?')).toHaveValue('Team lunch')
})
