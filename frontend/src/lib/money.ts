export interface Money {
  /** The total. Only used when it was typed, because otherwise it follows the number of people. */
  budget: string
  each: number | null
  /** How many people to budget for. Null means everyone on the list. */
  people: number | null
  tax: string
  fee: string
}

export const peopleOf = (m: Money, guests: number) => m.people ?? Math.max(1, guests)

export const budgetOf = (m: Money, guests: number) => (m.each === null ? m.budget : String(m.each * peopleOf(m, guests)))

/** Whole rupees of food for each person, after tax and delivery. Never below zero. */
export function foodEach(budget: number, tax: number, fee: number, people: number): number {
  return Math.max(0, Math.floor((budget - fee) / (1 + tax / 100) / people))
}
