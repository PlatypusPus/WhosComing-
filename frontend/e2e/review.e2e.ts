// Defects found by the independent review. Each one failed before its fix.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { moveTo, next, planAndPlace } from './create'

const API = process.env.VITE_API_URL ?? 'http://localhost:8000'
const MENU = [
  { id: 'egg', name: 'Egg curry', price_rupees: 150, portions_quarters: 4, diet: 'nonveg' },
  { id: 'dal', name: 'Dal rice', price_rupees: 100, portions_quarters: 4, diet: 'jain' },
]

async function make(request: APIRequestContext, names = ['Asha', 'Rahul']) {
  const data = { title: 'Lunch', host_name: 'Meera', budget_rupees: 2000, names, menu: MENU }
  const made = await (await request.post(`${API}/events`, { data })).json()
  const url = `${API}/events/${made.event_id}`
  const view = async () => (await request.get(url)).json()
  const claim = async (name: string) => {
    const { people } = await view()
    const person_id = people.find((p: { name: string }) => p.name === name).id
    expect((await request.post(`${url}/people`, { data: { person_id } })).status()).toBe(201)
  }
  return { id: made.event_id as string, token: made.organiser_token as string, view, claim }
}
const pick = (page: Page, text: string) => page.locator('label').filter({ hasText: text }).first().click()
async function join(page: Page, id: string, name: string) {
  await page.goto(`/e/${id}/answer`)
  await pick(page, name)
  await page.getByRole('button', { name: `I am ${name}` }).click()
}
const answering = (page: Page, name: string) => expect(page.locator('.as-person')).toContainText(`Answering as ${name}`)
const focusIsLost = (page: Page) => page.evaluate(() => document.activeElement === document.body)

test('a guest can still answer when the reply to picking a name is lost', async ({ page, request }) => {
  const { id } = await make(request)
  let lost = false
  await page.route('**/people', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.continue()
    lost = true
    await route.fetch() // the server saves the name, then the connection drops
    await route.abort()
  })
  await join(page, id, 'Asha')
  await expect(page.locator('.error-note')).toBeVisible()
  await page.waitForResponse((r) => r.url().endsWith(id)) // the list is up to date again
  const retry = page.getByRole('button', { name: 'I am Asha' })
  await expect(retry.or(page.locator('.as-person'))).toBeVisible()
  if (await retry.isVisible()) await retry.click()
  await answering(page, 'Asha')
})

test('the event opens on a browser without AbortSignal.timeout, such as Safari 15', async ({ page, request }) => {
  const { id } = await make(request)
  await page.addInitScript(() => Reflect.deleteProperty(AbortSignal, 'timeout'))
  await page.goto(`/e/${id}/answer`)
  await expect(page.getByText('Which name is yours?')).toBeVisible()
})

test('picking a name in one tab does not change who another tab is answering for', async ({ context, request }) => {
  const { id } = await make(request)
  const [first, second] = [await context.newPage(), await context.newPage()]
  await join(first, id, 'Asha')
  await pick(first, 'Yes')
  await moveTo(first, first.getByLabel('Anything else about food?'))
  await first.getByLabel('Anything else about food?').fill('typed by Asha')
  await second.goto(`/e/${id}/answer`)
  await second.getByRole('button', { name: 'Not you?' }).click()
  await pick(second, 'Rahul')
  await second.getByRole('button', { name: 'I am Rahul' }).click()
  await answering(second, 'Rahul')
  await answering(first, 'Asha')
  await expect(first.getByLabel('Anything else about food?')).toHaveValue('typed by Asha')
})

test('"That name is taken" is on the screen and reads as two sentences', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const { id, claim } = await make(request, Array.from({ length: 20 }, (_, i) => `Guest ${i + 1}`))
  await page.goto(`/e/${id}/answer`)
  await pick(page, 'Guest 19')
  // Someone else takes the name just before this tap, so the page has not heard yet.
  await page.route('**/people', async (route) => {
    if (route.request().method() === 'POST') await claim('Guest 19')
    await route.continue()
  })
  await page.getByRole('button', { name: 'I am Guest 19' }).click()
  const error = page.locator('.error-note')
  await expect(error).toContainText('already picked that name')
  await expect.soft(error).toContainText('already picked that name.')
  await expect(error).toBeInViewport()
})

test('changing diet does not lose what the note said to avoid', async ({ page, request }) => {
  const { id, view } = await make(request)
  await join(page, id, 'Asha')
  await pick(page, 'Yes')
  await moveTo(page, page.getByText('No meat or egg'))
  await pick(page, 'No meat or egg')
  await moveTo(page, page.getByLabel('Anything else about food?'))
  await page.getByLabel('Anything else about food?').fill('no egg')
  await page.getByRole('button', { name: 'Read my note' }).click()
  await expect(page.locator('.reading')).toBeVisible()
  await moveTo(page, page.getByText('I eat meat'), 'Back')
  await pick(page, 'I eat meat')
  await moveTo(page, page.getByLabel('Anything else about food?'))
  const again = page.getByRole('button', { name: 'Read my note' })
  if (await again.isVisible()) await again.click() // reading the note again is also a fine fix
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.locator('.count')).toBeVisible()
  expect((await view()).people[0].avoided).toEqual(['egg'])
})

test('keyboard focus is kept when part of a page is replaced', async ({ page, request }) => {
  const { id, token } = await make(request)
  await page.addInitScript(([key, value]) => localStorage.setItem(key, localStorage.getItem(key) ?? value), [
    `whos-coming:${id}`, JSON.stringify({ title: 'Lunch', organiser: token }),
  ])
  await join(page, id, 'Asha')
  await answering(page, 'Asha')
  expect.soft(await focusIsLost(page), 'after picking a name').toBe(false)
  await pick(page, 'Yes')
  await moveTo(page, page.getByRole('button', { name: 'Save my answer' }))
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.locator('.count-number')).toHaveText('1')
  await page.getByRole('button', { name: 'Close the invite' }).click()
  await expect(page.getByRole('button', { name: 'Reopen the invite' })).toBeEnabled()
  expect.soft(await focusIsLost(page), 'after locking').toBe(false)
  await page.goto(`/e/${id}/plan`)
  await page.getByRole('button', { name: 'Plan the order' }).click()
  await expect(page.getByRole('button', { name: 'Confirm plan' })).toBeVisible()
  expect.soft(await focusIsLost(page), 'after planning').toBe(false)
})

test('every name shown on the create page is really invited', async ({ page, request }) => {
  await planAndPlace(page, 'Lunch', 'Here')
  await page.getByLabel('Your name').fill('Meera')
  await next(page)
  await page.getByLabel('Add names').fill(Array.from({ length: 40 }, (_, i) => `N${i + 1}`).join(',') + ',')
  const shown = await page.locator('.chip').allTextContents()
  for (let i = 0; i < 3; i++) await next(page) // budget for each person, total, menu
  const reply = page.waitForResponse((r) => r.url() === `${API}/events` && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Create the event' }).click()
  const { event_id } = await (await reply).json()
  const { people } = await (await request.get(`${API}/events/${event_id}`)).json()
  expect(people.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(shown))
})

test('the organiser can free a name for a guest who changed browser', async ({ browser, page, request }) => {
  const { id, token } = await make(request)
  await join(page, id, 'Asha')
  await pick(page, 'Yes')
  await moveTo(page, page.getByRole('button', { name: 'Save my answer' }))
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.locator('.count-number')).toHaveText('1')

  const organiser = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()
  await organiser.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    `whos-coming:${id}`, JSON.stringify({ title: 'Lunch', organiser: token }),
  ])
  await organiser.goto(`/e/${id}`)
  await organiser.getByText('Someone cannot change their answer?').click()
  await organiser.getByRole('combobox', { name: 'Name' }).selectOption('Asha')
  await organiser.locator('.organiser').screenshot({ path: 'test-results/screens/free-name.png' })
  await organiser.getByRole('button', { name: 'Free this name' }).click()
  await expect(organiser.getByText('Asha can pick their name again from the link.')).toBeVisible()
  await expect(organiser.locator('.count-number')).toHaveText('1') // the answer stays

  const other = await (await browser.newContext()).newPage()
  await join(other, id, 'Asha')
  await answering(other, 'Asha')
  await pick(other, 'No')
  await other.getByRole('button', { name: 'Save my answer' }).click()
  await expect(other.locator('.count-number')).toHaveText('0')
})

test('a refresh in the middle of creating an event or answering loses nothing', async ({ page, request }) => {
  await page.goto('/new')
  await page.getByLabel('What is it?').fill('Refresh lunch')
  await next(page)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible() // still on the day screen
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByLabel('What is it?')).toHaveValue('Refresh lunch')

  const { id, view } = await make(request)
  await join(page, id, 'Asha')
  await pick(page, 'Yes')
  await moveTo(page, page.getByText('No meat or egg'))
  await pick(page, 'No meat or egg')
  await moveTo(page, page.getByLabel('Anything else about food?'))
  await page.getByLabel('Anything else about food?').fill('half typed')
  await page.reload()
  await expect(page.getByLabel('Anything else about food?')).toHaveValue('half typed')
  await page.getByLabel('Anything else about food?').fill('')
  await page.getByRole('button', { name: 'Save my answer' }).click()
  await expect(page.locator('.count')).toBeVisible()
  expect((await view()).people[0].diet).toBe('veg')
})
