import { useState } from 'react'
import { api, messageOf, statusOf } from '../api'
import { likedText, list, namesOf, orderText, portions, quantity, rupees, titleOf } from '../lib/format'
import { eventPath } from '../lib/route'
import { useSaved } from '../lib/storage'
import { useEvent } from '../lib/useEvent'
import { ActionButton, CopyButton, ErrorNote, Link, Loading, NoEvent, PageTitle, TopBar } from '../parts/Bits'
import Figure from '../parts/Figure'
import { Plates } from '../parts/Food'
import type { EventView, OrderPlan } from '../types'

const COLOURS = ['#e2571e', '#8f1d45', '#15703a', '#1d5fa8', '#b07a00', '#7a2a8c', '#0c7d78', '#5c2a18']

/** Everything the plan depends on. If this changes, the plan is out of date. */
const basis = (e: EventView) =>
  JSON.stringify([
    e.budget_rupees, e.tax_percent, e.fee_rupees, e.menu,
    e.people.map((p) => [p.id, p.status, p.diet, p.hunger, p.liked, p.avoided]),
  ])

function Order({ plan, event }: { plan: OrderPlan; event: EventView }) {
  const colour = (id: string) => COLOURS[Math.max(event.menu.findIndex((d) => d.id === id), 0) % COLOURS.length]
  const dish = (id: string) =>
    plan.lines.find((l) => l.dish_id === id)?.name ?? event.menu.find((d) => d.id === id)?.name ?? 'a dish'
  return (
    <div className="order">
      <section className="bill" aria-labelledby="bill-title">
        <h2 id="bill-title">What to order</h2>
        <ul className="bill-lines">
          {plan.lines.map((l) => (
            <li key={l.dish_id}>
              <span className="bill-count">{l.count}</span>
              <span className="bill-name"><i style={{ background: colour(l.dish_id) }} />{l.name}</span>
              <span>{rupees(l.cost_paise)}</span>
            </li>
          ))}
        </ul>
        <dl className="bill-sums">
          <div><dt>Food</dt><dd>{rupees(plan.subtotal_paise)}</dd></div>
          <div><dt>Tax, {event.tax_percent}%</dt><dd>{rupees(plan.tax_paise)}</dd></div>
          {plan.fee_paise > 0 && <div><dt>Delivery fee</dt><dd>{rupees(plan.fee_paise)}</dd></div>}
          <div className="bill-total"><dt>Total</dt><dd>{rupees(plan.total_paise)}</dd></div>
        </dl>
        <p>
          {event.host_is_treating
            ? `${event.host_name} is treating.`
            : `Split equally, that is about ${rupees(Math.ceil(plan.total_paise / Math.max(plan.shares.length, 1) / 100) * 100)} each.`}{' '}
          The budget is {rupees(event.budget_rupees * 100)}.
        </p>
        <p>
          {plan.leftovers.length
            ? `Left over: ${list(plan.leftovers.map((l) => `${portions(l.quarters)} of ${dish(l.dish_id)}`.replace(/of a portion of/, 'portion of')))}.`
            : 'Nothing is left over.'}
        </p>
      </section>
      <section aria-labelledby="shares-title">
        <h2 id="shares-title">Who gets what</h2>
        <p className="hint">One full plate is one portion.</p>
        <ul className="shares">
          {plan.shares.map((s) => (
            <li key={s.person_id}>
              <Figure name={s.name} />
              <div className="share-words">
                <b>{s.name}</b>
                <span>{list(s.portions.map((p) => `${quantity(p.quarters)} ${dish(p.dish_id)}`))}</span>
                <span className="reason">{likedText(s.liked_share)}</span>
              </div>
              <Plates portions={s.portions} colour={colour} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Trouble({ plan, event }: { plan: OrderPlan; event: EventView }) {
  const people = namesOf(plan.people_without_dish, event.people)
  const views = {
    over_budget: ['The budget is too small', 'Raise the budget, or add cheaper dishes to the menu.'],
    no_dish: people.length
      ? [`Nothing on the menu for ${list(people)}`, 'Add a dish that suits, then plan again.']
      : ['This menu cannot feed everyone', 'Add more dishes, or bigger ones, then plan again.'],
    timeout: ['Planning took too long', 'Try again. If it happens again, a shorter menu is quicker to plan.'],
    nobody: ['Nobody is in yet', 'Share the link, then come back when people have answered.'],
    ok: ['', ''],
  }
  const [title, advice] = views[plan.status]
  return (
    <section className="trouble">
      <h2>{title}</h2>
      {plan.status === 'over_budget' && plan.minimum_paise !== null && (
        <p className="figure-money" aria-hidden="true">{rupees(plan.minimum_paise)}</p>
      )}
      <p>{plan.reason}</p>
      <p>{advice}</p>
      {plan.status === 'over_budget' || plan.status === 'no_dish' ? (
        <Link to={`${eventPath(event.id)}#edit`} className="button">Edit menu and budget</Link>
      ) : (
        plan.status === 'nobody' && <Link to={eventPath(event.id)} className="button">Go back to the event</Link>
      )}
    </section>
  )
}

export default function Plan({ id }: { id: string }) {
  const { event, problem, apply, refresh } = useEvent(id)
  const { organiser } = useSaved(id)
  const [draft, setDraft] = useState<{ plan: OrderPlan; basis: string } | null>(null)
  const [outdated, setOutdated] = useState(false)
  const [error, setError] = useState('')
  const [planning, setPlanning] = useState(false)

  if (!event || problem?.kind === 'missing') return <NoEvent problem={problem} retry={refresh} />

  const confirmed = event.plan_confirmed ? event.plan : null
  const shown = confirmed ?? draft?.plan ?? null
  const stale = !confirmed && draft !== null && (outdated || draft.basis !== basis(event))

  const title = confirmed ? 'The order is set' : shown?.status === 'ok' ? 'Here is the order' : 'Plan the order'

  const plan = async () => {
    setError('')
    setPlanning(true)
    window.scrollTo(0, 0)
    try {
      const before = basis(event)
      setDraft({ plan: await api.order(id, organiser!), basis: before })
      setOutdated(false)
      refresh()
    } catch (e) {
      setError(messageOf(e))
    }
    setPlanning(false)
  }
  const confirm = async () => {
    setError('')
    try {
      apply(await api.patch(id, organiser!, { plan_confirmed: true }))
      window.scrollTo(0, 0)
    } catch (e) {
      if (statusOf(e) === 409) setOutdated(true)
      else setError(messageOf(e))
      refresh()
    }
  }

  const unlock = async () => {
    setError('')
    try {
      apply(await api.patch(id, organiser!, { locked: false }))
      setDraft(null)
      window.scrollTo(0, 0)
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <>
      <TopBar />
      <div className="band">
        {event.is_sample && <p className="sample-tag">Sample event. All of it is invented.</p>}
        <PageTitle page={`Order: ${event.title}`} step={planning ? 'planning' : confirmed ? 'set' : shown ? 'draft' : 'start'}>
          {title}
        </PageTitle>
        <p className="facts">
          {titleOf(event)}, {event.headcount} {event.headcount === 1 ? 'person' : 'people'} in.{' '}
          <Link to={eventPath(id)} className="text-link">Back to the event</Link>
        </p>
        {shown?.status === 'ok' && <p className="plan-reason">{shown.reason}</p>}
      </div>
      <p role="status" className="sr-only">{!planning && shown && `${title}. ${shown.reason}`}</p>
      <main className="page">
        {planning ? (
          <Loading what={`Working out the order for ${event.headcount}. A big group can take a few seconds.`} />
        ) : (
          <>
            {!shown && !organiser && (
              <section className="trouble">
                <h2>The order is not confirmed yet</h2>
                <p>{event.host_name} is still working on it. This page shows the order as soon as it is confirmed.</p>
                <Link to={eventPath(id)} className="button">See who is coming</Link>
              </section>
            )}

            {!shown && organiser && (
              <section className="trouble">
                {event.headcount === 0 || event.menu.length === 0 ? (
                  <>
                    <h2>{event.headcount === 0 ? 'Nobody is in yet' : 'The menu is empty'}</h2>
                    <p>{event.headcount === 0 ? 'Come back when at least one person is in.' : 'Add a few dishes first, so there is something to order.'}</p>
                    <Link to={event.menu.length ? eventPath(id) : `${eventPath(id)}#edit`} className="button">
                  {event.menu.length ? 'Go to the event' : 'Add the menu'}
                </Link>
                  </>
                ) : (
                  <>
                    <h2>Ready to plan for {event.headcount}</h2>
                    <p>
                      We look for an order within {rupees(event.budget_rupees * 100)} where everyone gets enough food they can eat,
                      with as much of what they like as the budget allows.
                    </p>
                    <ActionButton run={plan} busyText="Planning">Plan the order</ActionButton>
                  </>
                )}
              </section>
            )}

            {stale && (
              <div className="notice" role="status">
                <p>Something changed since this plan was made, so it cannot be confirmed.</p>
              </div>
            )}
            {shown && (shown.status === 'ok' ? <Order plan={shown} event={event} /> : <Trouble plan={shown} event={event} />)}
            <ErrorNote>{error}</ErrorNote>

            {shown && (
              <div className="plan-actions">
                {confirmed && organiser && (
                  <div className="button-row">
                    <CopyButton text={orderText(event.when, confirmed)} done="Order copied">Copy the order for the restaurant</CopyButton>
                    <Link to={eventPath(event.id, 'bill')} className="button quiet">Split the bill</Link>
                    <ActionButton className="button quiet" run={unlock} busyText="Unlocking">Unlock to change the plan</ActionButton>
                  </div>
                )}
                {!confirmed && (
                  <div className="button-row">
                    {shown.status === 'ok' && !stale && (
                      <ActionButton run={confirm} busyText="Confirming the plan">Confirm plan</ActionButton>
                    )}
                    {(stale || shown.status === 'timeout') && (
                      <ActionButton run={plan} busyText="Planning again">Plan again</ActionButton>
                    )}
                  </div>
                )}
                {shown.status === 'ok' && (
                  <p className="hint">
                    {!confirmed && 'Confirming locks everyone\'s answers and shows this order to all guests. '}
                    This app does not place the order or take payment. Call or message the restaurant yourself.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </main>
      <p role="status" className={problem ? 'reconnecting' : 'sr-only'}>{problem && 'Reconnecting'}</p>
    </>
  )
}
