import { budgetOf, foodEach, peopleOf, type Money } from '../lib/money'
import { Stepper } from './Bits'

const MIN = 50
const MAX = 1500
const IDEAS = [150, 300, 500, 800]
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

/** Fills up as the budget for each person grows. Only a picture: the planner decides the real food. */
function Thali({ each }: { each: number }) {
  return (
    <svg className="thali" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="103" r="95" fill="#8fa0a8" />
      <circle cx="100" cy="98" r="95" fill="#eef2f4" />
      <circle cx="100" cy="98" r="83" fill="#cdd7dc" />
      <g className="food">
        <path d="M60 112q4-34 40-34t40 34q-40 20-80 0z" fill="#fff6dc" />
        <g fill="#15703a"><circle cx="84" cy="97" r="3" /><circle cx="103" cy="90" r="3" /><circle cx="116" cy="103" r="3" /></g>
      </g>
      {each >= 150 && <g className="food"><circle cx="58" cy="62" r="23" fill="#8fa0a8" /><circle cx="58" cy="60" r="19" fill="#ffc629" /><path d="M48 58q10-7 20 1" fill="none" stroke="#c98a00" strokeWidth="3" strokeLinecap="round" /></g>}
      {each >= 250 && <g className="food"><circle cx="142" cy="62" r="23" fill="#8fa0a8" /><circle cx="142" cy="60" r="19" fill="#e2571e" /><rect x="132" y="51" width="11" height="10" rx="2" fill="#fff6dc" /><rect x="143" y="61" width="10" height="9" rx="2" fill="#fff6dc" /></g>}
      {each >= 400 && <g className="food"><ellipse cx="66" cy="145" rx="29" ry="18" fill="#e9b872" /><path d="M48 141q18-9 36 2" fill="none" stroke="#b97c34" strokeWidth="3" strokeLinecap="round" /></g>}
      {each >= 600 && <g className="food"><circle cx="100" cy="43" r="19" fill="#8fa0a8" /><circle cx="100" cy="41" r="15" fill="#1f7a3f" /><circle cx="95" cy="39" r="4" fill="#9fdc7c" /><circle cx="105" cy="44" r="4" fill="#9fdc7c" /></g>}
      {each >= 800 && <g className="food" fill="#a34a1c"><circle cx="126" cy="148" r="13" /><circle cx="147" cy="136" r="13" /><g fill="#ffe1b0"><circle cx="122" cy="144" r="3" /><circle cx="143" cy="132" r="3" /></g></g>}
    </svg>
  )
}

interface Props {
  part?: 'each' | 'total' // the create page shows one half a screen. Left out, both show
  value: Money
  guests: number
  onChange: (m: Money) => void
}

export default function Budget({ part, value, guests, onChange }: Props) {
  const people = peopleOf(value, guests)
  const budget = budgetOf(value, guests)
  const each = Math.floor(Number(budget) / people)
  const food = foodEach(Number(budget), Number(value.tax), Number(value.fee), people)
  const setEach = (amount: number) => onChange({ ...value, each: amount })
  const setPeople = (count: number) => onChange({ ...value, people: count })
  const slide = Math.min(MAX, Math.max(MIN, each))
  return (
    <div className="budget">
      {part !== 'total' && <div className="budget-main">
        <Thali each={each} />
        <div className="budget-words">
          <p><span className="figure-money">{rupees(each)}</span> <b>for each person</b></p>
          <input
            type="range" aria-label="Budget for each person" min={MIN} max={MAX} step={10} value={slide}
            aria-valuetext={`${rupees(each)} each, ${rupees(Number(budget))} in total`}
            style={{ '--filled': `${((slide - MIN) / (MAX - MIN)) * 100}%` } as React.CSSProperties}
            onChange={(e) => setEach(Number(e.target.value))}
          />
          <div className="pills even" role="group" aria-label="Quick amounts for each person">
            {IDEAS.map((n) => (
              <button key={n} type="button" className="pill" aria-pressed={each === n} onClick={() => setEach(n)}>{rupees(n)}</button>
            ))}
          </div>
        </div>
      </div>}
      {part !== 'each' && <>
      <Stepper label="People to budget for" fewer="Fewer people" more="More people"
        onFewer={people > 1 ? () => setPeople(people - 1) : undefined} onMore={people < 40 ? () => setPeople(people + 1) : undefined}>
        {people}
      </Stepper>
      <label className="total">
        Total budget, ₹
        <input
          name="budget" type="number" inputMode="numeric" min={0} max={1000000} step={1} required value={budget}
          onChange={(e) => onChange({ ...value, each: null, budget: e.target.value })}
        />
      </label>
      <div className="fields pair">
        <label>
          Tax, %
          <input name="tax" type="number" inputMode="decimal" min={0} max={50} step="any" required value={value.tax}
            onChange={(e) => onChange({ ...value, tax: e.target.value })} />
        </label>
        <label>
          Delivery fee, ₹
          <input name="fee" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={value.fee}
            onChange={(e) => onChange({ ...value, fee: e.target.value })} />
        </label>
      </div>
      </>}
      <p className="sentence">
        {food ? `After tax and delivery, that is about ${rupees(food)} of food each.` : 'Tax and delivery use up the whole budget. Raise it a little.'}
      </p>
    </div>
  )
}
