import { expect, test } from '@playwright/test'
import { next, planAndPlace } from './create'

test('a half-finished event survives a reload, and dishes are edited on the menu card', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await planAndPlace(page, 'Lunch', 'Test Kitchen (browser test)')
  await page.getByLabel('Your name').fill('Meera')
  for (let i = 0; i < 4; i++) await next(page) // names, budget for each person, total, menu
  const box = page.getByLabel('Type or paste dishes')
  await box.fill('Paneer curry 220 veg\nHouse special 300')
  await page.getByRole('button', { name: 'Create the event' }).click() // refused: the dishes are not added yet
  await expect(page.getByRole('heading', { name: 'What is on the menu?' })).toBeVisible()
  await page.getByRole('button', { name: 'Add these dishes' }).click()
  await expect(page.getByText('1 still needs a price or a diet.')).toBeVisible()

  await page.reload() // what a phone does after the organiser visits another app
  await expect(page.locator('.facts')).toContainText('Lunch')
  await expect(page.getByLabel('Dish', { exact: true })).toHaveValue('House special')
  await page.getByRole('button', { name: 'Done' }).click() // refused: no diet yet
  await page.getByLabel('Diet').selectOption('jain')
  await page.getByRole('button', { name: 'Done' }).click()
  const dish = page.getByRole('button', { name: /House special.*Jain/ })
  await expect(dish).toBeFocused()
  await page.screenshot({ path: 'test-results/screens/menu-card-360.png', fullPage: true })

  await dish.click()
  await expect(page.getByLabel('Dish', { exact: true })).toBeFocused()
  await page.getByLabel('Price').fill('310')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: /House special.*₹310/ })).toBeVisible()
  await page.getByRole('button', { name: 'Create the event' }).click()
  await expect(page.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Lunch.*%2Fanswer$/)

  await page.goto('/new') // a finished event is not offered again
  await expect(page.getByLabel('What is it?')).toHaveValue('')
})

test('a menu read from a link is checked, then offered to the next event at that restaurant', async ({ page }) => {
  test.skip(!!process.env.SITE_URL, 'Uses the local stand-in for Gemini, so it would put invented dishes in the live menus table')
  const place = `Link Test Kitchen ${Date.now()}` // its own restaurant, so other tests never see its menu
  await planAndPlace(page, 'Lunch', place)
  await page.getByLabel('Your name').fill('Meera')
  for (let i = 0; i < 4; i++) await next(page)
  await expect(page.getByText('A menu for this restaurant is saved')).toHaveCount(0)
  await page.getByLabel('Or read the menu from a link').fill('https://www.zomato.com/x/menu')
  await page.getByRole('button', { name: 'Read the menu' }).click()
  await expect(page.getByText('Zomato and Swiggy do not allow')).toBeVisible()
  await page.getByLabel('Or read the menu from a link').fill('https://example.com/menu')
  await page.getByRole('button', { name: 'Read the menu' }).click()
  // The local server's stand-in for Gemini gives 3 invented dishes; one has no diet, so it waits for the organiser.
  await expect(page.getByText('Gemini read example.com and found 3 dishes. 1 still needs a price or a diet.')).toBeVisible()
  await expect(page.getByText('Check each price and diet against example.com')).toBeVisible()

  await page.goto('/new') // the unfinished draft opens where it was left
  await page.getByRole('button', { name: 'Start a new event instead' }).click()
  await planAndPlace(page, 'Dinner', place)
  await page.getByLabel('Your name').fill('Asha')
  for (let i = 0; i < 4; i++) await next(page)
  await expect(page.locator('.saved-menu')).toContainText('3 dishes, read from example.com')
  await page.getByRole('button', { name: 'Use the saved menu' }).click()
  await expect(page.getByText('Added the saved menu with 3 dishes.')).toBeVisible()

  // A photo or screenshot of a menu goes the same way. This 1 pixel image stands in for one.
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
  await page.locator('.menu-photo input').setInputFiles({ name: 'menu.png', mimeType: 'image/png', buffer: pixel })
  await expect(page.getByText(/^Gemini read the photo and found 3 dishes/)).toBeVisible()
})
