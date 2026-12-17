// Keeps one event fresh: asks every 3 seconds, one request at a time, only while the tab is visible.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf, statusOf } from '../api'
import type { EventView } from '../types'

const EVERY = 3000

export type Problem = { kind: 'missing' } | { kind: 'failed'; message: string }

export function useEvent(id: string) {
  const [event, setEvent] = useState<EventView | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  // Goes up when a save returns a newer event, so a slower, older reply is dropped.
  const version = useRef(0)
  const askNow = useRef(() => {})

  const accept = useCallback((next: EventView) => {
    setProblem(null)
    setEvent((old) => (old && JSON.stringify(old) === JSON.stringify(next) ? old : next))
  }, [])

  const apply = useCallback(
    (next: EventView) => {
      version.current++
      accept(next)
    },
    [accept],
  )

  useEffect(() => {
    let stopped = false
    let busy = false
    let again = false
    let timer = 0

    async function ask() {
      window.clearTimeout(timer)
      if (busy) {
        again = true
        return
      }
      if (stopped || document.hidden) return
      busy = true
      again = false
      const started = version.current
      let missing = false
      try {
        const next = await api.event(id)
        if (!stopped && started === version.current) accept(next)
      } catch (error) {
        missing = statusOf(error) === 404
        if (!stopped) setProblem(missing ? { kind: 'missing' } : { kind: 'failed', message: messageOf(error) })
      }
      busy = false
      if (!stopped && !missing) timer = window.setTimeout(ask, again ? 0 : EVERY)
    }

    askNow.current = ask
    ask()
    document.addEventListener('visibilitychange', ask)
    window.addEventListener('online', ask)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', ask)
      window.removeEventListener('online', ask)
    }
  }, [id, accept])

  const refresh = useCallback(() => askNow.current(), [])
  return { event, problem, apply, refresh }
}
