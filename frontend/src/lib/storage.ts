// What this browser remembers about an event. Tokens stay here and never go in an address.
import { useSyncExternalStore } from 'react'

export interface Saved {
  title?: string
  organiser?: string
  unlock?: string
  me?: string
  people?: Record<string, string>
  notes?: Record<string, string>
  /** A join that was sent but not answered yet. Sending the same token again is safe. */
  trying?: { who: string; token: string }
  at?: number
}

const PREFIX = 'whos-coming:'
const CHANGED = 'whos-coming-changed'
// Used when the browser blocks storage, so the visit still works until the tab closes.
const memory = new Map<string, string>()

function raw(id: string): string {
  try {
    return localStorage.getItem(PREFIX + id) ?? memory.get(id) ?? '{}'
  } catch {
    return memory.get(id) ?? '{}'
  }
}

function parse(text: string): Saved {
  try {
    return JSON.parse(text) as Saved
  } catch {
    return {}
  }
}

export const recall = (id: string) => parse(raw(id))

/** 256 random bits, written with letters, numbers, - and _. */
export const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function remember(id: string, change: Saved) {
  const old = recall(id)
  const next = JSON.stringify({
    ...old,
    ...change,
    people: { ...old.people, ...change.people },
    notes: { ...old.notes, ...change.notes },
    at: Date.now(),
  })
  memory.set(id, next)
  try {
    localStorage.setItem(PREFIX + id, next)
  } catch {
    // The in-memory copy above is enough for this visit.
  }
  window.dispatchEvent(new Event(CHANGED))
}

export function savedEvents(): { id: string; saved: Saved }[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length))
      .map((id) => ({ id, saved: recall(id) }))
      .filter((e) => e.saved.title)
      .sort((a, b) => (b.saved.at ?? 0) - (a.saved.at ?? 0))
      .slice(0, 5)
  } catch {
    return []
  }
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGED, listener)
    window.removeEventListener('storage', listener)
  }
}

export const useSaved = (id: string): Saved => parse(useSyncExternalStore(subscribe, () => raw(id)))
