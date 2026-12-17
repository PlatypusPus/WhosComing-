// Dates as plain text, such as 2026-12-19, in the organiser's own time zone.
const two = (n: number) => String(n).padStart(2, '0')
const toIso = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
/** Midday, so a clock change can never move it to another day. */
export const toDate = (iso: string) => new Date(`${iso}T12:00`)

export const today = () => toIso(new Date())

export function addDays(iso: string, days: number): string {
  const date = toDate(iso)
  date.setDate(date.getDate() + days)
  return toIso(date)
}

/** The first day of the month that many months away. */
export function firstOfMonth(iso: string, months = 0): string {
  const date = toDate(iso)
  return toIso(new Date(date.getFullYear(), date.getMonth() + months, 1, 12))
}

/** Every day in the month, and how many empty squares come before the first. Weeks start on Monday. */
export function month(iso: string) {
  const first = firstOfMonth(iso)
  const length = toDate(addDays(firstOfMonth(iso, 1), -1)).getDate()
  return {
    gap: (toDate(first).getDay() + 6) % 7,
    days: Array.from({ length }, (_, i) => addDays(first, i)),
  }
}

/** Moves a time such as 13:00 by some minutes, going round at midnight. */
export function shiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const total = (h * 60 + m + minutes + 1440) % 1440
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`
}

export function timeText(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${h % 12 || 12}:${two(m)} ${h < 12 ? 'am' : 'pm'}`
}
