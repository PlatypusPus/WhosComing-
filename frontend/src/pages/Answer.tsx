import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, messageOf, statusOf } from '../api'
import { conditionSentence, namesOf, titleOf, whenText } from '../lib/format'
import { clearDraft, useDraft } from '../lib/draft'
import { leave } from '../lib/handoff'
import { canEat, nameKey } from '../lib/parse'
import { eventPath, go } from '../lib/route'
import { newToken, recall, remember, useSaved, type Saved } from '../lib/storage'
import { useEvent } from '../lib/useEvent'
import { ErrorNote, Link, NoEvent, PageTitle, Stepper, TopBar } from '../parts/Bits'
import Figure from '../parts/Figure'
import { DietMark, Plates } from '../parts/Food'
import type { AnswerIn, Diet, EventView, Hunger, PersonView } from '../types'

function PickName({ event, saved, refresh, done }: {
  event: EventView
  saved: Saved
  refresh: () => void
  done: (person: string) => void
}) {
  const mine = saved.people ?? {}
  const free = event.people.filter((p) => !p.claimed || mine[p.id] || p.id === saved.trying?.who)
  const [picked, setPicked] = useState(() => (free.some((p) => p.id === saved.unlock && !mine[p.id]) ? saved.unlock! : ''))
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Adding a name is a choice in the same list, so only one thing can be chosen.
  const adding = picked === 'new' || !free.length
  const choice = free.find((p) => p.id === picked)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError('')
    const name = typed.trim()
    const same = adding ? event.people.find((p) => nameKey(p.name) === nameKey(name)) : choice
    if (!same && !adding) return setError('Pick your name, or add it.')
    if (same?.claimed && mine[same.id]) {
      remember(event.id, { me: same.id, title: titleOf(event) })
      return done(same.id)
    }
    setBusy(true)
    const byId = same && (!adding || !same.claimed)
    const who = byId ? same.id : `name:${nameKey(name)}`
    // Saved before sending. If the reply is lost, trying again sends the same token.
    const trying = recall(event.id).trying
    const token = trying?.who === who ? trying.token : newToken()
    remember(event.id, { trying: { who, token } })
    try {
      const { person_id } = await api.join(event.id, byId ? { person_id: same.id } : { name }, token)
      remember(event.id, { me: person_id, people: { [person_id]: token }, trying: undefined, title: titleOf(event) })
      refresh()
      return done(person_id)
    } catch (err) {
      const message = messageOf(err)
      if (statusOf(err) === 409) {
        remember(event.id, { trying: undefined })
        if (message.includes('already on the list')) setError(`${message} If you are someone else, add an initial or a last name.`)
        else if (message.includes('already picked')) setError(`${message} The list is up to date now.`)
        else setError(message)
      } else setError(message)
      refresh()
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="form">
      <fieldset>
        <legend>Which name is yours?</legend>
        <div className="name-list">
          {free.map((p) => (
            <label key={p.id} className="name-choice">
              <input type="radio" name="who" checked={picked === p.id} onChange={() => setPicked(p.id)} />
              <Figure name={p.name} />
              <span>{p.name}</span>
            </label>
          ))}
          {free.length > 0 && (
            <label className="name-choice">
              <input type="radio" name="who" checked={picked === 'new'} onChange={() => setPicked('new')} />
              <Figure name="" status="no_reply" />
              <span>My name is not here</span>
            </label>
          )}
        </div>
      </fieldset>
      {adding && (
        <label>
          Your name
          <input
            name="name" value={typed} required maxLength={40} pattern=".*\S.*" autoComplete="name"
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
      )}
      <ErrorNote>{error}</ErrorNote>
      <button className="button wide" aria-disabled={busy} disabled={event.locked || (!adding && !choice)}>
        {busy ? 'Saving your name' : choice ? `I am ${choice.name}` : adding ? 'Add my name' : 'Pick your name first'}
      </button>
      <p className="hint">Names already taken by someone are not shown.</p>
    </form>
  )
}

const DIETS: [Diet, string, string][] = [
  ['nonveg', 'Non-veg', 'I eat meat'],
  ['veg', 'Veg', 'No meat or egg'],
  ['jain', 'Jain', 'Jain dishes only'],
]
const HUNGERS: [Hunger, string, string, number][] = [
  ['small', 'A little', '¾ portion', 3],
  ['normal', 'Normal', '1 portion', 4],
  ['large', 'Very', '1½ portions', 6],
]

function AnswerForm({ event, person, token, saved, apply, refresh, switchName }: {
  event: EventView
  person: PersonView
  token: string
  saved: Saved
  apply: (e: EventView) => void
  refresh: () => void
  switchName: () => void
}) {
  const others = event.people.filter((p) => p.id !== person.id)
  // Kept in this browser until saved, so a refresh loses nothing.
  const d = `answer:${event.id}:${person.id}:`
  const [answer, setAnswer] = useDraft<AnswerIn['answer'] | ''>(d + 'answer', person.answer === 'none' ? '' : person.answer)
  const [needs, setNeeds] = useDraft(d + 'needs', person.needs_people)
  const [total, setTotal] = useDraft(d + 'total', person.needs_total)
  const [search, setSearch] = useState('')
  const [diet, setDiet] = useDraft(d + 'diet', person.diet)
  const [hunger, setHunger] = useDraft(d + 'hunger', person.hunger)
  const [liked, setLiked] = useDraft(d + 'liked', person.liked)
  const [avoided, setAvoided] = useDraft(d + 'avoided', person.avoided)
  const [note, setNote] = useDraft(d + 'note', saved.notes?.[person.id] ?? '')
  // The note text that has been read. Saving waits until this matches the note.
  const [read, setRead] = useState((saved.notes?.[person.id] ?? '').trim())
  const [reading, setReading] = useState<{ message: string; hunger: boolean; failed?: boolean } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (reading) panel.current?.focus()
  }, [reading])

  const dishes = event.menu.filter((d) => canEat(diet, d.diet))
  const onMenu = (ids: string[]) => ids.filter((id) => dishes.some((d) => d.id === id))
  // An avoided dish is kept even if this diet rules it out, because the diet can change.
  const stillAvoided = avoided.filter((id) => event.menu.some((d) => d.id === id))
  const needed = needs.filter((id) => others.some((p) => p.id === id))
  const sentence = conditionSentence(namesOf(needed, event.people), total)
  const food = answer === 'yes' || answer === 'if'
  // One question a screen. Saying no needs only the first.
  const screens = ['coming', ...(food ? ['eat', ...(event.menu.length ? ['like'] : []), 'note'] : [])]
  const [at, setAt] = useDraft(d + 'at', 0)
  const [dir, setDir] = useState<'on' | 'back'>('on')
  const screen = screens[Math.min(at, screens.length - 1)]
  const last = screen === screens[screens.length - 1]
  const move = (by: number) => {
    setDir(by < 0 ? 'back' : 'on')
    setError('')
    setAt(screens.indexOf(screen) + by)
    window.scrollTo(0, 0)
  }
  const unread = food && note.trim() !== '' && note.trim() !== read

  const mark = (id: string, kind: 'like' | 'avoid') => {
    const toggle = (on: boolean) => (ids: string[]) => (on && !ids.includes(id) ? [...ids, id] : ids.filter((x) => x !== id))
    setLiked(toggle(kind === 'like'))
    setAvoided(toggle(kind === 'avoid'))
  }

  const readNote = async () => {
    const text = note.trim()
    try {
      const found = await api.readNote(event.id, person.id, token, text, diet)
      const { liked: like, avoided: avoid } = found // never the same dish in both
      setLiked((have) => [...new Set([...have.filter((id) => !avoid.includes(id)), ...like])])
      setAvoided((have) => [...new Set([...have.filter((id) => !like.includes(id)), ...avoid])])
      if (found.hunger) setHunger(found.hunger)
      setReading({ message: found.message, hunger: found.hunger !== null })
      setRead(text)
    } catch (err) {
      const status = statusOf(err)
      if (status === 403 || status === 409) return failed(err)
      setReading({ message: 'We could not read this note. Set your choices by hand, then save.', hunger: false, failed: true })
      setRead(text)
    }
  }

  const failed = (err: unknown) => {
    refresh()
    const kept = 'Nothing you entered here is lost.'
    if (statusOf(err) === 403) setError('This browser can no longer change this answer. Pick your name again or ask the organiser.')
    else if (statusOf(err) === 409) setError(`${messageOf(err)} ${kept}`)
    else setError(`${messageOf(err)} ${statusOf(err) === 422 ? '' : kept}`)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!answer) return setError('Choose yes, no, or "I\'m in if".')
    if (answer === 'if' && !sentence) return setError('Choose at least one person, or a minimum number.')
    if (!last) return move(1)
    setBusy(true)
    if (unread) await readNote()
    else
      try {
        const after = await api.answer(event.id, person.id, token, {
          answer,
          needs_people: answer === 'if' ? needed : [],
          needs_total: answer === 'if' ? total : 0,
          diet, hunger, liked: onMenu(liked), avoided: stillAvoided,
          food_note: food ? note.trim() : '',
        })
        if (food) remember(event.id, { notes: { [person.id]: note.trim() } })
        clearDraft(d)
        leave(event, after)
        apply(after)
        return go(eventPath(event.id))
      } catch (err) {
        failed(err)
      }
    setBusy(false)
  }

  const filtered = others.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
  const dishName = (id: string) => event.menu.find((d) => d.id === id)?.name
  const chips = [
    ...(reading?.hunger && hunger !== 'normal'
      ? [{ key: 'hunger', text: hunger === 'large' ? 'Very hungry' : 'A little hungry', off: () => setHunger('normal') }]
      : []),
    ...onMenu(liked).map((id) => ({ key: `l-${id}`, text: `Likes ${dishName(id)}`, off: () => setLiked(liked.filter((x) => x !== id)) })),
    ...stillAvoided.map((id) => ({ key: `a-${id}`, text: `Avoids ${dishName(id)}`, off: () => setAvoided(avoided.filter((x) => x !== id)) })),
  ]

  return (
    <form onSubmit={submit} className="form" noValidate>
      <p className="as-person">
        <Figure name={person.name} />
        <span>Answering as <b>{person.name}</b></span>
        <button type="button" className="text-link" onClick={switchName}>Not you?</button>
      </p>

      <div key={screen} className="step-body" data-dir={dir}>
      {screen === 'coming' && <fieldset>
        <legend>Are you coming?</legend>
        <div className="big-choices">
          {([['yes', 'Yes'], ['no', 'No'], ['if', "I'm in if..."]] as const).map(([value, text]) => (
            <label key={value} className={`big-choice choice-${value}`}>
              <input type="radio" name="answer" checked={answer === value} onChange={() => setAnswer(value)} />
              <span>{text}</span>
            </label>
          ))}
        </div>
      </fieldset>}

      {screen === 'coming' && answer === 'if' && (
        <section className="condition" aria-label="Your condition">
          {others.length > 0 && (
            <fieldset>
              <legend>These people come</legend>
              {others.length > 12 && (
                <label>
                  Find a name
                  <input type="search" name="search" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
              )}
              <div className="people-picks">
                {filtered.map((p) => (
                  <label key={p.id} className="person-pick">
                    <input
                      type="checkbox" name="needs" checked={needs.includes(p.id)}
                      onChange={(e) => setNeeds(e.target.checked ? [...needs, p.id] : needs.filter((x) => x !== p.id))}
                    />
                    <Figure name={p.name} />
                    <span>{p.name}{p.answer === 'no' && <small>Said no</small>}</span>
                  </label>
                ))}
                {!filtered.length && <p className="hint">Nobody on the list has that name.</p>}
              </div>
            </fieldset>
          )}
          <Stepper
            label="Smallest group you would join, counting you" fewer="Fewer people" more="More people"
            onFewer={total ? () => setTotal(total <= 2 ? 0 : total - 1) : undefined}
            onMore={total < 40 ? () => setTotal(total < 2 ? 2 : total + 1) : undefined}
          >
            {total || 'Any'}
          </Stepper>
          <p role="status" className="sentence">{sentence || 'Pick a person or a number to finish this.'}</p>
        </section>
      )}

      {screen === 'eat' && (
        <>
          <fieldset>
            <legend>What do you eat?</legend>
            <div className="choices">
              {DIETS.map(([value, text, hint]) => (
                <label key={value} className="choice">
                  <input type="radio" name="diet" checked={diet === value} onChange={() => setDiet(value)} />
                  <DietMark diet={value} />
                  <span>{text}<small>{hint}</small></span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>How hungry will you be?</legend>
            <div className="choices">
              {HUNGERS.map(([value, text, hint, quarters]) => (
                <label key={value} className="choice">
                  <input type="radio" name="hunger" checked={hunger === value} onChange={() => setHunger(value)} />
                  <Plates portions={[{ dish_id: '', quarters }]} colour={() => '#e2571e'} />
                  <span>{text}<small>{hint}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {screen === 'like' && (
            <fieldset>
              <legend>What do you like?</legend>
              <p className="hint">Mark as many as you want. You will not be given a dish you avoid.</p>
              {dishes.length ? (
                <ul className="dish-picks">
                  {dishes.map((d) => (
                    <li key={d.id}>
                      <DietMark diet={d.diet} />
                      <span className="dish-pick-name">{d.name}</span>
                      <button type="button" className="toggle like" aria-pressed={liked.includes(d.id)} aria-label={`Like ${d.name}`} onClick={() => mark(d.id, 'like')}>Like</button>
                      <button type="button" className="toggle avoid" aria-pressed={avoided.includes(d.id)} aria-label={`Avoid ${d.name}`} onClick={() => mark(d.id, 'avoid')}>Avoid</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="notice">No dish on this menu suits that diet. Tell {event.host_name} so they can add one.</p>
              )}
            </fieldset>
      )}

      {screen === 'note' && (
          <section>
            <label>
              <span>Anything else about food? <span className="soft">(optional)</span></span>
              <textarea
                name="note" rows={2} maxLength={300} value={note} placeholder="Very hungry, no mutton please"
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <p className="allergy">Have an allergy? Tell the restaurant directly.</p>
            {reading && !unread && (
              <div className="reading" ref={panel} tabIndex={-1} role="group" aria-label="What we understood">
                <p><b>{reading.message}</b></p>
                {chips.length ? (
                  <>
                    <p>Check your choices. Remove anything that is wrong.</p>
                    <ul className="chips">
                      {chips.map((c) => (
                        <li key={c.key}>
                          <button type="button" className="chip" onClick={c.off} aria-label={`Remove: ${c.text}`}>
                            <span>{c.text}</span>
                            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" /></svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  !reading.failed && <p>Nothing in your note matched this menu. You can still mark dishes above.</p>
                )}
              </div>
            )}
          </section>
      )}
      </div>

      <ErrorNote>{error}</ErrorNote>
      <div className="step-buttons">
      {at > 0 && screen !== 'coming' && <button type="button" className="button quiet" onClick={() => move(-1)}>Back</button>}
      <button className="button" aria-disabled={busy} disabled={event.locked}>
        {event.locked ? 'Answers are locked' : !last ? 'Next' : busy ? (unread ? 'Reading your note' : 'Saving your answer') : unread ? 'Read my note, then check' : 'Save my answer'}
      </button>
      </div>
    </form>
  )
}

export default function Answer({ id }: { id: string }) {
  const { event, problem, apply, refresh } = useEvent(id)
  const saved = useSaved(id)
  // Kept by this page. Another tab can answer for someone else without changing this one.
  const [me, setMe] = useState(() => recall(id).me)
  const [switching, setSwitching] = useState(false)

  if (!event || problem?.kind === 'missing') return <NoEvent problem={problem} retry={refresh} />
  const person = event.people.find((p) => p.id === me)
  const token = me ? saved.people?.[me] : undefined
  // A name just added shows up with the next reply from the server.
  const arriving = !switching && token && !person

  return (
    <div className="one-view">
      <TopBar />
      <div className="band">
        {event.is_sample && <p className="sample-tag">Sample event. All of it is invented.</p>}
        <PageTitle page={`Answer: ${event.title}`} step={person && token && !switching ? person.id : 'pick'}>{titleOf(event)}</PageTitle>
        <p className="facts">
          {[whenText(event.when), event.place].filter(Boolean).join(', ')}
          <br />
          {event.host_is_treating ? `${event.host_name} is treating` : `Hosted by ${event.host_name}`}.{' '}
          <Link to={eventPath(id)} className="text-link">See who is coming</Link>
        </p>
      </div>
      <main className="page">
        {event.locked && (
          <p className="notice">The organiser has closed the invite, so nothing can be changed right now.</p>
        )}
        {arriving ? (
          <p role="status">Adding your name</p>
        ) : person && token && !switching ? (
          <AnswerForm
            key={person.id} event={event} person={person} token={token} saved={saved}
            apply={apply} refresh={refresh} switchName={() => setSwitching(true)}
          />
        ) : (
          <PickName event={event} saved={saved} refresh={refresh} done={(person) => { setMe(person); setSwitching(false) }} />
        )}
      </main>
      <p role="status" className={problem ? 'reconnecting' : 'sr-only'}>{problem && 'Reconnecting'}</p>
    </div>
  )
}
