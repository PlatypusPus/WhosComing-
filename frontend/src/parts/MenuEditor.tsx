import { useState } from 'react'
import { quantity } from '../lib/format'
import { blankDish, isBlank, parseMenu, type DishDraft } from '../lib/parse'
import type { Diet } from '../types'

const SIZES = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40]

const SAMPLE = `Chicken biryani 240 nonveg feeds 1.5
Mutton curry 320 nonveg feeds 1.5
Paneer curry 220 veg feeds 1.5
Veg biryani 180 veg
Dal rice 120 jain
Jeera aloo 140 veg feeds 1.5`

export default function MenuEditor({ rows, onChange }: { rows: DishDraft[]; onChange: (rows: DishDraft[]) => void }) {
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const used = rows.filter((r) => !isBlank(r))

  const add = (pasted: string, what: string) => {
    const found = parseMenu(pasted).slice(0, 40 - used.length)
    if (!found.length) return setSaid('No dishes found. Put one dish on each line.')
    onChange([...used, ...found])
    const unsure = found.filter((d) => !d.diet || !d.price).length
    setSaid(
      `${what} ${found.length} ${found.length === 1 ? 'dish' : 'dishes'}.` +
        (unsure ? ` ${unsure} still ${unsure === 1 ? 'needs' : 'need'} a price or a diet.` : ''),
    )
    setText('')
  }
  const edit = (id: string, change: Partial<DishDraft>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...change } : r)))

  return (
    <div className="menu-editor">
      <div className="paste">
        <label htmlFor="menu-paste">Type or paste dishes, one on each line</label>
        <textarea
          id="menu-paste" aria-describedby="menu-paste-hint" rows={3} value={text}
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
            <button type="button" className="button quiet" onClick={() => add(SAMPLE, 'Added the sample menu with')}>
              Use a sample menu
            </button>
          )}
        </div>
        <p role="status" className="said">{said}</p>
      </div>

      <ul className="dish-rows">
        {rows.map((row, i) => {
          const needed = !isBlank(row)
          const label = row.name.trim() || `dish ${i + 1}`
          return (
            <li key={row.id} className="dish-row">
              <label className="dish-name">
                Dish
                <input name="dish" value={row.name} maxLength={40} required={needed} onChange={(e) => edit(row.id, { name: e.target.value })} />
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
                onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
              </button>
            </li>
          )
        })}
      </ul>
      {rows.length < 40 && (
        <button type="button" className="button quiet" onClick={() => onChange([...rows, blankDish()])}>
          Add one dish
        </button>
      )}
    </div>
  )
}
