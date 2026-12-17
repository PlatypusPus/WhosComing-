// Small drawings about food: the Indian veg and non-veg marks, and plates cut into quarters.
import type { Diet, Portion } from '../types'

/** Green dot for veg, brown triangle for non-veg, as printed on food packets in India. */
export function DietMark({ diet }: { diet: Diet }) {
  const colour = diet === 'nonveg' ? '#8f3416' : '#15703a'
  return (
    <svg className="diet-mark" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="1.5" y="1.5" width="17" height="17" rx="2" fill="#fff" stroke={colour} strokeWidth="2" />
      {diet === 'nonveg' && <path d="M10 5l5 9H5z" fill={colour} />}
      {diet === 'veg' && <circle cx="10" cy="10" r="4.5" fill={colour} />}
      {diet === 'jain' && <path d="M5 14Q4 6 15 5q0 10-10 9z" fill={colour} />}
    </svg>
  )
}

const WEDGE = [
  'M16 16V5a11 11 0 0 1 11 11z',
  'M16 16h11a11 11 0 0 1-11 11z',
  'M16 16v11A11 11 0 0 1 5 16z',
  'M16 16H5A11 11 0 0 1 16 5z',
]

/** One plate is one portion. Each filled quarter is a quarter of a portion. */
export function Plates({ portions, colour }: { portions: Portion[]; colour: (dishId: string) => string }) {
  const quarters = portions.flatMap((p) => Array.from({ length: p.quarters }, () => colour(p.dish_id)))
  const plates = Array.from({ length: Math.ceil(quarters.length / 4) }, (_, i) => quarters.slice(i * 4, i * 4 + 4))
  return (
    <span className="plates" aria-hidden="true">
      {plates.map((plate, i) => (
        <svg key={i} viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="15" fill="#e3e9ec" stroke="#94a3ab" strokeWidth="1.5" />
          {plate.map((fill, q) => (
            <path key={q} d={WEDGE[q]} fill={fill} stroke="#e3e9ec" strokeWidth="1" />
          ))}
        </svg>
      ))}
    </span>
  )
}
