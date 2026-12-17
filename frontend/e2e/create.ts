import { expect, type Locator, type Page } from '@playwright/test'

export const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click()

/** The guest page asks one question a screen. Presses Next, or Back, until the target shows. */
export async function moveTo(page: Page, target: Locator, button: 'Next' | 'Back' = 'Next') {
  await expect(async () => {
    if (!(await target.isVisible())) await page.getByRole('button', { name: button, exact: true }).click()
    await expect(target).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 10_000 })
}

/** Answers the first two questions. Uses next month, so the day is never in the past. */
export async function planAndPlace(page: Page, title: string, place: string) {
  await page.goto('/new')
  await page.getByLabel('What is it?').fill(title)
  await next(page)
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('button', { name: /\b15 \w+ \d{4}/ }).click()
  await next(page)
  await next(page) // keeps the lunch time
  await page.getByLabel('Place').fill(place)
  await next(page)
}
