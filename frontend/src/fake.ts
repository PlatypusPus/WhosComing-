// An in-browser stand-in for the API, used only when VITE_FAKE=1. Every person here is invented.
// It is loaded with a dynamic import and left out of real builds.
// For testing screens: place "timeout" makes planning run out of time, and
// localStorage "fake-offline" = "1" makes every call fail as if the network dropped.
import { ApiError } from './api'
import { canEat, nameKey } from './lib/parse'
import type {
  AnswerIn, Dish, EventIn, EventPatch, EventView, NoteReading, OrderPlan, PersonView, Status,
} from './types'

interface Row {
  event: EventView
  organiser: string
  tokens: Record<string, string>
  draft: OrderPlan | null
}

const KEY = 'fake-db'
const load = (): Record<string, Row> => JSON.parse(localStorage.getItem(KEY) ?? '{}')
const store = (db: Record<string, Row>) => localStorage.setItem(KEY, JSON.stringify(db))
const code = () => Math.random().toString(36).slice(2, 12)
const need = { small: 3, normal: 4, large: 6 }

const blank = (id: string, name: string): PersonView => ({
  id, name, claimed: false, answer: 'none', needs_people: [], needs_total: 0,
  diet: 'nonveg', hunger: 'normal', liked: [], avoided: [], status: 'no_reply', reason: 'No reply yet',
})

// The same invented people and dishes as backend/app/demo.py.
const dish = (id: string, name: string, price_rupees: number, portions_quarters: number, diet: Dish['diet']): Dish => ({
  id, name, price_rupees, portions_quarters, diet,
})
const menu: Dish[] = [
  dish('chicken-biryani', 'Chicken biryani', 260, 6, 'nonveg'),
  dish('fish-curry', 'Fish curry', 280, 5, 'nonveg'),
  dish('egg-curry', 'Egg curry', 170, 5, 'nonveg'),
  dish('paneer-masala', 'Paneer butter masala', 240, 6, 'veg'),
  dish('veg-biryani', 'Veg biryani', 190, 5, 'veg'),
  dish('chole-kulche', 'Chole kulche', 140, 4, 'veg'),
  dish('jain-pulao', 'Jain vegetable pulao', 170, 5, 'jain'),
  dish('moong-khichdi', 'Moong dal khichdi', 130, 4, 'jain'),
]

const guest = (id: string, name: string, rest: Partial<PersonView>): PersonView => ({
  ...blank(id, name), claimed: true, answer: 'if', ...rest,
})

const samplePeople = (): PersonView[] => [
  guest('meera', 'Meera', { answer: 'yes', diet: 'veg', liked: ['paneer-masala', 'veg-biryani'] }),
  guest('arjun', 'Arjun', { answer: 'yes', hunger: 'large', liked: ['chicken-biryani'] }),
  guest('fatima', 'Fatima', { answer: 'yes', liked: ['fish-curry', 'chicken-biryani'] }),
  guest('priya', 'Priya', { needs_people: ['rohan'], diet: 'veg', hunger: 'small', liked: ['chole-kulche'] }),
  guest('dev', 'Dev', { needs_people: ['priya'], hunger: 'large', liked: ['chicken-biryani'], avoided: ['fish-curry'] }),
  guest('sana', 'Sana', { needs_people: ['imran'], hunger: 'small', liked: ['veg-biryani'], avoided: ['egg-curry'] }),
  guest('imran', 'Imran', { needs_people: ['sana', 'dev'], liked: ['fish-curry'] }),
  guest('jignesh', 'Jignesh', { needs_total: 9, diet: 'jain', liked: ['jain-pulao'] }),
  guest('nisha', 'Nisha', { needs_total: 10, diet: 'jain', hunger: 'small', liked: ['moong-khichdi'] }),
  guest('kabir', 'Kabir', { answer: 'no' }),
  guest('tara', 'Tara', { needs_people: ['kabir'], diet: 'veg', liked: ['paneer-masala'] }),
  blank('rohan', 'Rohan'),
]

function resolve(event: EventView) {
  const { people } = event
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? 'someone'
  let group = people.filter((p) => p.answer === 'yes' || p.answer === 'if')
  for (let size = -1; size !== group.length; ) {
    size = group.length
    const ids = new Set(group.map((p) => p.id))
    group = group.filter((p) => p.answer === 'yes' || (p.needs_people.every((i) => ids.has(i)) && ids.size >= p.needs_total))
  }
  const ids = new Set(group.map((p) => p.id))
  for (const p of people) {
    const missing = p.needs_people.filter((i) => !ids.has(i)).map(name)
    const short = Math.max(p.needs_total - ids.size - 1, 1)
    let state: [Status, string]
    if (p.answer === 'none') state = ['no_reply', 'No reply yet']
    else if (p.answer === 'no') state = ['out', 'Said no']
    else if (p.answer === 'yes') state = ['in', 'Said yes']
    else if (ids.has(p.id))
      state = ['in', p.needs_people.length ? `${p.needs_people.map(name).join(' and ')} in` : `${ids.size} people are in`]
    else if (missing.length) state = ['waiting', `Waiting for ${missing.join(' and ')}`]
    else state = ['waiting', `Needs ${short} more ${short > 1 ? 'people' : 'person'}`]
    p.status = state[0]
    p.reason = state[1]
  }
  event.headcount = ids.size
}

/** Simple and greedy. The real planner is in the API. */
function plan(event: EventView): OrderPlan {
  const empty: OrderPlan = {
    status: 'ok', reason: '', lines: [], shares: [], leftovers: [], leftover_quarters: 0, subtotal_paise: 0,
    tax_paise: 0, fee_paise: event.fee_rupees * 100, total_paise: 0, lowest_liked_share: null,
    minimum_paise: null, people_without_dish: [],
  }
  const people = event.people.filter((p) => p.status === 'in')
  if (!people.length) return { ...empty, status: 'nobody', reason: 'Nobody is in yet, so there is nothing to order.' }
  if (event.place === 'timeout') return { ...empty, status: 'timeout', reason: 'Planning took too long.' }
  const can = (p: PersonView) => event.menu.filter((d) => canEat(p.diet, d.diet) && !p.avoided.includes(d.id))
  const stuck = people.filter((p) => !can(p).length)
  if (stuck.length)
    return {
      ...empty, status: 'no_dish', reason: 'Some people have nothing they can eat.',
      people_without_dish: stuck.map((p) => p.id),
    }

  const perQuarter = (d: Dish) => d.price_rupees / d.portions_quarters
  const build = (choose: (p: PersonView) => Dish): OrderPlan => {
    const used = new Map<string, number>()
    const shares = people.map((p) => {
      const dish = choose(p)
      used.set(dish.id, (used.get(dish.id) ?? 0) + need[p.hunger])
      const likes = can(p).some((d) => p.liked.includes(d.id))
      return {
        person_id: p.id, name: p.name, portions: [{ dish_id: dish.id, quarters: need[p.hunger] }],
        total_quarters: need[p.hunger], liked_share: likes ? +p.liked.includes(dish.id) : null,
      }
    })
    const lines = event.menu.filter((d) => used.has(d.id)).map((d) => {
      const count = Math.ceil(used.get(d.id)! / d.portions_quarters)
      return { dish_id: d.id, name: d.name, count, cost_paise: count * d.price_rupees * 100 }
    })
    const leftovers = lines
      .map((l) => ({
        dish_id: l.dish_id,
        quarters: l.count * event.menu.find((d) => d.id === l.dish_id)!.portions_quarters - used.get(l.dish_id)!,
      }))
      .filter((l) => l.quarters)
    const subtotal = lines.reduce((sum, l) => sum + l.cost_paise, 0)
    const tax = Math.round((subtotal * event.tax_percent) / 100)
    const scores = shares.flatMap((s) => s.liked_share ?? [])
    return {
      ...empty, lines, shares, leftovers, leftover_quarters: leftovers.reduce((sum, l) => sum + l.quarters, 0),
      subtotal_paise: subtotal, tax_paise: tax, total_paise: subtotal + tax + event.fee_rupees * 100,
      lowest_liked_share: scores.length ? Math.min(...scores) : null,
      reason: 'Everyone gets a full portion, with as much food they like as the budget allows.',
    }
  }
  const cheapest = (p: PersonView) => [...can(p)].sort((a, b) => perQuarter(a) - perQuarter(b))[0]
  const best = build((p) => can(p).find((d) => p.liked.includes(d.id)) ?? cheapest(p))
  const low = build(cheapest)
  const budget = event.budget_rupees * 100
  if (best.total_paise <= budget) return best
  if (low.total_paise <= budget) return low
  return {
    ...empty, status: 'over_budget', reason: 'Feeding everyone costs more than the budget.',
    minimum_paise: low.total_paise,
  }
}

function readNote(note: string, event: EventView, diet: PersonView['diet']): NoteReading {
  const reading: NoteReading = { hunger: null, liked: [], avoided: [], used_ai: false, message: 'Read without AI' }
  if (/very hungry|starving|big/i.test(note)) reading.hunger = 'large'
  if (/not (very |so )?hungry|small|light/i.test(note)) reading.hunger = 'small'
  for (const dish of event.menu) {
    const words = dish.name.toLowerCase().split(' ')
    for (const part of note.toLowerCase().split(/[,.]|\bbut\b/)) {
      if (!words.some((w) => w.length > 3 && part.includes(w))) continue
      if (/\b(no|not|don't|avoid|without|hate)\b/.test(part)) reading.avoided.push(dish.id)
      else if (canEat(diet, dish.diet)) reading.liked.push(dish.id)
    }
  }
  return reading
}

const view = ({ event, draft }: Row): EventView =>
  structuredClone({ ...event, plan: event.plan_confirmed ? draft : null })

function create(db: Record<string, Row>, event: EventView) {
  const row: Row = { event, organiser: code(), tokens: {}, draft: null }
  resolve(event)
  db[event.id] = row
  store(db)
  return { event_id: event.id, organiser_token: row.organiser }
}

export async function fakeCall(
  method: string, path: string, body: unknown, tokens: Record<string, string | undefined>,
) {
  await new Promise((done) => setTimeout(done, 350))
  if (localStorage.getItem('fake-offline') === '1')
    throw new ApiError(0, 'No connection. Check your internet, then try again.')
  const db = load()
  const [, root, id, kind, pid, note] = path.split('/')
  const base = { locked: false, plan: null, plan_confirmed: false, headcount: 0 }

  if (root === 'demo') {
    const made = create(db, {
      ...base, id: code(), title: 'Sample event: Sunday team lunch', host_name: 'Meera', host_is_treating: true,
      when: '2026-12-20T13:00', place: "Meera's terrace", note: 'This is a sample event.',
      budget_rupees: 3000, tax_percent: 5, fee_rupees: 60, menu, is_sample: true, people: samplePeople(),
    })
    return { ...made, unlock_person_id: 'rohan' }
  }
  if (root.startsWith('menus')) {
    const place = (body as { place?: string })?.place ?? new URLSearchParams(root.split('?')[1]).get('place') ?? ''
    const key = `fake-menu:${place.toLowerCase()}`
    if (method === 'GET') {
      const kept = localStorage.getItem(key)
      if (!kept) throw new ApiError(404, 'No menu is saved for this restaurant yet.')
      return JSON.parse(kept)
    }
    const found = {
      place, saved_on: '2026-12-19', ...(root.startsWith('menus/') || (body as { image?: string }).image ? { source: 'photo', url: '' } : { source: 'link', url: (body as { url: string }).url }),
      dishes: [
        { name: 'Sample paneer tikka', price_rupees: 240, diet: 'veg', portions_quarters: 4 },
        { name: 'Sample dal', price_rupees: 160, diet: null, portions_quarters: 4 },
      ],
    }
    localStorage.setItem(key, JSON.stringify(found))
    return found
  }
  if (root === 'places')
    return { places: [{ name: 'Sample Kitchen', address: '1 Example Road, Sample Nagar', place: 'Sample Kitchen, Sample Nagar' }] }
  if (!id) {
    const { names, ...rest } = body as EventIn
    return create(db, { ...rest, ...base, id: code(), is_sample: false, people: names.map((n) => blank(code(), n)) })
  }

  const row = db[id]
  if (!row) throw new ApiError(404, 'This event does not exist.')
  const { event } = row
  const save = () => {
    resolve(event)
    store(db)
    return view(row)
  }
  const organiserOnly = () => {
    if (tokens['X-Organiser-Token'] !== row.organiser) throw new ApiError(403, 'Only the organiser can do this.')
  }
  const openOnly = () => {
    if (event.locked) throw new ApiError(409, 'The organiser has locked the answers.')
  }

  if (!kind && method === 'GET') return view(row)
  if (!kind) {
    organiserOnly()
    const { plan_confirmed, free_person, ...change } = body as EventPatch
    const freed = event.people.find((p) => p.id === free_person)
    if (freed) {
      freed.claimed = false
      delete row.tokens[freed.id]
      return save()
    }
    if (plan_confirmed) {
      if (row.draft?.status !== 'ok') throw new ApiError(409, 'Something changed since this plan was made. Plan again.')
      event.plan_confirmed = true
      event.locked = true
    } else {
      Object.assign(event, change)
      if (change.locked !== true) {
        row.draft = null
        event.plan_confirmed = false
      }
    }
    return save()
  }
  if (kind === 'order') {
    organiserOnly()
    if (event.plan_confirmed) throw new ApiError(409, 'This plan is confirmed. Unlock the event to change it.')
    row.draft = plan(event)
    store(db)
    return row.draft
  }
  if (!pid) {
    const who = body as { person_id?: string; name?: string; edit_token: string }
    let found = event.people.find((p) => p.id === who.person_id || (who.name && nameKey(p.name) === nameKey(who.name)))
    if (found && row.tokens[found.id] === who.edit_token) return { person_id: found.id, edit_token: who.edit_token }
    openOnly()
    if (who.name) {
      if (found) throw new ApiError(409, 'That name is already on the list.')
      if (event.people.length >= 40) throw new ApiError(409, 'This event is full.')
      found = blank(code(), who.name)
      event.people.push(found)
    }
    if (!found) throw new ApiError(404, 'That person is not on the list.')
    if (found.claimed) throw new ApiError(409, 'Someone has already picked that name.')
    found.claimed = true
    row.tokens[found.id] = who.edit_token
    save()
    return { person_id: found.id, edit_token: row.tokens[found.id] }
  }
  const found = event.people.find((p) => p.id === pid)
  if (!found) throw new ApiError(404, 'That person is not on the list.')
  if (tokens['X-Edit-Token'] !== row.tokens[pid]) throw new ApiError(403, 'This browser cannot change this answer.')
  if (note) return readNote((body as { note: string }).note, event, (body as { diet: PersonView['diet'] }).diet)
  openOnly()
  const { food_note: _note, ...answer } = body as AnswerIn
  Object.assign(found, answer)
  row.draft = null
  return save()
}
