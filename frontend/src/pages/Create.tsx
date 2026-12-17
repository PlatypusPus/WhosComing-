import { useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { api, messageOf } from '../api'
import { list } from '../lib/format'
import { blankDish, isBlank, mergeNames, nameKey, parseNames, toDish, type DishDraft } from '../lib/parse'
import { eventPath, inviteLink, markMoved } from '../lib/route'
import { remember } from '../lib/storage'
import { ErrorNote, Link, PageTitle, ShareButton, TopBar } from '../parts/Bits'
import MenuEditor from '../parts/MenuEditor'
import MoneyFields from '../parts/MoneyFields'

function Ready({ id, title }: { id: string; title: string }) {
  return (
    <>
      <TopBar />
      <main className="page message-page">
        <PageTitle page="Event ready">Your event is ready</PageTitle>
        <p>Send this link to everyone invited to {title}. They open it, pick their name and answer.</p>
        <p className="invite-link">{inviteLink(id)}</p>
        <div className="button-row">
          <ShareButton id={id} title={title} copyOnly className="button">Copy link</ShareButton>
          {'share' in navigator && <ShareButton id={id} title={title}>Share link</ShareButton>}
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

export default function Create() {
  const [made, setMade] = useState<{ id: string; title: string } | null>(null)
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState('')
  const [place, setPlace] = useState('')
  const [host, setHost] = useState('')
  const [eating, setEating] = useState(true)
  const [treating, setTreating] = useState(false)
  const [note, setNote] = useState('')
  const [names, setNames] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [money, setMoney] = useState({ budget: '', tax: '5', fee: '0' })
  const [menu, setMenu] = useState<DishDraft[]>(() => [blankDish()])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)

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
  const invited = (more: string[] = []) => mergeNames(eating && hostName ? [hostName] : [], [...names, ...more])
  const coming = invited()
  const total = coming.length
  // Exactly who will be invited. The host is counted through the tick box, so they are not listed twice.
  const missed = names.filter((n) => !coming.some((c) => nameKey(c) === nameKey(n)))
  const shown = names.filter((n) => coming.includes(n) && (!eating || nameKey(n) !== nameKey(hostName)))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError('')
    try {
      const created = await api.create({
        title: title.trim(), host_name: hostName, host_is_treating: treating, when, place: place.trim(), note: note.trim(),
        // A name still in the box counts, even if "Add" was not pressed.
        names: invited(parseNames(typed)),
        budget_rupees: Number(money.budget), tax_percent: Number(money.tax), fee_rupees: Number(money.fee),
        menu: menu.filter((d) => !isBlank(d)).map(toDish),
      })
      remember(created.event_id, { title: title.trim(), organiser: created.organiser_token })
      window.scrollTo(0, 0)
      markMoved()
      setMade({ id: created.event_id, title: title.trim() })
    } catch (err) {
      setError(messageOf(err))
    }
    sending.current = false
    setBusy(false)
  }

  if (made) return <Ready {...made} />
  return (
    <>
      <TopBar />
      <div className="band">
        <PageTitle>Create an event</PageTitle>
      </div>
      <main className="page">
        <form onSubmit={submit} className="form">
          <section>
            <h2>The plan</h2>
            <div className="fields">
              <label>
                What is it?
                <input name="title" value={title} required maxLength={80} pattern=".*\S.*" placeholder="Sunday lunch" onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label>
                Date and time
                <input name="when" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
              </label>
              <label>
                Place
                <input name="place" value={place} required maxLength={80} pattern=".*\S.*" onChange={(e) => setPlace(e.target.value)} />
              </label>
              <label>
                Who is hosting?
                <input name="host" value={host} required maxLength={40} pattern=".*\S.*" autoComplete="name" onChange={(e) => setHost(e.target.value)} />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="treating" checked={treating} onChange={(e) => setTreating(e.target.checked)} />
              {hostName || 'The host'} is treating everyone
            </label>
            <label className="check">
              <input type="checkbox" name="eating" checked={eating} onChange={(e) => setEating(e.target.checked)} />
              {hostName || 'The host'} is eating too, so add them to the list
            </label>
            <label>
              <span>Message for guests <span className="soft">(optional)</span></span>
              <textarea name="note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </section>

          <section>
            <h2>Who is invited?</h2>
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

          <section>
            <h2>The money</h2>
            <MoneyFields value={money} onChange={setMoney} />
          </section>

          <section>
            <h2>The menu</h2>
            <p>Add what the restaurant offers. You can also do this later, before you plan the order.</p>
            <MenuEditor rows={menu} onChange={setMenu} />
          </section>

          <ErrorNote>{error}</ErrorNote>
          <button className="button wide" aria-disabled={busy}>{busy ? 'Creating the event' : 'Create the event'}</button>
        </form>
      </main>
    </>
  )
}
