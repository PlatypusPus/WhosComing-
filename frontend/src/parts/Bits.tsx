import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { go, hasMoved, inviteLink } from '../lib/route'
import type { Problem } from '../lib/useEvent'

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const open = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    go(to)
  }
  return (
    <a href={to} className={className} onClick={open}>
      {children}
    </a>
  )
}

export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <Link to="/" className="wordmark">
        <img src="/favicon.svg" alt="" width="32" height="32" />
        Who's Coming?
      </Link>
      {children}
    </header>
  )
}

/** Takes focus after moving between pages, so keyboards and screen readers start in the right place. */
export function PageTitle({ children, page, step }: {
  children: string
  page?: string
  /** Changes when the main part of the page is replaced, so focus is not left on something gone. */
  step?: string
}) {
  const ref = useRef<HTMLHeadingElement>(null)
  const text = page ?? children
  useEffect(() => {
    document.title = `${text} | Who's Coming?`
  }, [text])
  const last = useRef(step)
  useEffect(() => {
    if (hasMoved() || last.current !== step) ref.current?.focus({ preventScroll: true })
    last.current = step
  }, [step])
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  )
}

/** A button that cannot be pressed twice while its work is running. */
export function ActionButton({
  run, children, busyText, className = 'button',
}: {
  run: () => Promise<unknown>
  children: ReactNode
  busyText: string
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const press = async () => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await run()
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return (
    <button type="button" className={className} onClick={press} aria-disabled={busy}>
      {busy ? busyText : children}
    </button>
  )
}

/** A value with a button on each side. A side with no action is switched off. */
export function Stepper({ label, fewer, more, onFewer, onMore, children }: {
  label: string
  fewer: string
  more: string
  onFewer?: () => void
  onMore?: () => void
  children: ReactNode
}) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        <button type="button" aria-label={fewer} disabled={!onFewer} onClick={onFewer}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12" /></svg>
        </button>
        <output>{children}</output>
        <button type="button" aria-label={more} disabled={!onMore} onClick={onMore}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12" /></svg>
        </button>
      </div>
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <div role="alert">{children && <p className="error-note">{children}</p>}</div>
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="loading" role="status">
      <img src="/favicon.svg" alt="" width="72" height="72" />
      <p>{what}</p>
    </div>
  )
}

/** Shown in place of a page when there is no event to show. */
export function NoEvent({ problem, retry }: { problem: Problem | null; retry: () => void }) {
  if (!problem)
    return (
      <>
        <TopBar />
        <main className="page">
          <Loading what="Opening the event" />
        </main>
      </>
    )
  const missing = problem.kind === 'missing'
  return (
    <>
      <TopBar />
      <main className="page message-page">
        <PageTitle>{missing ? 'We could not find this event' : 'We could not open this event'}</PageTitle>
        <p>
          {missing
            ? 'The link may be cut short, or the event may have expired. Events are kept for 30 days. Ask the organiser to send the link again.'
            : `${problem.message} We keep trying in the background.`}
        </p>
        <div className="button-row">
          {missing ? (
            <Link to="/" className="button">Go to the start page</Link>
          ) : (
            <button type="button" className="button" onClick={retry}>Try again now</button>
          )}
        </div>
      </main>
    </>
  )
}

/** Copies text and says so. If copying is blocked, it shows the text to copy by hand. */
function useCopy() {
  const [said, setSaid] = useState('')
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setSaid(done)
      window.setTimeout(() => setSaid(''), 6000)
    } catch {
      setSaid(`Copy this: ${text}`) // stays, because selecting it by hand takes time
    }
  }
  return [said, copy] as const
}

export function CopyButton({ text, done, children, className = 'button' }: {
  text: string
  done: string
  children: ReactNode
  className?: string
}) {
  const [said, copy] = useCopy()
  return (
    <span className="share">
      <button type="button" className={className} onClick={() => copy(text, done)}>{children}</button>
      <span role="status" className={said ? 'toast left' : 'sr-only'}>{said}</span>
    </span>
  )
}

export function ShareButton({
  id, title, copyOnly, children = 'Share link', className = 'button quiet',
}: {
  id: string
  title: string
  copyOnly?: boolean
  children?: ReactNode
  className?: string
}) {
  const [said, copyText] = useCopy()
  const link = inviteLink(id)
  const copy = () => copyText(link, 'Link copied')
  const share = async () => {
    if (copyOnly || !navigator.share) return copy()
    try {
      await navigator.share({ title, text: `${title}: are you coming?`, url: link })
    } catch (error) {
      // Closing the share sheet is not a failure. Anything else falls back to copying.
      if ((error as Error).name !== 'AbortError') await copy()
    }
  }
  return (
    <span className="share">
      <button type="button" className={className} onClick={share}>{children}</button>
      <span role="status" className={said ? 'toast' : 'sr-only'}>{said}</span>
    </span>
  )
}
