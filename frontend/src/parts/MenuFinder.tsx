import { useEffect, useState } from 'react'
import { api, messageOf } from '../api'
import { linesOf } from '../lib/parse'
import type { MenuFound } from '../types'

/** The photo as a JPEG at most 1600 pixels long, in base64: small enough to send quickly, sharp enough to read. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file) // turned the right way up from the photo's own data
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
}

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

  const photo = async (file: File) => {
    setBusy(true)
    setSaid('Reading the photo. This takes a few seconds.')
    try {
      const menu = await api.readMenuPhoto(place || 'Unnamed place', await shrink(file))
      onFound(linesOf(menu.dishes), 'Gemini read the photo and found')
      setSaid('Check each price and diet against the photo. Another page? Add another photo.')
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
            <b>A menu for this restaurant is saved</b>: {saved.dishes.length} dishes, {saved.source === 'organiser' ? 'from another organiser' : saved.source === 'photo' ? 'read from a photo' : `read from ${siteOf(saved.url)}`} on {saved.saved_on}. Prices may have changed.
          </p>
          <button type="button" className="button quiet" onClick={() => { onFound(linesOf(saved.dishes), 'Added the saved menu with'); setSaved(null) }}>
            Use the saved menu
          </button>
        </div>
      )}
      <label className="button quiet menu-photo">
        {busy ? 'Reading' : 'Take a photo of the menu'}
        <input type="file" accept="image/*" className="sr-only" disabled={busy}
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void photo(file) }} />
      </label>
      <p className="hint">Or pick a screenshot, such as a menu photo from the restaurant's Google Maps page.</p>
      <label htmlFor="menu-link">Or read the menu from a link</label>
      <div className="menu-link-row">
        <input id="menu-link" type="url" inputMode="url" placeholder="https://restaurant.com/menu" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="button quiet" disabled={busy || !/^https:\/\/\S{4,}/.test(url.trim())} onClick={read}>
          {busy ? 'Reading' : 'Read the menu'}
        </button>
      </div>
      <p className="hint" role="status">{said || "The restaurant's own menu page or PDF. Only the link or photo is sent to Google's Gemini, nothing about your event. A menu you read is saved for the next organiser who picks this restaurant."}</p>
    </div>
  )
}
