// Keeps half-finished answers in this browser, so a refresh, or a phone that drops the tab
// while someone copies a menu from another app, loses nothing. Kept for 3 days.
import { useEffect, useRef, useState } from 'react'

const PREFIX = 'whos-coming-draft:'
const DAYS = 3

interface Kept<T> {
  value: T
  at: number
}

function read<T>(key: string): T | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept<T> | null
    if (kept && Date.now() - kept.at < DAYS * 86_400_000) return kept.value
    localStorage.removeItem(key)
  } catch {
    // Storage is blocked, or the value is from an older version. Start fresh.
  }
  return undefined
}

/** Like useState, but kept in this browser under `name`. An empty name keeps nothing. */
export function useDraft<T>(name: string, initial: T) {
  const key = PREFIX + name
  const [value, setValue] = useState<T>(() => (name ? read<T>(key) : undefined) ?? initial)
  const first = useRef<{ value: T } | null>({ value })
  useEffect(() => {
    if (!name || value === first.current?.value) return // nothing changed yet, so nothing to keep
    first.current = null // changed once, so from now on every value is kept, even the first one again
    try {
      localStorage.setItem(key, JSON.stringify({ value, at: Date.now() }))
    } catch {
      // Storage is blocked or full. The page still works until it is reloaded.
    }
  }, [name, key, value])
  return [value, setValue] as const
}

/** Clears every draft whose name starts with `start`: by default the create page's. */
export function clearDraft(start = 'create:') {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX + start)) localStorage.removeItem(key)
  } catch {
    // Nothing was saved, so there is nothing to clear.
  }
}
