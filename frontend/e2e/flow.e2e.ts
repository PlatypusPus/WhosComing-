import { expect, test, type Browser, type Page } from '@playwright/test'
import { moveTo, next, planAndPlace } from './create'

/** A separate browser session, as if on another person's phone. Fails the test on page errors. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } })
  const page = await context.newPage()
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  return { page, problems }
}

/** Saves the screen at phone and desktop width, and checks that nothing sticks out sideways. */
async function look(page: Page, name: string) {
  const before = page.viewportSize()!
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      await document.fonts.ready
      const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
      await Promise.allSettled(ending.map((a) => a.finished))
    })
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(extra, `${name} at ${width} pixels is too wide`).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/screens/${name}-${width}.png`, fullPage: true })
  }
  await page.setViewportSize(before)
}

const pick = (page: Page, text: string) => page.locator('label').filter({ hasText: text }).first().click()
const count = (page: Page) => page.locator('.count-number')
const guest = (page: Page, name: string) => page.locator('[data-pid]').filter({ hasText: name })

test('two guests answer, a condition is met, and the order is planned', async ({ browser }) => {
  const [organiser, asha, rahul] = await Promise.all([visitor(browser), visitor(browser), visitor(browser)])

  await planAndPlace(organiser.page, 'Saturday lunch', 'Test Kitchen (browser test)')
  await organiser.page.getByLabel('Your name').fill('Meera')
  await next(organiser.page)
  await organiser.page.getByLabel('Add names').fill('Asha, Rahul')
  await expect(organiser.page.getByText('3 invited, counting Meera')).toBeVisible()
  await look(organiser.page, 'create-guests')
  await next(organiser.page)
  // Sliding the amount for each person changes the total for all three.
  await organiser.page.getByRole('button', { name: '₹500' }).click()
  await look(organiser.page, 'create-budget')
  await next(organiser.page)
  await expect(organiser.page.getByLabel('Total budget')).toHaveValue('1500')
  await look(organiser.page, 'create-total')
  await next(organiser.page)
  await organiser.page.getByRole('button', { name: 'Use a sample menu' }).click()
  await look(organiser.page, 'create-menu')
  await organiser.page.getByRole('button', { name: 'Create the event' }).click()
  const link = (await organiser.page.locator('.invite-link').textContent())!
  await look(organiser.page, 'created')
  await organiser.page.getByRole('link', { name: 'Open the event' }).click()
  await expect(count(organiser.page)).toHaveText('0')
  // Nobody has replied yet: the reminder names the guests, not the organiser, and the lunch can go in a calendar.
  const remind = organiser.page.getByRole('link', { name: 'Remind the 2 who have not replied' })
  expect(decodeURIComponent((await remind.getAttribute('href'))!)).toContain('hear from Asha and Rahul')
  expect(decodeURIComponent((await organiser.page.getByRole('link', { name: 'Add to calendar' }).getAttribute('href'))!)).toContain('SUMMARY:Saturday lunch')

  await asha.page.goto(link)
  await pick(asha.page, 'Asha')
  await look(asha.page, 'pick-name')
  await asha.page.getByRole('button', { name: 'I am Asha' }).click()
  await pick(asha.page, "I'm in if...")
  await pick(asha.page, 'Rahul')
  await expect(asha.page.getByText("You're in if Rahul comes.")).toBeVisible()
  await moveTo(asha.page, asha.page.getByLabel('Anything else about food?'))
  await asha.page.getByLabel('Anything else about food?').fill('Very hungry, love paneer')
  await asha.page.getByRole('button', { name: 'Read my note, then check' }).click()
  await expect(asha.page.getByText('Read without AI')).toBeVisible()
  await expect(asha.page.getByRole('button', { name: 'Remove: Likes Paneer curry' })).toBeVisible()
  await look(asha.page, 'answer')
  await asha.page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(guest(asha.page, 'Asha')).toContainText('Waiting for Rahul')
  await expect(count(asha.page)).toHaveText('0')
  await look(asha.page, 'live-waiting')

  await rahul.page.goto(link)
  await pick(rahul.page, 'Rahul')
  await rahul.page.getByRole('button', { name: 'I am Rahul' }).click()
  await pick(rahul.page, 'Yes')
  await moveTo(rahul.page, rahul.page.getByRole('button', { name: 'Save my answer' }))
  await rahul.page.getByRole('button', { name: 'Save my answer' }).click()

  // Nobody reloads: every open page sees both people move in.
  for (const { page } of [rahul, asha, organiser]) {
    await expect(count(page)).toHaveText('2')
    await expect(guest(page, 'Asha')).toContainText('Rahul is coming')
    await expect(guest(page, 'Asha')).toHaveAttribute('data-section', 'in')
  }
  await look(organiser.page, 'live-organiser')
  await organiser.page.getByRole('button', { name: 'Edit menu and budget' }).click()
  await expect(organiser.page.getByLabel('Total budget')).toHaveValue('1500')
  await look(organiser.page, 'live-edit')
  await organiser.page.getByRole('button', { name: 'Cancel' }).click()

  await organiser.page.locator('.organiser').getByRole('link', { name: 'Plan the order' }).click()
  await organiser.page.getByRole('button', { name: 'Plan the order' }).click()
  await expect(organiser.page.getByRole('heading', { name: 'Here is the order' })).toBeVisible()
  await look(organiser.page, 'plan')

  await asha.page.goto(link.replace('/answer', '/plan'))
  await expect(asha.page.getByRole('heading', { name: 'The order is not confirmed yet' })).toBeVisible()
  await look(asha.page, 'plan-guest-waiting')
  await organiser.page.getByRole('button', { name: 'Confirm plan' }).click()
  await expect(organiser.page.getByRole('heading', { name: 'The order is set' })).toBeVisible()
  await organiser.page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await organiser.page.getByRole('button', { name: 'Copy the order for the restaurant' }).click()
  await expect(organiser.page.getByText('Order copied')).toBeVisible()
  expect(await organiser.page.evaluate(() => navigator.clipboard.readText())).toContain('1 x Paneer curry')
  await look(organiser.page, 'plan-set')
  await expect(asha.page.getByRole('heading', { name: 'The order is set' })).toBeVisible()

  // The real bill came to ₹400 with service, and Rahul shared the paneer too.
  await organiser.page.getByRole('link', { name: 'Split the bill' }).click()
  await expect(organiser.page.getByLabel('Bill total')).toHaveValue('357')
  const shares = organiser.page.locator('.bill-result .bill-lines li')
  await expect(shares).toHaveCount(2)
  await organiser.page.getByLabel('Bill total').fill('400')
  await organiser.page.getByRole('group', { name: 'Who shared 1 x Paneer curry' }).getByRole('button', { name: 'Rahul' }).click()
  // Paneer ₹110 each, dal ₹120 for Rahul. The extra ₹60 follows what each had.
  await expect(shares.filter({ hasText: 'Asha' })).toContainText('₹129.41')
  await expect(shares.filter({ hasText: 'Rahul' })).toContainText('₹270.59')
  await look(organiser.page, 'bill')

  await rahul.page.goto(link)
  await expect(rahul.page.getByRole('button', { name: 'Answers are locked' })).toBeDisabled()

  for (const { problems } of [organiser, asha, rahul]) expect(problems).toEqual([])
})

test('one yes fills the table in the sample event', async ({ browser }) => {
  const { page, problems } = await visitor(browser)
  await page.goto('/')
  await look(page, 'home')
  await page.getByRole('button', { name: 'Try the sample event' }).click()
  await expect(page.getByText('Sample event. All of it is invented.')).toBeVisible()
  await expect(count(page)).toHaveText('3')
  await look(page, 'sample-before')

  await page.getByRole('link', { name: 'Answer as Rohan' }).click()
  await page.getByRole('button', { name: 'I am Rohan' }).click()
  await pick(page, 'Yes')
  await moveTo(page, page.getByRole('button', { name: 'Save my answer' }))
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(count(page)).toHaveText('3') // starts from before the answer, then people walk in
  await expect(count(page)).toHaveText('10')
  await expect(guest(page, 'Tara')).toContainText('Kabir is not coming')

  await page.getByRole('link', { name: 'Plan the order' }).first().click()
  await page.getByRole('button', { name: 'Plan the order' }).click()
  await expect(page.getByRole('heading', { name: 'Here is the order' })).toBeVisible()
  await look(page, 'sample-plan')
  await page.getByRole('link', { name: 'Back to the event' }).click()
  await expect(count(page)).toHaveText('10')
  await look(page, 'sample-after')
  expect(problems).toEqual([])
})
