// Defect found by the independent review. It failed before the fix.
import { expect, test } from 'vitest'
import { parseMenu } from './parse'

test('a pasted price with paise is never quietly lowered', () => {
  const price = Number(parseMenu('Paneer tikka 249.50 veg')[0].price)
  expect(price).toBeGreaterThanOrEqual(249.5) // 250 (rounded up) or 249.5 (the form then asks for whole rupees)
})
