import { expect, test } from 'vitest'
import { addDays, firstOfMonth, icsOf, month, shiftTime, timeText } from './calendar'
import { budgetOf, foodEach, type Money } from './money'

test('months have the right days under the right weekdays', () => {
  const december = month('2026-12-19')
  expect(december.gap).toBe(1) // 1 December 2026 is a Tuesday
  expect(december.days).toHaveLength(31)
  expect(month('2028-02-10').days.at(-1)).toBe('2028-02-29')
  expect(month('2026-11-01').gap).toBe(6) // a Sunday
})

test('days and months roll over the end of a year', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(firstOfMonth('2026-12-31', 1)).toBe('2027-01-01')
  expect(firstOfMonth('2027-01-31', -1)).toBe('2026-12-01')
})

test('times step around midnight and read like people say them', () => {
  expect(shiftTime('23:45', 15)).toBe('00:00')
  expect(shiftTime('00:00', -15)).toBe('23:45')
  expect(['00:15', '12:00', '13:00'].map(timeText)).toEqual(['12:15 am', '12:00 pm', '1:00 pm'])
})

test('a budget for each person follows the list, and a typed total does not', () => {
  const money: Money = { budget: '', each: 300, people: null, tax: '5', fee: '0' }
  expect(budgetOf(money, 4)).toBe('1200')
  expect(budgetOf(money, 0)).toBe('300')
  expect(budgetOf({ ...money, people: 10 }, 4)).toBe('3000')
  expect(budgetOf({ ...money, each: null, budget: '1500' }, 4)).toBe('1500')
})

test('tax and delivery come out of the budget', () => {
  expect(foodEach(1110, 5, 60, 5)).toBe(200)
  expect(foodEach(50, 5, 60, 5)).toBe(0)
})

test('a calendar file starts at the planned local time and runs two hours, past midnight too', () => {
  const ics = icsOf('Lunch, then cake', '2026-12-20T23:00', "Meera's terrace", 'https://whoscoming.shov.in/e/abc')!
  expect(ics).toContain('DTSTART:20261220T230000')
  expect(ics).toContain('DTEND:20261221T010000')
  expect(ics).toContain('SUMMARY:Lunch\\, then cake')
  expect(icsOf('Lunch', 'Sunday', '', 'x')).toBeNull()
})
