// Works out who walks in, and in what order, between two views of an event.
import type { EventView, PersonView } from '../types'

/**
 * People who are newly "in", ordered so that each one follows the person
 * they were waiting for. Two people waiting on each other go in list order.
 */
export function arrivalOrder(before: PersonView[], after: PersonView[]): string[] {
  const wasIn = new Set(before.filter((p) => p.status === 'in').map((p) => p.id))
  const inNow = after.filter((p) => p.status === 'in')
  const there = new Set(inNow.filter((p) => wasIn.has(p.id)).map((p) => p.id))
  const left = inNow.filter((p) => !wasIn.has(p.id)).sort((a, b) => +(a.answer !== 'yes') - +(b.answer !== 'yes'))
  const order: string[] = []
  while (left.length) {
    const ready = left.findIndex(
      (p) => p.answer === 'yes' || (p.needs_people.every((id) => there.has(id)) && there.size + 1 >= p.needs_total),
    )
    const [next] = left.splice(Math.max(ready, 0), 1)
    there.add(next.id)
    order.push(next.id)
  }
  return order
}

export interface Scene {
  view: EventView
  target: EventView
  pending: string[]
}

/** The new event, with everyone still on their way shown where they were. */
function hold(target: EventView, old: PersonView[], pending: string[]): EventView {
  if (!pending.length) return target
  const people = target.people.map((p) =>
    pending.includes(p.id)
      ? (old.find((o) => o.id === p.id) ?? { ...p, status: 'no_reply' as const, reason: 'No reply yet' })
      : p,
  )
  return { ...target, people, headcount: people.filter((p) => p.status === 'in').length }
}

export const still = (event: EventView): Scene => ({ view: event, target: event, pending: [] })

export function receive(scene: Scene, target: EventView, animate: boolean): Scene {
  const pending = animate ? arrivalOrder(scene.view.people, target.people) : []
  return { view: hold(target, scene.view.people, pending), target, pending }
}

export function step(scene: Scene): Scene {
  const pending = scene.pending.slice(1)
  return { ...scene, pending, view: hold(scene.target, scene.view.people, pending) }
}
