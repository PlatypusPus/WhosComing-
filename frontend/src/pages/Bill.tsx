import { useEffect, useState } from 'react'
import { paiseOf, splitBill, type BillLine } from '../lib/bill'
import { rupees, titleOf } from '../lib/format'
import { eventPath } from '../lib/route'
import { useEvent } from '../lib/useEvent'
import { CopyButton, Link, NoEvent, PageTitle, TopBar } from '../parts/Bits'
import type { EventView } from '../types'

const KEY = 'whos-coming-bill:'
interface Kept {
  lines: BillLine[]
  total: string
}

let made = 0
const newId = () => `${Date.now().toString(36)}-${made++}`
const amountOf = (paise: number) => String(paise / 100)

/** Starts from the confirmed order: each dish is split by what each person was planned to eat. */
function start(event: EventView): Kept {
  try {
    const kept = localStorage.getItem(KEY + event.id)
    if (kept) return JSON.parse(kept) as Kept
  } catch {
    // Nothing kept. Start fresh.
  }
  const plan = event.plan_confirmed ? event.plan : null
  if (!plan) return { lines: [{ id: newId(), name: '', amount: '', who: {} }], total: '' }
  return {
    lines: plan.lines.map((l) => ({
      id: newId(),
      name: `${l.count} x ${l.name}`,
      amount: amountOf(l.cost_paise),
      who: Object.fromEntries(
        plan.shares.flatMap((s) => s.portions.filter((p) => p.dish_id === l.dish_id).map((p) => [s.person_id, p.quarters])),
      ),
    })),
    total: amountOf(plan.total_paise),
  }
}

function Photo() {
  const [url, setUrl] = useState('')
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <section className="bill-photo">
      <label className="button quiet">
        {url ? 'Take another photo' : 'Take a photo of the bill'}
        <input
          type="file" accept="image/*" capture="environment" className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) setUrl(URL.createObjectURL(file))
          }}
        />
      </label>
      {url && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Your photo of the bill. Opens full size." /></a>}
      <p className="hint">The photo stays on this phone and is never sent anywhere. Copy the amounts from it into the lines below.</p>
    </section>
  )
}

function Split({ event }: { event: EventView }) {
  const [kept, setKept] = useState(() => start(event))
  useEffect(() => {
    try {
      localStorage.setItem(KEY + event.id, JSON.stringify(kept))
    } catch {
      // Storage is blocked. The split still works until the page closes.
    }
  }, [event.id, kept])

  const { lines, total } = kept
  const coming = event.people.filter((p) => p.status === 'in')
  const people = coming.length ? coming : event.people
  const nameOf = (id: string) => event.people.find((p) => p.id === id)?.name ?? 'Someone'
  const split = splitBill(lines, total.trim() ? paiseOf(total) : null)
  const billTotal = total.trim() ? paiseOf(total) : split.items
  const shares = Object.entries(split.each).filter(([, p]) => p !== 0)

  const setLines = (next: BillLine[]) => setKept({ ...kept, lines: next })
  const change = (id: string, part: Partial<BillLine>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...part } : l)))
  // Changing who shared a line makes it an equal split between them.
  const toggle = (line: BillLine, person: string) => {
    const who = Object.fromEntries(Object.keys(line.who).filter((k) => line.who[k] > 0).map((k) => [k, 1]))
    if (who[person]) delete who[person]
    else who[person] = 1
    change(line.id, { who })
  }
  const message = [
    `${event.title}: the bill is ${rupees(billTotal)}.`,
    ...shares.map(([id, p]) => `${nameOf(id)}: ${rupees(p)}`),
    event.host_is_treating ? `${event.host_name} is treating, so this is only for the record.` : '',
  ].filter(Boolean).join('\n')

  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      <Photo />

      <fieldset>
        <legend>What was on the bill?</legend>
        <ul className="bill-edit">
          {lines.map((line) => {
            const equal = Object.values(line.who).every((w) => w === 1)
            const count = Object.values(line.who).filter((w) => w > 0).length
            return (
              <li key={line.id} className="bill-item">
                <div className="bill-item-top">
                  <label className="bill-item-name">
                    <span className="sr-only">Item</span>
                    <input value={line.name} placeholder="Item" maxLength={80} onChange={(e) => change(line.id, { name: e.target.value })} />
                  </label>
                  <label className="bill-item-amount">
                    <span className="sr-only">Amount for {line.name || 'this item'}, ₹</span>
                    <input type="number" inputMode="decimal" min={0} step="any" placeholder="₹" value={line.amount}
                      onChange={(e) => change(line.id, { amount: e.target.value })} />
                  </label>
                  <button type="button" className="remove" aria-label={`Remove ${line.name || 'this item'}`} onClick={() => setLines(lines.filter((l) => l.id !== line.id))}>
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" /></svg>
                  </button>
                </div>
                <div className="pills" role="group" aria-label={`Who shared ${line.name || 'this item'}`}>
                  {people.map((p) => (
                    <button key={p.id} type="button" className="pill" aria-pressed={(line.who[p.id] ?? 0) > 0} onClick={() => toggle(line, p.id)}>{p.name}</button>
                  ))}
                </div>
                <p className="hint">
                  {!count ? 'Tap who shared this.' : count === 1 ? 'One person pays for this.' : equal ? `Split equally between ${count}.` : 'Split by how much each person ate.'}
                </p>
              </li>
            )
          })}
        </ul>
        <button type="button" className="button quiet" onClick={() => setLines([...lines, { id: newId(), name: '', amount: '', who: Object.fromEntries(people.map((p) => [p.id, 1])) }])}>
          Add an item
        </button>
      </fieldset>

      <section>
        <label className="total">
          Bill total, ₹
          <input type="number" inputMode="decimal" min={0} step="any" value={total} placeholder={amountOf(split.items)}
            onChange={(e) => setKept({ ...kept, total: e.target.value })} />
        </label>
        <p className="hint">
          The final figure on the bill, after tax, service and any discount.
          {split.extra !== 0 && ` The ${rupees(Math.abs(split.extra))} ${split.extra > 0 ? 'on top of the items' : 'discount'} is shared in proportion to what each person had.`}
        </p>
      </section>

      <section className="bill-result" aria-labelledby="split-title">
        <h2 id="split-title">Who pays what</h2>
        {split.unassigned > 0 && <p className="notice">{rupees(split.unassigned)} of items has nobody marked on it yet.</p>}
        {shares.length ? (
          <ul className="bill-lines" aria-live="polite">
            {shares.map(([id, p]) => (
              <li key={id}><span className="bill-name">{nameOf(id)}</span><span>{rupees(p)}</span></li>
            ))}
          </ul>
        ) : (
          <p>Mark who shared each item to see the split.</p>
        )}
        <div className="button-row">
          <a className="button" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <CopyButton text={message} done="Split copied" className="button quiet">Copy the split</CopyButton>
        </div>
        <button type="button" className="text-link" onClick={() => { try { localStorage.removeItem(KEY + event.id) } catch { /* nothing kept */ } setKept(start(event)) }}>
          Start the split again
        </button>
      </section>
    </form>
  )
}

export default function Bill({ id }: { id: string }) {
  const { event, problem, refresh } = useEvent(id)
  if (!event || problem?.kind === 'missing') return <NoEvent problem={problem} retry={refresh} />
  return (
    <>
      <TopBar />
      <div className="band">
        <PageTitle page={`Bill: ${event.title}`}>Split the bill</PageTitle>
        <p className="facts">{titleOf(event)}. <Link to={eventPath(id)} className="text-link">Back to the event</Link></p>
      </div>
      <main className="page">
        <Split event={event} />
      </main>
    </>
  )
}
