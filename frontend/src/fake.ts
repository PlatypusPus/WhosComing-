// Sample data. Every person here is invented.
import type { EventView, PersonView } from './types'

const person = (id: string, name: string, rest: Partial<PersonView>): PersonView => ({
  id,
  name,
  claimed: true,
  answer: 'yes',
  needs_people: [],
  needs_total: 0,
  diet: 'nonveg',
  hunger: 'normal',
  liked: [],
  avoided: [],
  status: 'in',
  reason: 'Said yes',
  ...rest,
})

export const fakeEvent: EventView = {
  id: 'sample',
  title: 'Sample event: team lunch',
  host_name: 'Meera',
  host_is_treating: true,
  when: '2026-12-19T13:00',
  place: 'The Corner Kitchen',
  note: '',
  budget_rupees: 1500,
  tax_percent: 5,
  fee_rupees: 0,
  menu: [
    { id: 'chicken-biryani', name: 'Chicken biryani', price_rupees: 240, portions_quarters: 6, diet: 'nonveg' },
    { id: 'paneer-curry', name: 'Paneer curry', price_rupees: 220, portions_quarters: 6, diet: 'veg' },
    { id: 'dal-rice', name: 'Dal rice', price_rupees: 120, portions_quarters: 4, diet: 'jain' },
  ],
  locked: false,
  is_sample: true,
  headcount: 1,
  people: [
    person('meera', 'Meera', { liked: ['chicken-biryani'] }),
    person('rahul', 'Rahul', { claimed: false, answer: 'none', status: 'no_reply', reason: 'No reply yet' }),
    person('asha', 'Asha', { answer: 'if', needs_people: ['rahul'], diet: 'veg', status: 'waiting', reason: 'Waiting for Rahul' }),
    person('dev', 'Dev', { answer: 'no', status: 'out', reason: 'Said no' }),
  ],
  plan: null,
  plan_confirmed: false,
}
