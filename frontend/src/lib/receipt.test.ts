import { describe, expect, it } from 'vitest'
import { inkLevel, readBill, rowsOf, scoreOf } from './receipt'

// Parts of what the reader really returned for two bill photos Shovn took, kept as read, mistakes included.
// Names of people and staff are left out.
const pizza = `Description Price Quy. Disc. Amount
Sausa FER
S00 es Es coll 0 289.00
Add-on Cheese to GB
3000 1 0 30.00
118 B [] 18
Pepsi - Tr a
Be — — 570
Invoice Discount gm 4 (4 + Ys wa
Total Amount (Befol® Tax) fr 7
. See 25 5% F 922¢ ld 10.04
CGST @ 25% 10.94
Gross Amount 458.88
Round Off 0.15
Bill Amount 459.00
Cash 500.00
Cash Refund 41.00
Tel.:+91-124-4566300;4786000`

const juice = `Inv No: BEI) Date : 15/12/26
Oty Particulars Rate Amount
1 POMOGRANATE 161.90 161.90
MILKSHAKE MEDIUM
1 CHICKOD MILKSHAKE 171.42 171.42
| Total Items: 2 Total tv:2
Tab Total: 33.32
CGST2.5%: 8.34
SGST2.5%: 8.34
Net Amount: B00
cash : 350.00`

describe('readBill', () => {
  it('finds the priced items and the final figure, not the cash handed over', () => {
    expect(readBill(pizza)).toEqual({
      lines: [{ name: 'Sausa FER', amount: '289.00' }, { name: 'Add-on Cheese to GB', amount: '30.00' }],
      total: '459.00',
    })
  })

  it('names items from their own line, skips a misread subtotal and takes the one payment as the total', () => {
    expect(readBill(juice)).toEqual({
      lines: [{ name: 'POMOGRANATE', amount: '161.90' }, { name: 'CHICKOD MILKSHAKE', amount: '171.42' }],
      total: '350.00',
    })
  })

  it('finds nothing on an order ticket with no prices', () => {
    expect(readBill('Subway\nChilli Bean Patty Rice I\nAddon: Olives')).toEqual({ lines: [], total: '' })
  })
})

describe('reading helpers', () => {
  const box = (text: string, x0: number, y0: number) => ({ text, bbox: { x0, y0, x1: x0 + 50, y1: y0 + 20 } })

  it('puts a name and a price read as separate columns back on one row', () => {
    expect(rowsOf([box('289.00', 300, 102), box('Bill Amount', 0, 140), box('Pizza', 0, 100), box('459.00', 300, 143)]))
      .toBe('Pizza 289.00\nBill Amount 459.00')
  })

  it('skips an amount whose label was read on another row', () => {
    expect(readBill('Pizza 289.00\n10.94').lines).toEqual([{ name: 'Pizza', amount: '289.00' }])
  })

  it('adds what a subtotal shows was missed', () => {
    expect(readBill('Pizza 289.00\nSub Total 437.00\nBill Amount 459.00').lines[1]).toEqual({ name: 'Not read from the photo', amount: '148.00' })
  })

  it('scores a total that covers the items with tax above one that does not', () => {
    const lines = [{ name: 'a', amount: '100' }]
    expect(scoreOf({ lines, total: '105' })).toBeGreaterThan(scoreOf({ lines, total: '500' }))
    expect(scoreOf({ lines, total: '500' })).toBeGreaterThan(scoreOf({ lines, total: '' }))
  })

  it('finds the level between dark ink and light paper', () => {
    const hist = Array(256).fill(0)
    hist[30] = 100
    hist[220] = 900
    const level = inkLevel(hist)
    expect(level >= 30 && level < 220).toBe(true)
  })
})
