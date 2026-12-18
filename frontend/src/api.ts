// The only file that talks to the network.
import type {
  MenuFound,
  AnswerIn, Created, DemoCreated, Diet, EventIn, EventPatch, EventView, Joined, NoteReading, OrderPlan, PlaceFound,
} from './types'

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

/** status 0 means the request never got an answer. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type Tokens = { 'X-Organiser-Token'?: string; 'X-Edit-Token'?: string }

async function call<T>(method: string, path: string, body?: unknown, tokens: Tokens = {}): Promise<T> {
  if (import.meta.env.VITE_FAKE === '1') {
    const { fakeCall } = await import('./fake')
    return (await fakeCall(method, path, body, tokens)) as T
  }
  let response: Response
  // AbortSignal.timeout would be shorter, but iPhones before iOS 16 do not have it.
  const stop = new AbortController()
  const timer = window.setTimeout(() => stop.abort(), 20_000)
  try {
    response = await fetch(BASE + path, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...tokens },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: stop.signal,
      cache: 'no-store',
    })
  } catch {
    window.clearTimeout(timer)
    throw new ApiError(0, 'No connection. Check your internet, then try again.')
  }
  const data = await response.json().catch(() => null)
  window.clearTimeout(timer)
  // A good status with a cut-off body means the connection dropped halfway.
  if (response.ok && data === null) throw new ApiError(0, 'No connection. Check your internet, then try again.')
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Try again in a moment.'
    throw new ApiError(response.status, detail)
  }
  return data as T
}

const at = (id: string) => `/events/${encodeURIComponent(id)}`
const person = (id: string, pid: string) => `${at(id)}/people/${encodeURIComponent(pid)}`

export const api = {
  create: (event: EventIn) => call<Created>('POST', '/events', event),
  findPlaces: (query: string) => call<{ places: PlaceFound[] }>('POST', '/places', { query }),
  demo: () => call<DemoCreated>('POST', '/demo'),
  savedMenu: (place: string) => call<MenuFound>('GET', `/menus?place=${encodeURIComponent(place)}`),
  readMenu: (place: string, url: string) => call<MenuFound>('POST', '/menus', { place, url }),
  readMenuPhoto: (place: string, image: string) => call<MenuFound>('POST', '/menus/photo', { place, image }),
  event: (id: string) => call<EventView>('GET', at(id)),
  patch: (id: string, token: string, patch: EventPatch) =>
    call<EventView>('PATCH', at(id), patch, { 'X-Organiser-Token': token }),
  join: (id: string, who: { person_id: string } | { name: string }, token: string) =>
    call<Joined>('POST', `${at(id)}/people`, { ...who, edit_token: token }),
  answer: (id: string, pid: string, token: string, answer: AnswerIn) =>
    call<EventView>('PUT', person(id, pid), answer, { 'X-Edit-Token': token }),
  readNote: (id: string, pid: string, token: string, note: string, diet: Diet) =>
    call<NoteReading>('POST', `${person(id, pid)}/note`, { note, diet }, { 'X-Edit-Token': token }),
  order: (id: string, token: string) =>
    call<OrderPlan>('POST', `${at(id)}/order`, undefined, { 'X-Organiser-Token': token }),
}

/** Always ends like a sentence, so another sentence can follow it. */
export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message.replace(/([^.!?])$/, '$1.') : 'Something went wrong. Try again in a moment.'
export const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : -1)
