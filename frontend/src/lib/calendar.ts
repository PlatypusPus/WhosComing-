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

/** A calendar file for the event, two hours long, at the local time it was planned for. Null when there is no exact time. */
export function icsOf(title: string, when: string, place: string, link: string): string | null {
  const m = when.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/)
  if (!m) return null
  const [, y, mo, d, h, mi] = m
  const end = new Date(+y, +mo - 1, +d, +h + 2, +mi)
  const stamp = (t: Date) => `${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}T${two(t.getHours())}${two(t.getMinutes())}00`
  // Commas, semicolons and backslashes have meaning in a calendar file, so they are escaped.
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Whos Coming//EN', 'BEGIN:VEVENT',
    `UID:${link.replace(/\W/g, '')}@whoscoming`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${y}${mo}${d}T${h}${mi}00`, `DTEND:${stamp(end)}`,
    `SUMMARY:${text(title)}`, ...(place ? [`LOCATION:${text(place)}`] : []), `DESCRIPTION:${text(link)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}
