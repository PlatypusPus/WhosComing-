import { useState, type CSSProperties } from 'react'
import { api, messageOf } from '../api'
import { eventPath, go } from '../lib/route'
import { remember, savedEvents } from '../lib/storage'
import { ActionButton, ErrorNote, Link, PageTitle, TopBar } from '../parts/Bits'
import Seat from '../parts/Seat'

// Drawings only. These are not people.
const GUESTS = ['anar', 'kesar', 'imli', 'elaichi', 'jeera', 'saunf', 'haldi', 'methi', 'kalonji']

export default function Home() {
  const [error, setError] = useState('')
  const [mine] = useState(savedEvents)

  const openSample = async () => {
    setError('')
    try {
      const made = await api.demo()
      remember(made.event_id, {
        title: 'Sample event', organiser: made.organiser_token, unlock: made.unlock_person_id,
      })
      go(eventPath(made.event_id))
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <div className="home">
      <TopBar />
      <main>
        <section className="hero">
          <div className="hero-words">
            <PageTitle page="Plan a group lunch">I'm in if you're in.</PageTitle>
            <p className="promise">
              Everyone says who they would come with. We work out who is really coming, then what to order.
            </p>
            <div className="button-row">
              <ActionButton run={openSample} busyText="Opening the sample">Try the sample event</ActionButton>
              <Link to="/new" className="button dark">Create an event</Link>
            </div>
            <ErrorNote>{error}</ErrorNote>
          </div>
          <ul className="hero-table" aria-hidden="true">
            {GUESTS.map((id, i) => (
              <li key={id} className="seat" style={{ '--i': i } as CSSProperties}>
                <Seat name={id} />
              </li>
            ))}
          </ul>
        </section>

        <section className="page home-more">
          {mine.length > 0 && (
            <div>
              <h2>Events on this device</h2>
              <ul className="my-events">
                {mine.map(({ id, saved }) => (
                  <li key={id}>
                    <Link to={eventPath(id)}>{saved.title!}</Link>
                    <span>{saved.organiser ? 'You are organising' : 'You were invited'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h2>How it works</h2>
            <ol className="steps">
              <li><p><b>Share one link.</b> Nobody needs an account.</p></li>
              <li><p><b>People answer honestly.</b> Yes, no, or "I'm in if Asha comes".</p></li>
              <li><p><b>One yes can fill the table.</b> Everyone who was waiting on it is in too.</p></li>
              <li><p><b>Order what people like.</b> You get a fair order that fits your budget.</p></li>
            </ol>
          </div>
        </section>
      </main>
    </div>
  )
}
