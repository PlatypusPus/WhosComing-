import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { addDays, firstOfMonth, month, shiftTime, timeText, toDate, today } from '../lib/calendar'
import { Stepper } from './Bits'

const MEALS = [['Breakfast', '09:00'], ['Lunch', '13:00'], ['Tea', '16:30'], ['Dinner', '20:00']]
const MOVES: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const say = (iso: string, options: Intl.DateTimeFormatOptions) => toDate(iso).toLocaleDateString('en-GB', options)

export function DayPicker({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const first = today()
  // The one day that the Tab key reaches. Its month is the month on screen.
  const [at, setAt] = useState(value || first)
  const grid = useRef<HTMLDivElement>(null)
  const byKey = useRef(false)
  useEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus()
    byKey.current = false
  }, [at])

  const show = (day: string) => setAt(day < first ? first : day)
  const press = (e: KeyboardEvent) => {
    if (!MOVES[e.key]) return
    e.preventDefault()
    byKey.current = true
    show(addDays(at, MOVES[e.key]))
  }
  const { gap, days } = month(at)
  return (
    <div className="calendar" role="group" aria-label="Pick a day">
      <div className="calendar-top">
        <button type="button" aria-label="Previous month" disabled={firstOfMonth(at) <= first} onClick={() => show(firstOfMonth(at, -1))}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 4l-6 6 6 6" /></svg>
        </button>
        <b aria-live="polite">{say(at, { month: 'long', year: 'numeric' })}</b>
        <button type="button" aria-label="Next month" onClick={() => show(firstOfMonth(at, 1))}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4l6 6-6 6" /></svg>
        </button>
      </div>
      <div className="days weekdays" aria-hidden="true">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="days" ref={grid} onKeyDown={press}>
        {days.map((day, i) => (
          <button
            key={day} type="button" data-day={day} disabled={day < first} tabIndex={day === at ? 0 : -1}
            aria-pressed={day === value} aria-current={day === first ? 'date' : undefined}
            aria-label={say(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            style={i ? undefined : { gridColumnStart: gap + 1 }}
            onClick={() => { setAt(day); onChange(day) }}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  )
}

export function TimePicker({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  return (
    <>
      <div className="pills even" role="group" aria-label="Meal">
        {MEALS.map(([meal, time]) => (
          <button key={meal} type="button" className="pill" aria-pressed={value === time} onClick={() => onChange(time)}>{meal}</button>
        ))}
      </div>
      <Stepper label="Start time" fewer="15 minutes earlier" more="15 minutes later"
        onFewer={() => onChange(shiftTime(value, -15))} onMore={() => onChange(shiftTime(value, 15))}>
        {timeText(value)}
      </Stepper>
    </>
  )
}
