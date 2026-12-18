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
  return { lines, total: hit ? rupeesOf(hit.match(MONEY)![1]) : '' }
}
