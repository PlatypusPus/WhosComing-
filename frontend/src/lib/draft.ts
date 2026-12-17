// Keeps a half-finished event while this tab is open. Phones often reload a tab after
// someone switches to another app, for example to copy a menu.
import { useEffect, useState } from 'react'

const PREFIX = 'whos-coming-draft:'

export function useDraft<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = sessionStorage.getItem(PREFIX + name)
      return saved === null ? initial : (JSON.parse(saved) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(PREFIX + name, JSON.stringify(value))
    } catch {
      // Storage is blocked or full. The page still works until it is reloaded.
    }
  }, [name, value])
  return [value, setValue] as const
}

export function clearDraft() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
  } catch {
    // Nothing was saved, so there is nothing to clear.
  }
}
