import { useState, type MouseEvent } from 'react'
import { useDraft } from '../lib/draft'
import { quantity, rupees } from '../lib/format'
import { blankDish, isBlank, parseMenu, type DishDraft } from '../lib/parse'
import type { Diet } from '../types'
import { DietMark } from './Food'
import MenuFinder from './MenuFinder'

const SIZES = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40]

const SAMPLE = `Chicken biryani 240 nonveg feeds 1.5
Mutton curry 320 nonveg feeds 1.5
Paneer curry 220 veg feeds 1.5
Veg biryani 180 veg
Dal rice 120 jain
Jeera aloo 140 veg feeds 1.5`

const DIETS = { veg: 'veg', nonveg: 'non-veg', jain: 'Jain' }
const ready = (d: DishDraft) => !!(d.name.trim() && d.price && d.diet)

export default function MenuEditor({ rows, onChange, draft = '', place, onSample }: { rows: DishDraft[]; onChange: (rows: DishDraft[]) => void; draft?: string; place?: string; onSample?: () => void }) {
  const [text, setText] = useDraft(draft, '') // pasted text not yet turned into dishes
  const [said, setSaid] = useState('')
  // Dishes being edited. A dish that still needs something starts open.
  const [open, setOpen] = useState(() => rows.filter((r) => !ready(r)).map((r) => r.id))
  const [focus, setFocus] = useState('') // the dish that was just opened or closed
  const used = rows.filter((r) => !isBlank(r))

  const add = (pasted: string, what: string) => {
    const found = parseMenu(pasted).slice(0, 40 - used.length)
    if (!found.length) return setSaid('No dishes found. Put one dish on each line.')
    onChange([...used, ...found])
    const unfinished = found.filter((d) => !ready(d))
    const unsure = unfinished.length
    setOpen([...open, ...unfinished.map((d) => d.id)])
    setFocus('')
    setSaid(
      `${what} ${found.length} ${found.length === 1 ? 'dish' : 'dishes'}.` +
        (unsure ? ` ${unsure} still ${unsure === 1 ? 'needs' : 'need'} a price or a diet.` : ''),
    )
    setText('')
  }
  const edit = (id: string, change: Partial<DishDraft>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...change } : r)))
  const remove = (id: string) => onChange(rows.filter((r) => r.id !== id))
  const addOne = () => {
    const dish = blankDish()
    onChange([...rows, dish])
    setOpen([...open, dish.id])
    setFocus(dish.id)
  }
  const done = (row: DishDraft, e: MouseEvent<HTMLButtonElement>) => {
    if (isBlank(row)) return remove(row.id)
    const fields = e.currentTarget.closest('li')!.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')
    if (![...fields].every((f) => f.reportValidity())) return
    setOpen(open.filter((id) => id !== row.id))
    setFocus(row.id)
  }

  return (
    <div className="menu-editor">
      {place !== undefined && <MenuFinder place={place} onFound={add} />}
      <div className="paste">
        <label htmlFor="menu-paste">Type or paste dishes, one on each line</label>
        <textarea
          id="menu-paste" ref={(box) => box?.setCustomValidity(text.trim() ? 'Press "Add these dishes" first, or clear this box.' : '')}
          aria-describedby="menu-paste-hint" rows={3} value={text}
          placeholder={'Paneer curry 220 veg\nChicken biryani 240 nonveg'}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="hint" id="menu-paste-hint">
          Name, price, then veg, nonveg or jain. Add "feeds 1.5" if a dish is bigger than one portion.
        </p>
        <div className="button-row">
          <button type="button" className="button quiet" disabled={!text.trim()} onClick={() => add(text, 'Added')}>
            Add these dishes
          </button>
          {!used.length && (
            <button type="button" className="button quiet" onClick={() => { add(SAMPLE, 'Added the sample menu with'); onSample?.() }}>
              Use a sample menu
            </button>
          )}
        </div>
        <p role="status" className="said">{said}</p>
      </div>

      <ul className={rows.length ? 'menu-card' : undefined}>
        {rows.map((row, i) => {
          const needed = !isBlank(row)
          const label = row.name.trim() || `dish ${i + 1}`
          if (!open.includes(row.id))
            return (
              <li key={row.id} className="menu-line">
                <button type="button" className="menu-dish" autoFocus={focus === row.id} onClick={() => { setOpen([...open, row.id]); setFocus(row.id) }}>
                  {row.diet && <DietMark diet={row.diet} />}
                  <span className="menu-name">
                    <b>{row.name}</b>
                    <small><span className="sr-only">{DIETS[row.diet || 'veg']}, </span>feeds {quantity(row.quarters)}</small>
                  </span>
                  <b>{rupees(Number(row.price) * 100)}</b>
                  <span className="menu-edit">Edit</span>
                </button>
                <button type="button" className="remove" aria-label={`Remove ${label}`} onClick={() => remove(row.id)}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
                </button>
              </li>
            )
          return (
            <li key={row.id} className="dish-row">
              <label className="dish-name">
                Dish
                <input name="dish" autoFocus={focus === row.id} value={row.name} maxLength={40} required={needed} onChange={(e) => edit(row.id, { name: e.target.value })} />
              </label>
              <label>
                Price, ₹
                <input
                  name="price" type="number" inputMode="numeric" min={0} max={100000} step={1} required={needed}
                  value={row.price} onChange={(e) => edit(row.id, { price: e.target.value })}
                />
              </label>
              <label>
                People fed
                <select name="feeds" value={row.quarters} onChange={(e) => edit(row.id, { quarters: Number(e.target.value) })}>
                  {(SIZES.includes(row.quarters) ? SIZES : [...SIZES, row.quarters].sort((a, b) => a - b)).map((q) => (
                    <option key={q} value={q}>{quantity(q)}</option>
                  ))}
                </select>
              </label>
              <label>
                Diet
                <select name="diet" value={row.diet} required={needed} onChange={(e) => edit(row.id, { diet: e.target.value as Diet })}>
                  <option value="" disabled>Choose</option>
                  <option value="veg">Veg</option>
                  <option value="nonveg">Non-veg</option>
                  <option value="jain">Jain</option>
                </select>
              </label>
              <button
                type="button" className="remove" aria-label={`Remove ${label}`}
                onClick={() => remove(row.id)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
              </button>
              <button type="button" className="button quiet small dish-done" onClick={(e) => done(row, e)}>Done</button>
            </li>
          )
        })}
      </ul>
      {rows.length < 40 && (
        <button type="button" className="button quiet" onClick={addOne}>
          Add one dish
        </button>
      )}
    </div>
  )
}
