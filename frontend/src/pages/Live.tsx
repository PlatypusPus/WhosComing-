import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { api, messageOf } from '../api'
import { list, namesOf, titleOf, whenText } from '../lib/format'
import { budgetOf, type Money } from '../lib/money'
import { fromDish, isBlank, toDish } from '../lib/parse'
import { icsOf, today } from '../lib/calendar'
import { eventPath, inviteLink } from '../lib/route'
import { useSaved, type Saved } from '../lib/storage'
import { useArrivals } from '../lib/useArrivals'
import { useEvent } from '../lib/useEvent'
import { ActionButton, ErrorNote, Link, NoEvent, PageTitle, ShareButton, TopBar } from '../parts/Bits'
import Figure from '../parts/Figure'
import MenuEditor from '../parts/MenuEditor'
import Budget from '../parts/Budget'
import Seat from '../parts/Seat'
import type { EventView, PersonView, Status } from '../types'

/** The one thing to do next, for whoever is looking. */
function NextStep({ event, saved, away }: { event: EventView; saved: Saved; away: boolean }) {
  const { id } = event
  const answer = eventPath(id, 'answer')
  const plan = eventPath(id, 'plan')
  const me = event.people.find((p) => p.id === saved.me)
  const silent = event.people.filter((p) => p.answer === 'none')
  const unlock = event.is_sample && !event.locked
    ? silent.find((p) => (saved.unlock ? p.id === saved.unlock : silent.length === 1))
    : undefined

  let words: string | undefined
  let action: ReactNode
  if (event.plan_confirmed) {
    words = 'The order is confirmed.'
    action = <Link to={plan} className="button">See the order</Link>
  } else if (unlock) {
    words = `${unlock.name} has not replied, and others are waiting. Say yes for ${unlock.name} and watch who follows.`
    action = <Link to={answer} className="button">Answer as {unlock.name}</Link>
  } else if (event.is_sample && saved.organiser && event.headcount > 0) {
    words = `${event.headcount} people are in. Now see what to order for them.`
    action = <Link to={plan} className="button">Plan the order</Link>
  } else if (event.locked) {
    words = 'The organiser has closed the invite.'
  } else if (me && me.answer !== 'none') {
    action = <Link to={answer} className="button">Change my answer</Link>
  } else {
    action = <Link to={answer} className="button">{me ? `Answer as ${me.name}` : 'Are you coming? Answer now'}</Link>
  }
  return (
    <div className="next-step" data-away={away}>
      {words && <p>{words}</p>}
      {action}
    </div>
  )
}

const moneyOf = (event: EventView): Money => ({
  each: null, people: null,
  budget: String(event.budget_rupees),
  tax: String(event.tax_percent),
  fee: String(event.fee_rupees),
})

function Organiser({ event, token, apply }: { event: EventView; token: string; apply: (e: EventView) => void }) {
  // The plan page links here with #edit when the menu or budget is the problem.
  const [editing, setEditing] = useState(() => window.location.hash === '#edit')
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [menu, setMenu] = useState(() => event.menu.map(fromDish))
  const [money, setMoney] = useState(() => moneyOf(event))
  // ponytail: the host is found by name, as people carry no host mark. A guest with the host's exact name is left out too.
  const silent = event.people.filter((p) => p.answer === 'none' && p.name !== event.host_name)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState('')
  const claimed = event.people.filter((p) => p.claimed)
  const guests = event.people.filter((p) => p.status !== 'out').length

  useEffect(() => {
    if (window.location.hash === '#edit') section.current?.scrollIntoView()
  }, [])

  const patch = async (change: Parameters<typeof api.patch>[2], done: string) => {
    setError('')
    setSaid('')
    try {
      apply(await api.patch(event.id, token, change))
      setSaid(done)
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    }
  }
  // The button that was pressed is about to go, so focus moves to the heading.
  const show = (editor: boolean) => {
    setEditing(editor)
    heading.current?.focus({ preventScroll: true })
  }
  const free = async () => {
    const name = claimed.find((p) => p.id === locked)?.name
    if (name && (await patch({ free_person: locked }, `${name} can pick their name again from the link.`))) setLocked('')
  }
  const open = () => {
    setMenu(event.menu.map(fromDish))
    setMoney(moneyOf(event))
    show(true)
    setSaid('')
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const saved = await patch(
      {
        menu: menu.filter((d) => !isBlank(d)).map(toDish),
        budget_rupees: Number(budgetOf(money, guests)), tax_percent: Number(money.tax), fee_rupees: Number(money.fee),
      },
      'Menu and budget saved.',
    )
    setBusy(false)
    if (saved) show(false)
  }

  return (
    <section ref={section} className="organiser" aria-labelledby="organiser-title">
      <h2 id="organiser-title" ref={heading} tabIndex={-1}>For you, the organiser</h2>
      <p>
        {event.menu.length ? `${event.menu.length} ${event.menu.length === 1 ? 'dish' : 'dishes'} on the menu` : 'No menu yet'}, budget ₹
        {event.budget_rupees.toLocaleString('en-IN')}.
        {event.plan_confirmed && ' Reopening the invite or editing the menu cancels the confirmed order.'}
      </p>
      <div className="button-row">
        <Link to={eventPath(event.id, 'plan')} className="button">
          {event.plan_confirmed ? 'See the order' : 'Plan the order'}
        </Link>
        <ActionButton
          className="button quiet" busyText={event.locked ? 'Reopening' : 'Closing'}
          run={() => patch({ locked: !event.locked }, event.locked ? 'The invite is open again.' : 'The invite is closed. Nobody can change their answer.')}
        >
          {event.locked ? 'Reopen the invite' : 'Close the invite'}
        </ActionButton>
        {!editing && <button type="button" className="button quiet" onClick={open}>Edit menu and budget</button>}
        <Link to={eventPath(event.id, 'bill')} className="button quiet">Split the bill</Link>
        {silent.length > 0 && !event.locked && (
          <a className="button quiet" target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Still waiting to hear from ${list(silent.map((p) => p.name))} about ${titleOf(event)}. It takes a minute: ${inviteLink(event.id)}`)}`}>
            Remind {silent.length === 1 ? silent[0].name : `the ${silent.length} who have not replied`}
          </a>
        )}
      </div>
      <p role="status" className="said">{said}</p>
      {editing && (
        <form onSubmit={save} className="form edit-form">
          <Budget value={money} guests={guests} onChange={setMoney} />
          <MenuEditor rows={menu} onChange={setMenu} place={event.place} />
          <div className="button-row">
            <button className="button" aria-disabled={busy}>{busy ? 'Saving' : 'Save menu and budget'}</button>
            <button type="button" className="button quiet" onClick={() => show(false)}>Cancel</button>
          </div>
        </form>
      )}
      {claimed.length > 0 && !event.is_sample && (
        <details className="free-name">
          <summary>Someone cannot change their answer?</summary>
          <p className="hint">
            This happens if they changed phone or browser. Free their name, then they can pick it again from the link. Their answer
            stays as it is until then.
          </p>
          <label>
            Name
            <select name="free" value={locked} onChange={(e) => setLocked(e.target.value)}>
              <option value="">Choose</option>
              {claimed.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <ActionButton className="button quiet" run={free} busyText="Freeing the name">Free this name</ActionButton>
        </details>
      )}
      <ErrorNote>{error}</ErrorNote>
    </section>
  )
}

const GROUPS: { status: Status; title: string }[] = [
  { status: 'waiting', title: 'Waiting on someone' },
  { status: 'no_reply', title: 'No reply yet' },
  { status: 'out', title: 'Not coming' },
]

function Words({ person, me }: { person: PersonView; me?: string }) {
  return (
    <>
      <b>{person.name}{person.id === me && <span className="you"> (you)</span>}</b>
      <span className="reason">{person.reason}</span>
    </>
  )
}

/** Says who joined, once the movement has finished. */
function useAnnouncement(event: EventView | null, seated: string[], settled: boolean) {
  const last = useRef<EventView | null>(null)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!event) return
    if (!last.current) last.current = event
    if (!settled || last.current === event) return
    const was = new Map(last.current.people.map((p) => [p.id, p.status]))
    last.current = event
    const joined = namesOf(seated.filter((id) => was.get(id) !== 'in'), event.people)
    const left = event.people.filter((p) => p.status !== 'in' && was.get(p.id) === 'in').map((p) => p.name)
    if (!joined.length && !left.length) return
    setText(
      [
        joined.length && `${list(joined)} ${joined.length === 1 ? 'is' : 'are'} now in.`,
        left.length && `${list(left)} ${left.length === 1 ? 'is' : 'are'} no longer in.`,
        `${event.headcount} coming.`,
      ].filter(Boolean).join(' '),
    )
  }, [event, seated, settled])
  return text
}

export default function Live({ id }: { id: string }) {
  const { event, problem, apply, refresh } = useEvent(id)
  const saved = useSaved(id)
  const root = useRef<HTMLElement>(null)
  const table = useRef<HTMLUListElement>(null)
  const [seats, setSeats] = useState(4)
  const { view, seated, settled } = useArrivals(id, event, root)
  const announcement = useAnnouncement(view, seated, settled)

  // On a phone, bring the number and the table into view together before people walk in.
  useEffect(() => {
    const top = (document.querySelector('.count')?.getBoundingClientRect().top ?? 0) - 12
    if (!settled && top > 0 && window.innerWidth < 900) window.scrollBy({ top, behavior: 'smooth' })
  }, [settled])
  const ready = view !== null && problem?.kind !== 'missing'

  useLayoutEffect(() => {
    if (!table.current) return
    const watcher = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setSeats(Math.max(3, Math.floor(width / (width < 560 ? 80 : 140))))
    })
    watcher.observe(table.current)
    return () => watcher.disconnect()
  }, [ready])

  if (!ready) return <NoEvent problem={problem} retry={refresh} />

  const there = seated.flatMap((pid) => view.people.find((p) => p.id === pid) ?? [])
  const free = there.length ? (seats - (there.length % seats)) % seats : seats
  const asked = view.people.length
  // Only for an event still to come: a past one needs no calendar entry.
  const ics = view.when.slice(0, 10) >= today() ? icsOf(titleOf(view), view.when, view.place, inviteLink(id).replace(/\/answer$/, '')) : null

  return (
    <main ref={root} className="live">
      <div className="stage">
        <TopBar><ShareButton id={id} title={titleOf(view)} className="button dark small" /></TopBar>
        <div className="stage-inner">
          <div className="stage-info">
            {view.is_sample && <p className="sample-tag">Sample event. All of it is invented.</p>}
            <PageTitle>{titleOf(view)}</PageTitle>
            <p className="facts">
              {[whenText(view.when), view.place].filter(Boolean).join(', ')}
              <br />
              {view.host_is_treating ? `${view.host_name} is treating` : `Hosted by ${view.host_name}`}
              {ics && <> · <a className="text-link" download={`${view.title || 'event'}.ics`} href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}>Add to calendar</a></>}
            </p>
            {view.note && !view.is_sample && <p className="host-note"><b>Note from {view.host_name}:</b> {view.note}</p>}
            <p className="count">
              <span className="count-number" key={view.headcount}>{view.headcount}</span>
              <span className="count-words">
                <b>coming</b> of {asked} invited
              </span>
            </p>
            <NextStep event={view} saved={saved} away={!settled} />
          </div>
          <div className="stage-table">
            <h2 className="sr-only">In</h2>
            <ul className="seats" ref={table} style={{ '--seats': seats } as CSSProperties}>
              {there.map((p) => (
                <li key={p.id} className="seat" data-pid={p.id} data-section="in">
                  <Seat name={p.name}><Words person={p} me={saved.me} /></Seat>
                </li>
              ))}
              {Array.from({ length: free }, (_, i) => (
                <li key={`free-${i}`} className="seat" aria-hidden="true"><Seat /></li>
              ))}
            </ul>
            {!there.length && (
              <p className="nobody">
                {asked ? 'Nobody is in yet. The first yes starts the table.' : 'Nobody is invited yet. Share the link to get answers.'}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="page groups">
        {GROUPS.map(({ status, title }) => {
          const people = view.people.filter((p) => p.status === status)
          if (!people.length) return null
          return (
            <section key={status} className={`group group-${status}`}>
              <h2>{title} <span className="soft">{people.length}</span></h2>
              <ul>
                {people.map((p) => (
                  <li key={p.id} className="guest" data-pid={p.id} data-section={status}>
                    <Figure name={p.name} status={status} />
                    <span className="words"><Words person={p} me={saved.me} /></span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      {saved.organiser && (
        <div className="page">
          <Organiser event={event ?? view} token={saved.organiser} apply={apply} />
        </div>
      )}

      <p role="status" className="sr-only">{announcement}</p>
      <p role="status" className={problem ? 'reconnecting' : 'sr-only'}>{problem && 'Reconnecting'}</p>
    </main>
  )
}
