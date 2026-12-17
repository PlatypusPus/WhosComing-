// Numbers and dates written the way people say them.
import type { EventView, OrderPlan, PersonView } from '../types'

const FRACTION = ['', '¼', '½', '¾']

/** 6 quarters becomes "1½", 3 becomes "¾". */
export function quantity(quarters: number): string {
  const whole = Math.floor(quarters / 4)
  const part = FRACTION[quarters % 4]
  return whole === 0 ? part || '0' : `${whole}${part}`
}

/** One portion is four quarters and feeds one person. */
export function portions(quarters: number): string {
  if (quarters === 2) return 'half a portion'
  if (quarters < 4 && quarters > 0) return `${quantity(quarters)} of a portion`
  return `${quantity(quarters)} ${quarters === 4 ? 'portion' : 'portions'}`
}

/** Whole rupees when possible, paise only when they matter. */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0
  return (
    '₹' +
    (paise / 100).toLocaleString('en-IN', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    })
  )
}

export function whenText(when: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(when)) return when
  const date = new Date(when)
  if (Number.isNaN(date.getTime())) return when
  const day = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `${day}, ${time.toLowerCase()}`
}

/** The message people send with the link. */
export const inviteText = (title: string, when: string, place: string, link: string) =>
  `${[title, whenText(when), place].filter(Boolean).join(', ')}. Are you coming? Open this, pick your name and answer: ${link}`

/** What the organiser sends to the restaurant. No guest names, because the restaurant does not need them. */
export const orderText = (when: string, plan: OrderPlan) =>
  [`Hello, I would like to order${when ? ` for ${whenText(when)}` : ''}:`, ...plan.lines.map((l) => `${l.count} x ${l.name}`), 'Please tell me the total.'].join('\n')

export function list(names: string[]): string {
  if (names.length < 2) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Reads a condition back as one plain sentence. Empty when nothing is chosen. */
export function conditionSentence(names: string[], total: number): string {
  const parts: string[] = []
  if (names.length) parts.push(`${list(names)} ${names.length === 1 ? 'comes' : 'come'}`)
  if (total) parts.push(`at least ${total} people come, counting you`)
  return parts.length ? `You're in if ${parts.join(', and ')}.` : ''
}

export function likedText(share: number | null): string {
  if (share === null) return 'No favourites to go by'
  if (share >= 0.995) return 'All of it is food they like'
  if (share <= 0.005) return 'None of it is on their liked list'
  return `${Math.round(share * 100)}% is food they like`
}

export const namesOf = (ids: string[], people: PersonView[]) =>
  ids.flatMap((id) => people.find((p) => p.id === id)?.name ?? [])

/** The sample label sits beside the title, so the title does not repeat it. */
export const titleOf = (event: EventView) =>
  event.is_sample ? event.title.replace(/^sample event:\s*(.)/i, (_, first: string) => first.toUpperCase()) : event.title
