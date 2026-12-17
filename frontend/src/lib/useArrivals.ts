// Plays changes to an event as movement: people travel from where they were to where they are now.
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react'
import type { EventView } from '../types'
import { receive, step, still, type Scene } from './arrivals'
import { clear, peek } from './handoff'

interface Shot {
  box: DOMRect
  figure: DOMRect
  section: string
}

const NOBODY: string[] = []

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function photograph(root: HTMLElement) {
  const shots = new Map<string, Shot>()
  for (const item of root.querySelectorAll<HTMLElement>('[data-pid]')) {
    const figure = item.querySelector('.figure')
    if (!figure) continue
    shots.set(item.dataset.pid!, {
      box: item.getBoundingClientRect(),
      figure: figure.getBoundingClientRect(),
      section: item.dataset.section!,
    })
  }
  return shots
}

function move(root: HTMLElement, before: Map<string, Shot>) {
  const items = [...root.querySelectorAll<HTMLElement>('[data-pid]')]
  // Stop earlier slides first, so the new resting places are measured correctly.
  for (const item of items) for (const a of item.getAnimations()) if (a.id === 'slide') a.cancel()
  const after = photograph(root)

  for (const item of items) {
    const old = before.get(item.dataset.pid!)
    const now = after.get(item.dataset.pid!)
    if (!now) continue
    if (!old) {
      item.animate({ opacity: [0, 1] }, 300)
      continue
    }
    if (old.section === now.section) {
      const x = old.box.left - now.box.left
      const y = old.box.top - now.box.top
      if (x || y)
        item.animate({ transform: [`translate(${x}px, ${y}px)`, 'none'] }, { id: 'slide', duration: 450, easing: 'cubic-bezier(.3,.9,.3,1)' })
      continue
    }
    // A change of section: the figure walks over, and the words and the food follow.
    const x = old.figure.left - now.figure.left
    const y = old.figure.top - now.figure.top
    const size = old.figure.width / now.figure.width
    item.animate({ zIndex: [5, 5] }, 850)
    // In front of the table while walking, behind it once seated.
    item.querySelector('.seat-figure')?.animate({ zIndex: [3, 3] }, 620)
    item.querySelector('.figure')!.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${size})`, easing: 'cubic-bezier(.5,0,.6,1)' },
        { transform: `translate(${x * 0.4}px, ${y * 0.4 - 28}px) scale(1.35)`, offset: 0.55, easing: 'cubic-bezier(.3,.6,.4,1)' },
        { transform: 'translateY(5px) scale(1.06, .92)', offset: 0.86 },
        { transform: 'none' },
      ],
      { duration: 850 },
    )
    item.querySelector('.words')?.animate({ opacity: [0, 1] }, { duration: 300, delay: 500, fill: 'backwards' })
    item.querySelector('.food')?.animate(
      { transform: ['scale(0)', 'scale(1.25)', 'scale(1)'] },
      { duration: 380, delay: 680, fill: 'backwards', easing: 'ease-out' },
    )
  }
}

export function useArrivals(id: string, event: EventView | null, root: RefObject<HTMLElement | null>) {
  // After a guest answers, start from the event as it was before their answer.
  const [parcel] = useState(() => peek(id))
  const [held, setHeld] = useState(parcel !== null)
  const [scene, setScene] = useReducer(
    (_: Scene | null, next: Scene | null) => next,
    parcel && still(parcel.before),
  )
  const shots = useRef<Map<string, Shot> | null>(null)
  const show = useCallback(
    (next: Scene) => {
      if (root.current && !calm()) shots.current = photograph(root.current)
      setScene(next)
    },
    [root],
  )

  useEffect(() => {
    if (!held) return
    const timer = window.setTimeout(() => {
      clear()
      setHeld(false)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [held])

  const latest = event ?? (held ? null : (parcel?.after ?? null))
  useEffect(() => {
    if (held || !latest || scene?.target === latest) return
    show(scene ? receive(scene, latest, !calm()) : still(latest))
  }, [held, latest, scene, show])

  const waiting = scene?.pending.length ?? 0
  useEffect(() => {
    if (!scene || !waiting) return
    // About 0.65 seconds each, faster for a big crowd so that nobody waits long.
    const timer = window.setTimeout(() => show(step(scene)), Math.max(200, Math.min(650, 8000 / waiting)))
    return () => window.clearTimeout(timer)
  }, [scene, waiting, show])

  useLayoutEffect(() => {
    if (root.current && shots.current) move(root.current, shots.current)
    shots.current = null
  }, [scene, root])

  return { view: scene?.view ?? null, seated: scene?.seated ?? NOBODY, settled: !held && waiting === 0 }
}
