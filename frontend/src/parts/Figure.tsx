// A small drawn guest. Looks come from the name, so a person looks the same on every screen.
import type { Status } from '../types'

const SKIN = ['#f0c297', '#dba471', '#c1854f', '#9c6236', '#7a4826']
const CLOTH = ['#c4124f', '#1d5fa8', '#0c7d78', '#7a2a8c', '#e2571e', '#ffffff']
const HAIR = ['#2a1218', '#3b1a14', '#1c1420', '#5c2a18']

function hash(name: string) {
  let h = 59291
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  // Extra mixing, so short names still differ in every group of bits.
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}

const BACK = [
  null,
  <path key="long" d="M16 24a16 16 0 0 1 32 0v18q0 5-5 5H21q-5 0-5-5z" />,
  <circle key="bun" cx="32" cy="7" r="6.5" />,
  <path key="curls" d="M14 25q-3-7 3-11 1-8 9-8 6-5 12 0 8 0 9 8 6 4 3 11 2 8-5 11H19q-7-3-5-11z" />,
  <path key="bob" d="M15.5 24a16.5 16.5 0 0 1 33 0v10q0 4-4 4h-25q-4 0-4-4z" />,
  <path key="braid" d="M43 20q8 3 6 12 2 4-1 8 2 5-3 9-4-4-2-9-2-4 0-8z" />,
]
const FRONT = [
  <path key="short" d="M18.5 24q-2-15 13.5-15.5Q47.5 9 45.5 24q-2-7-7-8-9 3-14 0-4 2-6 8z" />,
  <path key="parting" d="M18.5 26q-1-17 13.5-17t13.5 17q-3-9-12-13.5Q22 16 18.5 26z" />,
  <path key="swept" d="M18.5 24q-1-15 13.5-15t13.5 15q-5-8-13.5-8t-13.5 8z" />,
]

export default function Figure({ name, status = 'in' }: { name: string; status?: Status }) {
  if (status === 'no_reply')
    return (
      <svg className="figure" viewBox="0 0 64 64" aria-hidden="true">
        <g fill="#fff" stroke="#8a4d68" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round">
          <path d="M8 63q1-18 24-18t24 18" />
          <circle cx="32" cy="25" r="15" />
        </g>
        <g fill="#8a4d68">
          <circle cx="26" cy="26" r="2" />
          <circle cx="32" cy="26" r="2" />
          <circle cx="38" cy="26" r="2" />
        </g>
      </svg>
    )
  const h = hash(name)
  const pick = (from: string[], shift: number) => from[(h >>> shift) % from.length]
  const skin = pick(SKIN, 3)
  const hair = pick(HAIR, 7)
  const style = (h >>> 15) % BACK.length
  return (
    <svg className={`figure figure-${status}`} viewBox="0 0 64 64" aria-hidden="true">
      <g fill={hair}>{BACK[style]}</g>
      <path d="M6 64q0-18 18-20h16q18 2 18 20z" fill={pick(CLOTH, 11)} />
      <path d="M26 36h12v9q-6 7-12 0z" fill={skin} />
      <path d="M26 41q6 5 12 0v2q-6 5-12 0z" opacity=".25" />
      <ellipse cx="32" cy="25" rx="13.5" ry="14.5" fill={skin} />
      <g fill={hair}>{FRONT[style % FRONT.length]}</g>
      <g fill="#2a1218">
        <circle cx="26.5" cy="26" r="1.7" />
        <circle cx="37.5" cy="26" r="1.7" />
      </g>
      {h % 4 === 0 && (
        <g fill="none" stroke="#2a1218" strokeWidth="1.3">
          <circle cx="26.5" cy="26" r="4.3" />
          <circle cx="37.5" cy="26" r="4.3" />
          <path d="M30.8 26h2.4" />
        </g>
      )}
      {status === 'in' ? (
        <path d="M26 31.5h12a6 5.5 0 0 1-12 0z" fill="#fff" stroke="#2a1218" strokeWidth="1.2" strokeLinejoin="round" />
      ) : (
        <path
          d={status === 'out' ? 'M28 34.5q4-2.5 8 0' : 'M29 33.5h6'}
          fill="none" stroke="#2a1218" strokeWidth="1.6" strokeLinecap="round"
        />
      )}
    </svg>
  )
}
