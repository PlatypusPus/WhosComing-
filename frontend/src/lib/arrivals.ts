// Works out who walks in, and in what order, between two views of an event.
import type { EventView, PersonView } from '../types'

/**
 * People who are newly "in", as waves. Each person follows the people they were
 * waiting for, and people who were waiting on each other walk in together.
 */
export function arrivalWaves(before: PersonView[], after: PersonView[]): string[][] {
  const wasIn = new Set(before.filter((p) => p.status === 'in').map((p) => p.id))
  const inNow = after.filter((p) => p.status === 'in')
  const there = new Set(inNow.filter((p) => wasIn.has(p.id)).map((p) => p.id))
  let left = inNow.filter((p) => !there.has(p.id)).sort((a, b) => +(a.answer !== 'yes') - +(b.answer !== 'yes'))
  // True when every condition in this group holds once the whole group has joined.
  const canJoin = (group: PersonView[]) => {
    const ids = new Set([...there, ...group.map((p) => p.id)])
    return group.every((p) => p.answer !== 'if' || (p.needs_people.every((id) => ids.has(id)) && ids.size >= p.needs_total))
  }
  // A person, plus everyone still missing that they need, directly or through others.
  const withNeeds = (first: PersonView) => {
    const group = [first]
    for (const p of group)
      if (p.answer === 'if') group.push(...left.filter((q) => p.needs_people.includes(q.id) && !group.includes(q)))
    return group
  }
  const waves: string[][] = []
  while (left.length) {
    const groups = left.map(withNeeds).sort((a, b) => a.length - b.length)
    const wave = groups.find(canJoin) ?? smallestCrowd(left, withNeeds, canJoin)
    for (const p of wave) there.add(p.id)
    waves.push(wave.map((p) => p.id))
    left = left.filter((p) => !there.has(p.id))
  }
  return waves
}

/** For people who only need numbers: add the least demanding first until the group holds. */
function smallestCrowd(
  left: PersonView[],
  withNeeds: (p: PersonView) => PersonView[],
  canJoin: (group: PersonView[]) => boolean,
) {
  const group = new Set<PersonView>()
  for (const p of [...left].sort((a, b) => a.needs_total - b.needs_total)) {
    for (const q of withNeeds(p)) group.add(q)
    if (canJoin([...group])) break
  }
  return [...group]
}

export interface Scene {
  view: EventView
  target: EventView
  /** Who is still on the way, as waves. */
  pending: string[][]
  /** Who is at the table, in the order they sat down. */
  seated: string[]
}

/** The new event, with everyone still on their way shown where they were. */
function hold(target: EventView, old: PersonView[], waves: string[][]): EventView {
  if (!waves.length) return target
  const pending = waves.flat()
  const people = target.people.map((p) =>
    pending.includes(p.id)
      ? (old.find((o) => o.id === p.id) ?? { ...p, status: 'no_reply' as const, reason: 'No reply yet' })
      : p,
  )
  return { ...target, people, headcount: people.filter((p) => p.status === 'in').length }
}

function seat(view: EventView, seated: string[], wave: string[]): string[] {
  const ids = new Set(view.people.filter((p) => p.status === 'in').map((p) => p.id))
  return [...new Set([...seated, ...wave, ...ids])].filter((id) => ids.has(id))
}

export const still = (event: EventView): Scene => ({
  view: event,
  target: event,
  pending: [],
  seated: seat(event, arrivalWaves([], event.people).flat(), []),
})

export function receive(scene: Scene, target: EventView, animate: boolean): Scene {
  const waves = arrivalWaves(scene.view.people, target.people)
  const pending = animate ? waves : []
  const view = hold(target, scene.view.people, pending)
  return { view, target, pending, seated: seat(view, scene.seated, waves.flat()) }
}

export function step(scene: Scene): Scene {
  const [wave = [], ...pending] = scene.pending
  const view = hold(scene.target, scene.view.people, pending)
  return { ...scene, pending, view, seated: seat(view, scene.seated, wave) }
}
