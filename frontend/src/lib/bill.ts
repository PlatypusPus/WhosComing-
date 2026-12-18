// Splits a real restaurant bill. Code decides every amount, in whole paise, so the parts always add up.

/** One line of the bill. `who` maps a person to their weight: portions eaten, or 1 for an equal split. */
export interface BillLine {
  id: string
  name: string
  amount: string // rupees as typed
  who: Record<string, number>
}

export const paiseOf = (amount: string) => {
  const n = Number(amount)
  return amount.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0
}

/** Shares whole paise in proportion to the weights. Largest remainder, so the parts add up exactly. Works for a negative amount too. */
export function shareOut(paise: number, weights: Record<string, number>): Record<string, number> {
  const ids = Object.keys(weights).filter((k) => weights[k] > 0).sort()
  const sum = ids.reduce((s, k) => s + weights[k], 0)
  const out: Record<string, number> = {}
  if (!sum) return out
  let left = paise
  const rest = ids.map((k) => {
    const exact = (paise * weights[k]) / sum
    out[k] = Math.floor(exact)
    left -= out[k]
    return [k, exact - out[k]] as const
  })
  rest.sort((a, b) => b[1] - a[1]) // stable, so ties go in id order
  for (let i = 0; i < left; i++) out[rest[i % rest.length][0]] += 1
  return out
}

export interface Split {
  each: Record<string, number> // paise each person pays
  items: number // the lines added up
  extra: number // tax, service and discounts: the bill total minus the lines
  unassigned: number // lines nobody is marked on
}

/** `total` is the bill's final figure in paise, or null to use the lines as they are. */
export function splitBill(lines: BillLine[], total: number | null): Split {
  const food: Record<string, number> = {}
  let items = 0
  let unassigned = 0
  for (const line of lines) {
    const paise = paiseOf(line.amount)
    items += paise
    const parts = shareOut(paise, line.who)
    if (!Object.keys(parts).length) unassigned += paise
    for (const [id, p] of Object.entries(parts)) food[id] = (food[id] ?? 0) + p
  }
  const extra = total === null ? 0 : total - items
  // Extras follow what each person had. With nothing assigned yet there is nobody to give them to.
  const each = { ...food }
  for (const [id, p] of Object.entries(shareOut(extra, food))) each[id] += p
  return { each, items, extra, unassigned }
}

/** Who pays whom, given what each person paid at the till and what their share came to. Fewest moves for small groups: biggest debt to biggest credit first. */
export function settle(paid: Record<string, number>, owes: Record<string, number>): { from: string; to: string; paise: number }[] {
  const ids = [...new Set([...Object.keys(paid), ...Object.keys(owes)])].sort()
  const net = ids.map((id) => ({ id, left: (paid[id] ?? 0) - (owes[id] ?? 0) }))
  const moves = []
  for (;;) {
    net.sort((a, b) => a.left - b.left)
    const debtor = net[0]
    const creditor = net[net.length - 1]
    const paise = Math.min(-debtor?.left, creditor?.left)
    if (!(paise > 0)) return moves
    moves.push({ from: debtor.id, to: creditor.id, paise })
    debtor.left += paise
    creditor.left -= paise
  }
}
