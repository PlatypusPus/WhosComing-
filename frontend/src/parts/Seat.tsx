import type { ReactNode } from 'react'
import Figure from './Figure'

function Plate({ full }: { full: boolean }) {
  return (
    <svg className="plate" viewBox="0 0 64 22" aria-hidden="true">
      <ellipse cx="32" cy="12" rx="29" ry="9.5" fill="#8fa0a8" />
      <ellipse cx="32" cy="10" rx="29" ry="9" fill="#eef2f4" />
      <ellipse cx="32" cy="10.5" rx="23" ry="6.5" fill="#cdd7dc" />
      {full && (
        <g className="food">
          <path d="M14 11q4-9 16-8 9 0 10 8-12 5-26 0z" fill="#fff6dc" />
          <path d="M33 12q1-6 8-6t9 5q-8 4-17 1z" fill="#e2571e" />
          <circle cx="24" cy="6.5" r="1.2" fill="#15703a" />
          <circle cx="29" cy="8" r="1.2" fill="#15703a" />
        </g>
      )}
    </svg>
  )
}

/** Someone at the table. With no name it is an empty place. */
export default function Seat({ name, children }: { name?: string; children?: ReactNode }) {
  return (
    <>
      <div className="seat-figure">{name && <Figure name={name} />}</div>
      <div className="seat-table">
        <Plate full={!!name} />
      </div>
      {children && <div className="seat-words words">{children}</div>}
    </>
  )
}
