import { useRef, useState } from 'react'
import { api, messageOf } from '../api'
import type { PlaceFound } from '../types'

/** Type any place, or find a real restaurant and pick it. */
export default function PlaceField({ value, onChange }: { value: string; onChange: (place: string) => void }) {
  const [found, setFound] = useState<PlaceFound[]>([])
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const query = value.trim()

  const search = async () => {
    if (busy || query.length < 3) return
    setBusy(true)
    setFound([])
    setSaid('Looking for restaurants')
    try {
      const { places } = await api.findPlaces(query)
      setFound(places)
      setSaid(places.length ? 'Pick one, or keep what you typed.' : 'No restaurants found. Add the area and city, or keep what you typed.')
    } catch (err) {
      setSaid(messageOf(err))
    }
    setBusy(false)
  }
  const pick = (place: string) => {
    onChange(place)
    setFound([])
    setSaid('')
    input.current?.focus() // the button that had focus is gone
  }

  return (
    <div className="place-field">
      <label htmlFor="place">Place</label>
      <div className="add-name">
        <input
          id="place" name="place" ref={input} value={value} required maxLength={80} pattern=".*\S.*" autoComplete="off"
          enterKeyHint="search" aria-describedby="place-hint"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            void search()
          }}
        />
        <button type="button" className="button quiet" onClick={search} disabled={query.length < 3} aria-disabled={busy}>Find</button>
      </div>
      <p className="hint" id="place-hint">Type any place. To find a restaurant, type its name or a dish and an area, such as "ghee roast in Kadri". Mangalore comes first.</p>
      <p role="status" className="said">{said}</p>
      {found.length > 0 && (
        <>
          <ul className="found">
            {found.map((p) => (
              <li key={p.name + p.address}>
                <button type="button" onClick={() => pick(p.place)}>
                  <b>{p.name}</b> <span>{p.address}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">
            Found with Amazon Location Service.{' '}
            <a href="https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html" target="_blank" rel="noreferrer">Data sources (new tab)</a>
          </p>
        </>
      )}
    </div>
  )
}
