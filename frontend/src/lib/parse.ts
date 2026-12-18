// Turns pasted text into names and menu rows. Nothing is guessed silently:
// a dish with no diet written on it comes back with an empty diet to fill in.
import type { Diet, Dish, MenuDish } from '../types'

export interface DishDraft {
  id: string
  name: string
  price: string
  quarters: number
  diet: Diet | ''
}

export const shortId = () => `d-${Math.random().toString(36).slice(2, 10)}`

export const blankDish = (): DishDraft => ({ id: shortId(), name: '', price: '', quarters: 4, diet: '' })

export const isBlank = (d: DishDraft) => !d.name.trim() && !d.price.trim()

const tidy = (line: string) => line.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '').trim()

export function parseNames(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((n) => tidy(n).slice(0, 40).trim())
    .filter(nameKey)
}

/** The API treats names as the same when only capitals, spaces or hidden characters differ. */
export const nameKey = (name: string) =>
  name.normalize('NFKC').replace(/[\p{Cf}\u115f\u1160\u2800]|\ufe0e|\ufe0f/gu, '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Adds names, skipping ones already there. Stops at 40. */
export function mergeNames(have: string[], add: string[]): string[] {
  const out = [...have]
  const seen = new Set(have.map(nameKey))
  for (const name of add) {
    if (out.length >= 40 || seen.has(nameKey(name))) continue
    seen.add(nameKey(name))
    out.push(name)
  }
  return out
}

const MEAT = /\b(chicken|mutton|lamb|fish|prawns?|egg|eggs|keema|beef|pork|meat|crab)\b/i

export function parseMenu(text: string): DishDraft[] {
  return text.split('\n').flatMap((raw) => {
    let line = tidy(raw)
    if (!line) return []

    let quarters = 4
    line = line.replace(/\b(?:feeds|serves)\s*(\d+(?:\.\d+)?)\b/i, (_, n) => {
      quarters = Math.min(80, Math.max(1, Math.round(Number(n) * 4)))
      return ' '
    })

    let diet: Diet | '' = ''
    line = line.replace(/[([]?\b(non[\s-]?veg(?:etarian)?|veg(?:etarian)?|jain)\b[)\]]?\s*$/i, (_, word) => {
      const w = word.toLowerCase()
      diet = w.startsWith('non') ? 'nonveg' : w === 'jain' ? 'jain' : 'veg'
      return ''
    })

    let price = ''
    line = line.replace(/(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:\/-)?[\s,;:|-]*$/i, (_, n) => {
      // Prices are whole rupees. Round up, so the real bill is never over the budget.
      price = String(Math.ceil(Number(n.replace(/,/g, ''))))
      return ''
    })
    const name = line.replace(/[\s,;:|.-]+$/, '').slice(0, 40).trim()
    if (!name) return []
    if (!diet && MEAT.test(name)) diet = 'nonveg'
    return [{ id: shortId(), name, price, quarters, diet }]
  })
}

export const toDish = (d: DishDraft): Dish => ({
  id: d.id,
  name: d.name.trim(),
  price_rupees: Number(d.price),
  portions_quarters: d.quarters,
  diet: d.diet as Diet,
})

export const fromDish = (d: Dish): DishDraft => ({
  id: d.id,
  name: d.name,
  price: String(d.price_rupees),
  quarters: d.portions_quarters,
  diet: d.diet,
})

/** The diet on a dish is the strictest diet that can eat it. */
export function canEat(person: Diet, dish: Diet): boolean {
  if (person === 'nonveg') return true
  if (person === 'veg') return dish !== 'nonveg'
  return dish === 'jain'
}

/** Lines the menu box understands, such as "Dal 120 jain feeds 1.5". A dish with no diet is left for the organiser to choose. */
export const linesOf = (dishes: MenuDish[]): string =>
  dishes.map((d) => [d.name, d.price_rupees, d.diet ?? '', d.portions_quarters !== 4 ? `feeds ${d.portions_quarters / 4}` : ''].filter(Boolean).join(' ')).join('\n')

