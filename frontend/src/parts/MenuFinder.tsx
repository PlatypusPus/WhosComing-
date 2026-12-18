import { useEffect, useState } from 'react'
import { api, messageOf } from '../api'
import { linesOf } from '../lib/parse'
import type { MenuFound } from '../types'

const siteOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'the page'
  }
}

/** Offers the menu kept for this restaurant, or reads one from a link with Gemini. */
export default function MenuFinder({ place, onFound }: { place: string; onFound: (lines: string, what: string) => void }) {
  const [saved, setSaved] = useState<MenuFound | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')

  useEffect(() => {
    if (place.trim().length < 3) return
    let live = true
    api.savedMenu(place).then((m) => live && setSaved(m), () => {}) // none saved is the usual case
    return () => { live = false }
  }, [place])

  const read = async () => {
    setBusy(true)
    setSaid('Reading the menu. This takes a few seconds.')
    try {
      const menu = await api.readMenu(place || 'Unnamed place', url.trim())
      onFound(linesOf(menu.dishes), `Gemini read ${siteOf(url)} and found`)
      setSaid(`Check each price and diet against ${siteOf(url)}. Gemini can misread a page.`)
      setUrl('')
    } catch (err) {
      setSaid(messageOf(err))
    }
    setBusy(false)
  }

  return (
    <div className="menu-finder">
      {saved && (
        <div className="saved-menu">
          <p>
            <b>A menu for this restaurant is saved</b>: {saved.dishes.length} dishes, {saved.source === 'organiser' ? 'from another organiser' : `read from ${siteOf(saved.url)}`} on {saved.saved_on}. Prices may have changed.
          </p>
          <button type="button" className="button quiet" onClick={() => { onFound(linesOf(saved.dishes), 'Added the saved menu with'); setSaved(null) }}>
            Use the saved menu
          </button>
        </div>
      )}
      <label htmlFor="menu-link">Or read the menu from a link</label>
      <div className="menu-link-row">
        <input id="menu-link" type="url" inputMode="url" placeholder="https://restaurant.com/menu" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="button quiet" disabled={busy || !/^https:\/\/\S{4,}/.test(url.trim())} onClick={read}>
          {busy ? 'Reading' : 'Read the menu'}
        </button>
      </div>
      <p className="hint" role="status">{said || "The restaurant's own menu page or PDF. Only the link is sent to Google's Gemini, nothing about your event."}</p>
    </div>
  )
}
