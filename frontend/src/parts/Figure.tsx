// A small drawn guest. Colours come from the name, so a person looks the same on every screen.
// They are characters on purpose: nobody is given a skin tone, hair or gender they did not choose.
import type { Status } from '../types'

const HEAD = ['#9fdcc6', '#cbb6f0', '#a8d4f5', '#d3e48c', '#fff3d6', '#f5a3c7']
const CLOTH = ['#c4124f', '#1d5fa8', '#0c7d78', '#7a2a8c', '#b8400f', '#15703a']

function hash(name: string) {
  let h = 59291
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  // Extra mixing, so short names still differ in every group of bits.
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}

const LEAF = '#15703a'
// What grows on top, like a garnish.
const TOP = [
  null,
  <path key="sprout" d="M32 12V6q-1-5-9-5 1 6 9 5 1-5 9-5-1 6-9 5" fill={LEAF} stroke={LEAF} strokeWidth="1.5" strokeLinejoin="round" />,
  <path key="leaf" d="M32 12q-3-7 5-11 4 7-5 11z" fill={LEAF} />,
  <path key="curl" d="M32 12q-1-7 4-8 5 0 3 4-2 2-3 0" fill="none" stroke="#4a0d2a" strokeWidth="2.4" strokeLinecap="round" />,
  <g key="berries" fill="#c4124f"><circle cx="28" cy="8" r="3.6" /><circle cx="35.5" cy="7" r="3.6" /></g>,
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
  return (
    <svg className={`figure figure-${status}`} viewBox="0 0 64 64" aria-hidden="true">
      {TOP[(h >>> 15) % TOP.length]}
      <path d="M6 64q0-20 20-20h12q20 0 20 20z" fill={pick(CLOTH, 11)} />
      <circle cx="32" cy="27" r="17" fill={pick(HEAD, 3)} stroke="#4a0d2a" strokeWidth="1.5" />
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
