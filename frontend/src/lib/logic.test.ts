import { describe, expect, it, test } from 'vitest'
import type { EventView, OrderPlan, PersonView } from '../types'
import { arrivalWaves, receive, step, still } from './arrivals'
import { conditionSentence, inviteText, orderText, portions, quantity, rupees, whenText } from './format'
import { canEat, linesOf, mergeNames, parseMenu, parseNames } from './parse'

describe('format', () => {
  it('writes quarters for humans', () => {
    expect([1, 3, 4, 6, 9, 0].map(quantity)).toEqual(['¼', '¾', '1', '1½', '2¼', '0'])
    expect(portions(4)).toBe('1 portion')
    expect(portions(2)).toBe('half a portion')
    expect(portions(6)).toBe('1½ portions')
  })
  it('writes the invitation and the order as messages', () => {
    expect(inviteText('Lunch', '2026-12-19T13:00', 'Corner Kitchen', 'https://x.test/e/1')).toBe(
      'Lunch, Sat 19 Dec, 1:00 pm, Corner Kitchen. Are you coming? Open this, pick your name and answer: https://x.test/e/1',
    )
    const lines = [{ dish_id: 'a', name: 'Dal rice', count: 2, cost_paise: 24000 }]
    expect(orderText('2026-12-19T13:00', { lines } as OrderPlan)).toBe(
      'Hello, I would like to order for Sat 19 Dec, 1:00 pm:\n2 x Dal rice\nPlease tell me the total.',
    )
  })
  it('writes paise as rupees', () => {
    expect(rupees(134400)).toBe('₹1,344')
    expect(rupees(12350)).toBe('₹123.50')
    expect(rupees(10000000)).toBe('₹1,00,000')
  })
  it('writes dates, and leaves free text alone', () => {
    expect(whenText('2026-12-19T13:00')).toBe('Sat 19 Dec, 1:00 pm')
    expect(whenText('Saturday-ish')).toBe('Saturday-ish')
  })
  it('reads a condition back', () => {
    expect(conditionSentence([], 0)).toBe('')
    expect(conditionSentence(['Asha'], 0)).toBe("You're in if Asha comes.")
    expect(conditionSentence(['Asha', 'Dev', 'Ravi'], 5)).toBe(
      "You're in if Asha, Dev and Ravi come, and at least 5 people come, counting you.",
    )
  })
})

describe('pasted text', () => {
  const bare = (text: string) => parseMenu(text).map(({ name, price, quarters, diet }) => [name, price, quarters, diet])
  it.each([
    ['Paneer curry 220 veg', ['Paneer curry', '220', 4, 'veg']],
    ['1. Chicken biryani - Rs. 1,240/- (Non-Veg)', ['Chicken biryani', '1240', 4, 'nonveg']],
    ['Dal rice ₹120 feeds 1.5 jain', ['Dal rice', '120', 6, 'jain']],
    ['Fish fry 300', ['Fish fry', '300', 4, 'nonveg']],
    ['Veg biryani 180', ['Veg biryani', '180', 4, '']],
    ['Chicken 65 240 nonveg', ['Chicken 65', '240', 4, 'nonveg']],
    ['Mystery curry', ['Mystery curry', '', 4, '']],
  ])('%s', (text, want) => expect(bare(text)).toEqual([want]))
  it('skips empty lines', () => expect(bare('\n  \nNaan 40 veg\n')).toHaveLength(1))
  it('splits and merges names', () => {
    expect(parseNames('1. Asha\n- Dev, Ravi;\n')).toEqual(['Asha', 'Dev', 'Ravi'])
    expect(mergeNames(['Asha K'], ['asha  k', 'Dev', 'dev'])).toEqual(['Asha K', 'Dev'])
    expect(mergeNames([], Array.from({ length: 50 }, (_, i) => `P${i}`))).toHaveLength(40)
  })
  it('knows who can eat what', () => {
    expect(canEat('veg', 'nonveg')).toBe(false)
    expect(canEat('veg', 'jain')).toBe(true)
    expect(canEat('jain', 'veg')).toBe(false)
  })
})

const person = (id: string, rest: Partial<PersonView>) =>
  ({ id, name: id, answer: 'if', needs_people: [], needs_total: 0, status: 'in', ...rest }) as PersonView
const event = (people: PersonView[]) =>
  ({ people, headcount: people.filter((p) => p.status === 'in').length }) as EventView

describe('who walks in next', () => {
  const after = [
    person('d', { needs_total: 5 }),
    person('c', { needs_people: ['b'] }),
    person('b', { needs_people: ['a'] }),
    person('a', { answer: 'yes' }),
    person('host', { answer: 'yes' }),
  ]
  const before = after.map((p) => (p.id === 'host' ? p : { ...p, status: 'waiting' as const }))

  it('follows the chain, whatever the list order', () => {
    expect(arrivalWaves(before, after)).toEqual([['a'], ['b'], ['c'], ['d']])
    expect(arrivalWaves(after, after)).toEqual([])
  })
  it('brings in two people waiting for each other together', () => {
    const pair = [person('x', { needs_people: ['y'] }), person('y', { needs_people: ['x'] })]
    expect(arrivalWaves([], pair)).toEqual([['x', 'y']])
  })
  it('copes with people who only need numbers', () => {
    const crowd = [person('x', { needs_total: 3 }), person('y', { needs_total: 3 }), person('z', { needs_total: 4 })]
    const host = person('host', { answer: 'yes' })
    expect(arrivalWaves([host], [host, ...crowd])).toEqual([['x', 'y'], ['z']])
  })
  it('plays the sample event in the order it unlocks', () => {
    const yes = ['Meera', 'Arjun', 'Fatima'].map((id) => person(id, { answer: 'yes' }))
    const sample = [
      ...yes,
      person('Priya', { needs_people: ['Rohan'] }),
      person('Dev', { needs_people: ['Priya'] }),
      person('Sana', { needs_people: ['Imran'] }),
      person('Imran', { needs_people: ['Sana', 'Dev'] }),
      person('Jignesh', { needs_total: 9 }),
      person('Nisha', { needs_total: 10 }),
      person('Rohan', { answer: 'yes' }),
    ]
    expect(arrivalWaves(yes, sample)).toEqual([['Rohan'], ['Priya'], ['Dev'], ['Sana', 'Imran'], ['Jignesh'], ['Nisha']])
  })
  it('counts up one person at a time', () => {
    let scene = receive(still(event(before)), event(after), true)
    const counts = [scene.view.headcount]
    while (scene.pending.length) {
      scene = step(scene)
      counts.push(scene.view.headcount)
    }
    expect(counts).toEqual([1, 2, 3, 4, 5])
    expect(scene.seated).toEqual(['host', 'a', 'b', 'c', 'd'])
    expect(receive(still(event(before)), event(after), false).view.headcount).toBe(5)
  })
})

test('a menu found online goes into the menu box with its diet left open when unknown', () => {
  const lines = linesOf([
    { name: 'Dal', price_rupees: 120, diet: null, portions_quarters: 4 },
    { name: 'Biryani pot', price_rupees: 600, diet: 'nonveg', portions_quarters: 12 },
  ])
  const dishes = parseMenu(lines)
  expect(dishes.map((d) => [d.name, d.price, d.diet, d.quarters])).toEqual([['Dal', '120', '', 4], ['Biryani pot', '600', 'nonveg', 12]])
})
