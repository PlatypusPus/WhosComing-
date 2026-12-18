import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type FormEvent } from 'react'
import { api, messageOf } from '../api'
import { today } from '../lib/calendar'
import { clearDraft, useDraft } from '../lib/draft'
import { inviteText, list, whenText } from '../lib/format'
import { budgetOf, type Money } from '../lib/money'
import { isBlank, mergeNames, nameKey, parseNames, toDish, type DishDraft } from '../lib/parse'
import { eventPath, inviteLink, markMoved } from '../lib/route'
import { remember } from '../lib/storage'
import { ErrorNote, Link, PageTitle, ShareButton, TopBar } from '../parts/Bits'
import Budget from '../parts/Budget'
import MenuEditor from '../parts/MenuEditor'
import PlaceField from '../parts/PlaceField'
import Seat from '../parts/Seat'
import { DayPicker, TimePicker } from '../parts/When'

// One question a screen, so each fits without scrolling. Screens are grouped under five steps.
const STEPS = [
  ['Plan', 'What are you planning?'],
  ['Plan', 'Which day?'],
  ['Plan', 'What time?'],
  ['Place', 'Where are you eating?'],
  ['Guests', 'Who is hosting?'],
  ['Guests', 'Who is invited?'],
  ['Budget', 'How much per person?'],
  ['Budget', 'What is the total?'],
  ['Menu', 'What is on the menu?'],
]
const GROUPS = ['Plan', 'Place', 'Guests', 'Budget', 'Menu']
const groupOf = (screen: number) => GROUPS.indexOf(STEPS[screen][0])
const TITLES = ['Lunch', 'Dinner', 'Birthday treat', 'Team lunch']
const SEATS = 8

interface ReadyProps {
  id: string
  title: string
  when: string
  place: string
  names: string[]
  host: string
}

function Ready({ id, title, when, place, names, host }: ReadyProps) {
  const text = inviteText(title, when, place, inviteLink(id))
  return (
    <>
      <TopBar />
      <div className="band laying-band">
        <PageTitle page="Event ready">The table is set</PageTitle>
        <p className="facts">{[title, whenText(when), place].filter(Boolean).join(', ')}</p>
        <Table names={names} host={host} />
      </div>
      <main className="page message-page ready">
        <h2>Now invite {names.length > 1 ? 'everyone' : 'your guests'}</h2>
        <p>Send this link to your group. They open it, pick their name and answer.</p>
        <p className="invite-link">{inviteLink(id)}</p>
        <div className="button-row">
          <a className="button" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <ShareButton id={id} title={title} copyOnly>Copy link</ShareButton>
          {'share' in navigator && <ShareButton id={id} title={title}>Share another way</ShareButton>}
        </div>
        <p>
          <Link to={eventPath(id)} className="text-link">Open the event</Link>
        </p>
        <p className="hint">
          Only this browser can plan the order, lock answers or edit the menu, so come back on this device.
        </p>
      </main>
    </>
  )
}

/** The table fills up as guests are added. Latest guests stay in view. */
function Table({ names, host }: { names: string[]; host: string }) {
  const seated = names.slice(-SEATS)
  return (
    <div className="hero-table laying" aria-hidden="true">
      {/* The host keeps one seat while their name is being typed. */}
      {seated.map((n) => <div className="seat" key={n === host ? 'host' : n}><Seat name={n} /></div>)}
      {Array.from({ length: Math.max(0, 6 - seated.length) }, (_, i) => <div className="seat" key={i}><Seat /></div>)}
    </div>
  )
}

export default function Create() {
  const [round, setRound] = useState(0)
  return <Steps key={round} startAgain={() => { clearDraft(); setRound(round + 1); window.scrollTo(0, 0) }} />
}

function Steps({ startAgain }: { startAgain: () => void }) {
  const [step, setStep] = useDraft('create:screen', 0)
  const [dir, setDir] = useState<'on' | 'back'>('on')
  const [reached, setReached] = useDraft('create:reached-screen', 0)
  const [resumed] = useState(() => reached > 0) // a draft from an earlier visit was opened
  const [made, setMade] = useState<ReadyProps | null>(null)
  const [title, setTitle] = useDraft('create:title', '')
  const [savedDay, setDay] = useDraft('create:day', '')
  const [time, setTime] = useDraft('create:time', '13:00')
  const [place, setPlace] = useDraft('create:place', '')
  const [host, setHost] = useDraft('create:host', '')
  const [eating, setEating] = useDraft('create:eating', true)
  const [treating, setTreating] = useDraft('create:treating', false)
  const [note, setNote] = useDraft('create:note', '')
  const [names, setNames] = useDraft<string[]>('create:names', [])
  const [typed, setTyped] = useDraft('create:typed', '')
  const [money, setMoney] = useDraft<Money>('create:money', { budget: '', each: 300, people: null, tax: '5', fee: '0' })
  const [menu, setMenu] = useDraft<DishDraft[]>('create:menu', [])
  const [sampleMenu, setSampleMenu] = useDraft('create:sample-menu', false) // invented dishes are never shared
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

  // Each step is a place in the browser's history, so the phone's back button goes back one step.
  useEffect(() => {
    const back = (e: PopStateEvent) => {
      setDir('back')
      setStep(Math.min(Number(e.state?.step) || 0, STEPS.length - 1))
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [setStep])
  const goTo = (next: number) => {
    setDir(next < step ? 'back' : 'on')
    window.history.pushState({ step: next }, '')
    setError('')
    setStep(next)
    setReached((r) => Math.max(r, next))
    window.scrollTo(0, 0)
  }
  const day = savedDay >= today() ? savedDay : '' // a day can pass while a tab stays open
  const when = day && `${day}T${time}`

  const addNames = (text: string) => {
    setNames((have) => mergeNames(have, parseNames(text)))
    setTyped('')
  }
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    if (parseNames(text).length < 2) return
    e.preventDefault()
    addNames(text)
  }
  const hostName = host.trim()
  const coming = mergeNames(eating && hostName ? [hostName] : [], names)
  const total = coming.length
  // Exactly who will be invited. The host is counted through the tick box, so they are not listed twice.
  const missed = names.filter((n) => !coming.some((c) => nameKey(c) === nameKey(n)))
  const shown = names.filter((n) => coming.includes(n) && (!eating || nameKey(n) !== nameKey(hostName)))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (step < STEPS.length - 1) {
      if (step === 1 && !day) return setError('Pick a day first.')
      if (step === 5) addNames(typed) // a name still in the box counts, even if "Add" was not pressed
      return goTo(step + 1)
    }
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError('')
    try {
      const created = await api.create({
        title: title.trim(), host_name: hostName, host_is_treating: treating, when, place: place.trim(), note: note.trim(),
        names: coming,
        budget_rupees: Number(budgetOf(money, total)), tax_percent: Number(money.tax), fee_rupees: Number(money.fee),
        menu: menu.filter((d) => !isBlank(d)).map(toDish),
        share_menu: !sampleMenu,
      })
      remember(created.event_id, { title: title.trim(), organiser: created.organiser_token })
      window.scrollTo(0, 0)
      markMoved()
      clearDraft()
      setMade({ id: created.event_id, title: title.trim(), when, place: place.trim(), names: coming, host: hostName })
    } catch (err) {
      setError(messageOf(err))
    }
    sending.current = false
    setBusy(false)
  }

  if (made) return <Ready {...made} />
  const invite = [title.trim(), whenText(when), place.trim()].filter(Boolean).join(', ')
  return (
    <div className="one-view">
      <TopBar />
      <div className="band laying-band">
        <PageTitle page="Create an event" step={String(step)}>{STEPS[step][1]}</PageTitle>
        <p className="facts">{invite || 'A few quick questions, then share one link.'}</p>
        <Table names={coming} host={hostName} />
      </div>
      <main className="page create">
        <nav aria-label="Steps">
          <ol className="progress" style={{ '--done': groupOf(reached) / (GROUPS.length - 1) } as CSSProperties}>
            {GROUPS.map((name, i) => {
              const first = STEPS.findIndex(([g]) => g === name)
              const here = i === groupOf(step)
              return (
                <li key={name}>
                  <button type="button" disabled={first > reached} data-done={i < groupOf(reached)} aria-current={here ? 'step' : undefined} onClick={() => !here && goTo(first)}>
                    {name}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
        <form onSubmit={submit} className="form">
          {resumed && step > 0 && (
        <p className="resume">Carrying on from where you left off. <button type="button" className="text-link" onClick={startAgain}>Start a new event instead</button></p>
      )}
      <div key={step} className="step-body" data-dir={dir}>
          {step === 0 && (
            <>
              <section>
                <label>
                  What is it?
                  <input name="title" value={title} required maxLength={80} pattern=".*\S.*" placeholder="Sunday lunch" onChange={(e) => setTitle(e.target.value)} />
                </label>
                <div className="pills" role="group" aria-label="Ideas">
                  {TITLES.map((t) => <button key={t} type="button" className="pill" aria-pressed={title === t} onClick={() => setTitle(t)}>{t}</button>)}
                </div>
              </section>
              {reached > 0 && <button type="button" className="text-link start-again" onClick={startAgain}>Clear everything and start again</button>}
            </>
          )}

          {step === 1 && <DayPicker value={day} onChange={(d) => { setDay(d); setError('') }} />}

          {step === 2 && <TimePicker value={time} onChange={setTime} />}

          {step === 3 && (
            <section>
              <PlaceField value={place} onChange={setPlace} />
              <label>
                <span>Message for guests <span className="soft">(optional)</span></span>
                <textarea name="note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </section>
          )}

          {step === 4 && (
            <section>
              <label>
                Your name
                <input name="host" value={host} required maxLength={40} pattern=".*\S.*" autoComplete="name" onChange={(e) => setHost(e.target.value)} />
              </label>
              <div>
                <label className="check">
                  <input type="checkbox" name="eating" checked={eating} onChange={(e) => setEating(e.target.checked)} />
                  {hostName || 'The host'} is eating too
                </label>
                <label className="check">
                  <input type="checkbox" name="treating" checked={treating} onChange={(e) => setTreating(e.target.checked)} />
                  {hostName || 'The host'} is treating everyone
                </label>
              </div>
            </section>
          )}

          {step === 5 && (
            <section>
              <label htmlFor="names">Add names</label>
              <div className="add-name">
                <input
                  id="names" value={typed} autoComplete="off" enterKeyHint="enter" aria-describedby="names-hint"
                  onPaste={paste}
                  onChange={(e) => (/[,;]/.test(e.target.value) ? addNames(e.target.value) : setTyped(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                    e.preventDefault()
                    addNames(typed)
                  }}
                />
                <button type="button" className="button quiet" onClick={() => addNames(typed)} disabled={!typed.trim()}>Add</button>
              </div>
              <p className="hint" id="names-hint">
                Press Enter after each name, or paste a whole list. Guests can add themselves later too.
              </p>
              <p role="status" className="said">
                {total > 0 && `${total} invited${eating && hostName ? `, counting ${hostName}` : ''}${total >= 40 ? '. That is the most one event can hold.' : ''}${missed.length ? ` ${list(missed)} did not fit.` : ''}`}
              </p>
              {shown.length > 0 && (
                <ul className="chips">
                  {shown.map((n) => (
                    <li key={n}>
                      <button type="button" className="chip" onClick={() => setNames(names.filter((x) => x !== n))} aria-label={`Remove ${n}`}>
                        <span>{n}</span>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {step === 6 && <Budget part="each" value={money} guests={total} onChange={setMoney} />}

          {step === 7 && <Budget part="total" value={money} guests={total} onChange={setMoney} />}

          {step === 8 && (
            <section>
              <p>Add what the restaurant offers. You can also do this later, before you plan the order.</p>
              <MenuEditor rows={menu} onChange={setMenu} draft="create:menu-text" place={place} onSample={() => setSampleMenu(true)} />
            </section>
          )}

          </div>
          <ErrorNote>{error}</ErrorNote>
          <div className="step-buttons">
            {step > 0 && <button type="button" className="button quiet" onClick={() => goTo(step - 1)}>Back</button>}
            {step < STEPS.length - 1 ? (
              <button className="button">Next</button>
            ) : (
              <button className="button" aria-disabled={busy}>{busy ? 'Creating the event' : 'Create the event'}</button>
            )}
          </div>
        </form>
      </main>
    </div>
  )
}
