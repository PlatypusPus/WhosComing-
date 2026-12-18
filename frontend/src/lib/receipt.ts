// Turns the text read from a bill photo into lines and a total. The person checks them before they count.

export interface ReadBill {
  lines: { name: string; amount: string }[]
  total: string // '' when no total was found
}

const MONEY = /(\d[\d,]*[.,]\d{2})\s*\W{0,2}$/ // an amount with paise at the end of a line
const NOT_ITEM = /%|@|total|amount|gst|tax|vat|round|discount|cash|card|upi|refund|change|paid|payment|tender|balance|service|charge|saving/i
const HEADER = /particulars|description|qty|rate|price/i
// Best label first. "Total" alone comes last, and never "sub total", "before tax" or "total items".
const TOTALS = [/bill amount/i, /net amount/i, /grand total/i, /(amount|net|total) payable/i, /total due/i, /(?<!sub\s?)total(?!.*(before|items|qty))/i]

const SUB = /sub\s?total|before tax/i
const PAID = /^(cash|card|upi|paid)\b/i

const rupeesOf = (s: string) => s.replace(/,(?=\d{3})/g, '').replace(',', '.')
const clean = (s: string) => s.replace(/[^\p{L}\d&()+\-/' .]/gu, ' ').replace(/\s+/g, ' ').trim()

export function readBill(text: string): ReadBill {
  const rows = text.split('\n').map((r) => r.trim()).filter(Boolean)
  const lines: ReadBill['lines'] = []
  let named = '' // a line with a name and no amount, waiting for its price on the next line
  for (const row of rows) {
    const money = row.match(MONEY)
    if (HEADER.test(row) || NOT_ITEM.test(row)) {
      named = ''
      continue
    }
    if (!money) {
      named = /\p{L}{3}/u.test(row) ? clean(row) : ''
      continue
    }
    // The name is what comes before the numbers. A line that starts "1 Juice" names itself; one that starts with junk or numbers takes the line above.
    if (!named && !/\p{L}/u.test(row.slice(0, money.index))) continue // a lone amount, its label read on another row
    const own = clean(row.slice(0, money.index).replace(/(\s+[\d.,]+)+\s*$/, '').replace(/^\d+\s+/, ''))
    const name = /^\d+\s+\p{L}/u.test(row) || !named ? own : named
    named = ''
    if (Number(rupeesOf(money[1])) > 0) lines.push({ name: name || 'Item', amount: rupeesOf(money[1]) })
  }
  // A total smaller than the items is a misread (a subtotal read as "Tab Total: 33.32"), so the next label gets a turn.
  // With no label read, one payment line is the total, unless change was given back.
  const items = lines.reduce((s, l) => s + Number(l.amount), 0)
  const fits = (r: string) => MONEY.test(r) && Number(rupeesOf(r.match(MONEY)![1])) >= items
  const paid = /refund|change|balance/i.test(text) ? [] : rows.filter((r) => PAID.test(r) && fits(r))
  const hit = TOTALS.map((label) => rows.filter((r) => label.test(r) && fits(r)).pop()).find(Boolean) ?? (paid.length === 1 ? paid[0] : '')
  const total = hit ? rupeesOf(hit.match(MONEY)![1]) : ''
  // A subtotal above the items means an item was missed (a price printed without paise, say). Keep the money on the bill.
  const sub = rows.filter((r) => SUB.test(r) && MONEY.test(r)).map((r) => Number(rupeesOf(r.match(MONEY)![1])))
    .find((v) => v > items && (!total || v <= Number(total)))
  if (sub && sub - items >= 1) lines.push({ name: 'Not read from the photo', amount: (sub - items).toFixed(2) })
  return { lines, total }
}

export interface Box {
  text: string
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

/** The reader can read a bill's names and prices as separate columns. This puts pieces that sit side by side back on one row, left to right. */
export function rowsOf(lines: Box[]): string {
  const rows: Box[][] = []
  const mid = (b: Box) => (b.bbox.y0 + b.bbox.y1) / 2
  for (const line of [...lines].sort((a, b) => mid(a) - mid(b))) {
    const h = line.bbox.y1 - line.bbox.y0
    // ponytail: same row when the middles are within 60% of a line height. A badly tilted photo can still mix rows.
    const row = rows.find((r) => Math.abs(mid(r[0]) - mid(line)) < h * 0.6)
    if (row) row.push(line)
    else rows.push([line])
  }
  return rows.map((r) => r.sort((a, b) => a.bbox.x0 - b.bbox.x0).map((b) => b.text.trim()).join(' ')).join('\n')
}

/** How believable a reading is: a total that covers the items by up to 30 percent (tax and service) scores best. */
export function scoreOf(bill: ReadBill): number {
  const items = bill.lines.reduce((s, l) => s + Number(l.amount), 0)
  const total = Number(bill.total)
  if (!items) return 0
  if (!total) return 1
  return total >= items && total <= items * 1.3 ? 3 : 2
}

/** The grey level that best splits ink from paper (Otsu's method), from a 256-bin histogram. */
export function inkLevel(hist: number[]): number {
  const n = hist.reduce((a, b) => a + b, 0)
  const sum = hist.reduce((a, c, t) => a + t * c, 0)
  let below = 0, belowSum = 0, best = -1, level = 128
  for (let t = 0; t < 256; t++) {
    below += hist[t]
    belowSum += t * hist[t]
    const above = n - below
    if (!below || !above) continue
    const spread = below * above * (belowSum / below - (sum - belowSum) / above) ** 2
    if (spread > best) [best, level] = [spread, t]
  }
  return level
}
