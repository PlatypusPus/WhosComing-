// Carries the event as it was before a guest's answer, and after, from the answer page to the live page.
import type { EventView } from '../types'

let parcel: { before: EventView; after: EventView } | null = null

export const leave = (before: EventView, after: EventView) => {
  parcel = { before, after }
}
export const peek = (id: string) => (parcel?.after.id === id ? parcel : null)
export const clear = () => {
  parcel = null
}
