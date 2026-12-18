import { describe, expect, it, test } from 'vitest'
import { shareOut, splitBill, type BillLine, settle } from './bill'

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)

test('shares always add up to the amount, also for awkward and negative amounts', () => {
  for (const paise of [100, 1000, 1001, 7, -1000, -7, 0]) {
    for (const w of [{ a: 1, b: 1, c: 1 }, { a: 3, b: 4, c: 6 }, { a: 1 }, { a: 2, b: 0 }] as Record<string, number>[]) {
      expect(sum(shareOut(paise, w))).toBe(paise)
    }
  }
  expect(shareOut(1000, { a: 1, b: 1, c: 1 })).toEqual({ a: 334, b: 333, c: 333 })
  expect(shareOut(500, {})).toEqual({})
})

test('a dish follows portions eaten, and tax follows what each person had', () => {
  const lines: BillLine[] = [
    { id: '1', name: 'Paneer curry', amount: '300', who: { asha: 6, rahul: 3, meera: 3 } },
    { id: '2', name: 'Dal rice', amount: '120', who: { rahul: 1, meera: 1 } },
    { id: '3', name: 'Lassi', amount: '60', who: {} },
  ]
  const split = splitBill(lines, 52_800) // ₹480 of items plus ₹48 of tax and service
  expect(split.items).toBe(48_000)
  expect(split.extra).toBe(4_800)
  expect(split.unassigned).toBe(6_000)
  expect(split.each.asha).toBe(15_000 + 1_714) // ₹150 of the ₹420 assigned, so 150/420 of ₹48
  expect(sum(split.each)).toBe(52_800 - 6_000)
})

test('a discount lowers each share and nothing is lost to rounding', () => {
  const lines: BillLine[] = [{ id: '1', name: 'Thali', amount: '999.99', who: { a: 1, b: 1, c: 1 } }]
  const split = splitBill(lines, 90_000)
  expect(sum(split.each)).toBe(90_000)
  expect(splitBill(lines, null).extra).toBe(0)
})

describe('settle', () => {
  it('pays back whoever paid at the till, and every rupee is accounted for', () => {
    // Asha paid a 459 bill, Rahul a 350 bill. Shares: Asha 300, Rahul 300, Meera 209.
    expect(settle({ a: 45_900, r: 35_000 }, { a: 30_000, r: 30_000, m: 20_900 })).toEqual([
      { from: 'm', to: 'a', paise: 15_900 },
      { from: 'm', to: 'r', paise: 5_000 },
    ])
  })

  it('has nothing to do when everyone paid their own share', () => {
    expect(settle({ a: 100 }, { a: 100 })).toEqual([])
  })
})
