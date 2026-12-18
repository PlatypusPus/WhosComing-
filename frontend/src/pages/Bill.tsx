import { useEffect, useState } from 'react'
import { paiseOf, settle, splitBill, type BillLine } from '../lib/bill'
import { inkLevel, readBill, rowsOf, scoreOf, type ReadBill } from '../lib/receipt'
import { rupees, titleOf } from '../lib/format'
import { eventPath } from '../lib/route'
import { useEvent } from '../lib/useEvent'
import { CopyButton, Link, NoEvent, PageTitle, TopBar } from '../parts/Bits'
import type { EventView } from '../types'

const KEY = 'whos-coming-bill:'
interface OneBill {
  id: string
  lines: BillLine[]
  total: string
  paidBy: string // who paid at the till, '' if not said
}

let made = 0
const newId = () => `${Date.now().toString(36)}-${made++}`
const amountOf = (paise: number) => String(paise / 100)
const blank = (): OneBill => ({ id: newId(), lines: [], total: '', paidBy: '' })

/** Starts from the confirmed order: each dish is split by what each person was planned to eat. */
function start(event: EventView): OneBill[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY + event.id) ?? 'null')
    if (Array.isArray(kept)) return kept
    if (kept?.lines) return [{ ...blank(), ...kept }] // kept by the first version, which had one bill
  } catch {
    // Nothing kept. Start fresh.
  }
  const plan = event.plan_confirmed ? event.plan : null
  if (!plan) return [blank()]
  return [{
    ...blank(),
    lines: plan.lines.map((l) => ({
      id: newId(),
      name: `${l.count} x ${l.name}`,
      amount: amountOf(l.cost_paise),
      who: Object.fromEntries(
        plan.shares.flatMap((s) => s.portions.filter((p) => p.dish_id === l.dish_id).map((p) => [s.person_id, p.quarters])),
      ),
    })),
    total: amountOf(plan.total_paise),
  }]
}

/** Turns the photo grey and about 1800 pixels wide, then, if asked, pure black and white. */
function prepare(img: ImageBitmap, blackAndWhite: boolean) {
  const scale = Math.min(2, 1800 / img.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.filter = 'grayscale(1) contrast(1.6)'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  if (!blackAndWhite) return canvas
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const px = data.data
  const hist = Array<number>(256).fill(0)
  for (let i = 0; i < px.length; i += 4) hist[px[i]]++
  const level = inkLevel(hist)
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = px[i] > level ? 255 : 0
  ctx.putImageData(data, 0, 0)
  return canvas
}

/**
 * Reads the photo on this phone with Tesseract.js. The files come from this site, so the photo goes nowhere.
 * Two tries, measured on real bills: black and white with automatic layout, then the grey photo read as one block.
 * The second runs only when the first does not add up.
 */
async function readPhoto(file: File) {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false })
  const img = await createImageBitmap(file) // turned the right way up from the photo's own data
  const read = async (image: HTMLCanvasElement, layout: string) => {
    await worker.setParameters({ tessedit_pageseg_mode: layout as never, user_defined_dpi: '300' })
    const { blocks } = (await worker.recognize(image, {}, { blocks: true })).data
    return readBill(rowsOf((blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))))
  }
  try {
    const first = await read(prepare(img, true), '3')
    if (scoreOf(first) === 3) return first
    const second = await read(prepare(img, false), '6')
    return scoreOf(second) > scoreOf(first) ? second : first
  } finally {
    await worker.terminate()
  }
}

function Photo({ onRead }: { onRead: (found: ReadBill) => void }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState('')
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  const take = async (file: File) => {
    setUrl(URL.createObjectURL(file))
    setState('Reading the bill. This takes a few seconds.')
    try {
      const found = await readPhoto(file)
      if (found.lines.length) onRead(found)
      setState(found.lines.length
        ? `Found ${found.lines.length} ${found.lines.length === 1 ? 'item' : 'items'}${found.total ? ` and a total of ₹${found.total}` : ''}. Check them against the photo.`
        : 'No prices found. It may be an order ticket, not a bill. Type the items in below.')
    } catch {
      setState('Could not read this photo. Type the items in below.')
    }
  }
  return (
    <div className="bill-photo">
      <label className="button quiet">
        {url ? 'Take another photo' : 'Take a photo of the bill'}
        <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={state.startsWith('Reading')}
          onChange={(e) => { const file = e.target.files?.[0]; if (file) void take(file) }} />
      </label>
      {url && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Your photo of the bill. Opens full size." /></a>}
      <p className="hint" aria-live="polite">{state || 'The photo is read on this phone and never sent anywhere.'}</p>
    </div>
  )
}

function Split({ event }: { event: EventView }) {
  const [bills, setBills] = useState(() => start(event))
  useEffect(() => {
    try {
      localStorage.setItem(KEY + event.id, JSON.stringify(bills))
    } catch {
      // Storage is blocked. The split still works until the page closes.
    }
  }, [event.id, bills])

  const coming = event.people.filter((p) => p.status === 'in')
  const people = coming.length ? coming : event.people
  const nameOf = (id: string) => event.people.find((p) => p.id === id)?.name ?? 'Someone'
  const everyone = () => Object.fromEntries(people.map((p) => [p.id, 1]))

  const splits = bills.map((b) => splitBill(b.lines, b.total.trim() ? paiseOf(b.total) : null))
  const totalOf = (i: number) => (bills[i].total.trim() ? paiseOf(bills[i].total) : splits[i].items)
  const each: Record<string, number> = {}
  const paid: Record<string, number> = {}
  splits.forEach((sp, i) => {
    for (const [id, p] of Object.entries(sp.each)) each[id] = (each[id] ?? 0) + p
    if (bills[i].paidBy) paid[bills[i].paidBy] = (paid[bills[i].paidBy] ?? 0) + totalOf(i)
  })
  const shares = Object.entries(each).filter(([, p]) => p !== 0)
  const allPaid = bills.every((b) => b.paidBy)
  const moves = allPaid ? settle(paid, each) : []
  const grand = bills.reduce((s, _, i) => s + totalOf(i), 0)

  const setBill = (id: string, part: Partial<OneBill>) => setBills(bills.map((b) => (b.id === id ? { ...b, ...part } : b)))
  const message = [
    `${event.title}: ${bills.length > 1 ? `${bills.length} bills came to` : 'the bill is'} ${rupees(grand)}.`,
    ...shares.map(([id, p]) => `${nameOf(id)}: ${rupees(p)}`),
    ...(moves.length ? ['', 'To settle up:', ...moves.map((m) => `${nameOf(m.from)} pays ${nameOf(m.to)} ${rupees(m.paise)}`)] : []),
    event.host_is_treating ? `${event.host_name} is treating, so this is only for the record.` : '',
  ].filter((l, i, all) => l || (i > 0 && all[i - 1])).join('\n')

  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      {bills.map((bill, n) => {
        const split = splits[n]
        const setLines = (lines: BillLine[]) => setBill(bill.id, { lines })
        const change = (id: string, part: Partial<BillLine>) => setLines(bill.lines.map((l) => (l.id === id ? { ...l, ...part } : l)))
        // Changing who shared a line makes it an equal split between them.
        const toggle = (line: BillLine, person: string) => {
          const who = Object.fromEntries(Object.keys(line.who).filter((k) => line.who[k] > 0).map((k) => [k, 1]))
          if (who[person]) delete who[person]
          else who[person] = 1
          change(line.id, { who })
        }
        const title = bills.length > 1 ? `Bill ${n + 1}` : 'The bill'
        return (
          <fieldset key={bill.id} className="bill-one">
            <legend>{title}</legend>
            <Photo onRead={(found) => setBill(bill.id, {
              lines: found.lines.map((l) => ({ id: newId(), ...l, who: everyone() })),
              total: found.total || bill.total,
            })} />
            <ul className="bill-edit">
              {bill.lines.map((line) => {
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
                      <button type="button" className="remove" aria-label={`Remove ${line.name || 'this item'}`} onClick={() => setLines(bill.lines.filter((l) => l.id !== line.id))}>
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
            <button type="button" className="button quiet" onClick={() => setLines([...bill.lines, { id: newId(), name: '', amount: '', who: everyone() }])}>
              Add an item
            </button>
            <label className="total">
              {bills.length > 1 ? `Bill ${n + 1} total, ₹` : 'Bill total, ₹'}
              <input type="number" inputMode="decimal" min={0} step="any" value={bill.total} placeholder={amountOf(split.items)}
                onChange={(e) => setBill(bill.id, { total: e.target.value })} />
            </label>
            <p className="hint">
              The final figure on the bill, after tax, service and any discount.
              {split.extra !== 0 && ` The ${rupees(Math.abs(split.extra))} ${split.extra > 0 ? 'on top of the items' : 'discount'} is shared in proportion to what each person had.`}
            </p>
            {/* ponytail: 20% is a rough line; GST on food is 5 to 18 percent, plus service */}
            {split.extra > split.items * 0.2 && split.items > 0 && <p className="notice">That is more than tax and service usually add. An item may be missing from the list.</p>}
            {split.unassigned > 0 && <p className="notice">{rupees(split.unassigned)} of items has nobody marked on it yet.</p>}
            <div className="pills" role="group" aria-label={`Who paid ${title.toLowerCase()}`}>
              <span className="pills-label">Who paid?</span>
              {people.map((p) => (
                <button key={p.id} type="button" className="pill" aria-pressed={bill.paidBy === p.id}
                  onClick={() => setBill(bill.id, { paidBy: bill.paidBy === p.id ? '' : p.id })}>{p.name}</button>
              ))}
            </div>
            {bills.length > 1 && (
              <button type="button" className="text-link" onClick={() => setBills(bills.filter((b) => b.id !== bill.id))}>Remove {title.toLowerCase()}</button>
            )}
          </fieldset>
        )
      })}
      <button type="button" className="button quiet" onClick={() => setBills([...bills, blank()])}>
        Add another bill
      </button>
      <p className="hint">At a food court, each counter gives its own bill. Add one for each.</p>

      <section className="bill-result" aria-labelledby="split-title">
        <h2 id="split-title">Who pays what</h2>
        {shares.length ? (
          <ul className="bill-lines" aria-live="polite">
            {shares.map(([id, p]) => (
              <li key={id}><span className="bill-name">{nameOf(id)}</span><span>{rupees(p)}</span></li>
            ))}
          </ul>
        ) : (
          <p>Mark who shared each item to see the split.</p>
        )}
        {shares.length > 0 && (allPaid ? (
          <>
            <h3>To settle up</h3>
            {moves.length ? (
              <ul className="bill-lines settle">
                {moves.map((m) => <li key={m.from + m.to}><span className="bill-name">{nameOf(m.from)} pays {nameOf(m.to)}</span><span>{rupees(m.paise)}</span></li>)}
              </ul>
            ) : <p>Everyone paid their own share. Nothing to settle.</p>}
          </>
        ) : <p className="hint">Mark who paid each bill to see who pays whom.</p>)}
        <div className="button-row">
          <a className="button" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <CopyButton text={message} done="Split copied" className="button quiet">Copy the split</CopyButton>
        </div>
        <button type="button" className="text-link" onClick={() => { try { localStorage.removeItem(KEY + event.id) } catch { /* nothing kept */ } setBills(start(event)) }}>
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
