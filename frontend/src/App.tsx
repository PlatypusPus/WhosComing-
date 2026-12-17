import { usePath } from './lib/route'
import Answer from './pages/Answer'
import Bill from './pages/Bill'
import Create from './pages/Create'
import Home from './pages/Home'
import Live from './pages/Live'
import Plan from './pages/Plan'
import { Link, PageTitle, TopBar } from './parts/Bits'

function eventId(raw: string) {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export default function App() {
  const path = usePath()
  if (path === '/') return <Home />
  if (path === '/new') return <Create />
  const match = /^\/e\/([^/]+)(?:\/(answer|plan|bill))?\/?$/.exec(path)
  if (match) {
    const id = eventId(match[1])
    if (match[2] === 'answer') return <Answer key={id} id={id} />
    if (match[2] === 'plan') return <Plan key={id} id={id} />
    if (match[2] === 'bill') return <Bill key={id} id={id} />
    return <Live key={id} id={id} />
  }
  return (
    <>
      <TopBar />
      <main className="page message-page">
        <PageTitle>There is no page here</PageTitle>
        <p>Check the link, or start from the beginning.</p>
        <Link to="/" className="button">Go to the start page</Link>
      </main>
    </>
  )
}
