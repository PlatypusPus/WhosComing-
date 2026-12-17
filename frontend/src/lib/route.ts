import { useSyncExternalStore } from 'react'

const MOVED = 'whos-coming-moved'

function subscribe(listener: () => void) {
  window.addEventListener('popstate', listener)
  window.addEventListener(MOVED, listener)
  return () => {
    window.removeEventListener('popstate', listener)
    window.removeEventListener(MOVED, listener)
  }
}

export const usePath = () => useSyncExternalStore(subscribe, () => window.location.pathname)

let moved = false
/** True once the person has moved between pages, as opposed to opening one directly. */
export const hasMoved = () => moved
/** For a page that swaps itself for another one without a new address. */
export const markMoved = () => {
  moved = true
}

export function go(path: string) {
  moved = true
  window.history.pushState(null, '', path)
  window.scrollTo(0, 0)
  window.dispatchEvent(new Event(MOVED))
}

export const eventPath = (id: string, page = '') => `/e/${encodeURIComponent(id)}${page && `/${page}`}`
export const inviteLink = (id: string) => window.location.origin + eventPath(id, 'answer')
