import { fakeEvent } from './fake'

// Placeholder that proves the shared types and sample data work. Agent D replaces it.
export default function App() {
  return (
    <main>
      <h1>{fakeEvent.title}</h1>
      <p>{fakeEvent.headcount} coming</p>
      <ul>
        {fakeEvent.people.map((p) => (
          <li key={p.id}>
            {p.name}: {p.reason}
          </li>
        ))}
      </ul>
    </main>
  )
}
