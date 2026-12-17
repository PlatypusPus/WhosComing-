export interface Money {
  budget: string
  tax: string
  fee: string
}

export default function MoneyFields({ value, onChange }: { value: Money; onChange: (m: Money) => void }) {
  return (
    <div className="fields three">
      <label>
        Food budget, ₹
        <input
          name="budget" type="number" inputMode="numeric" min={0} max={1000000} step={1} required value={value.budget}
          onChange={(e) => onChange({ ...value, budget: e.target.value })}
        />
      </label>
      <label>
        Tax, %
        <input
          name="tax" type="number" inputMode="decimal" min={0} max={50} step="any" required value={value.tax}
          onChange={(e) => onChange({ ...value, tax: e.target.value })}
        />
      </label>
      <label>
        Delivery fee, ₹
        <input
          name="fee" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={value.fee}
          onChange={(e) => onChange({ ...value, fee: e.target.value })}
        />
      </label>
    </div>
  )
}
