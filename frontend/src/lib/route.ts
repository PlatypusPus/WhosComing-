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

export function go(path: string) {
  window.history.pushState(null, '', path)
  window.scrollTo(0, 0)
  window.dispatchEvent(new Event(MOVED))
}

export const eventPath = (id: string, page = '') => `/e/${encodeURIComponent(id)}${page && `/${page}`}`
export const inviteLink = (id: string) => window.location.origin + eventPath(id, 'answer')
