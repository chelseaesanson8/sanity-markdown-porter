import {expect, test} from 'vitest'

import {parseDate} from './parseDate'

test.each([
  ['2026-03-14', '2026-03-14'],
  ['2026/3/4', '2026-03-04'],
  ['March 5, 2026', '2026-03-05'],
  ['Friday, 5th December 2025', '2025-12-05'],
  ['5 Dec 2025', '2025-12-05'],
  ['25/12/2026', '2026-12-25'],
  ['12-25-2026', '2026-12-25'],
  ['04/04/2026', '2026-04-04'],
])('%s', (input, date) => {
  expect(parseDate(input)).toMatchObject({ok: true, date, iso: `${date}T12:00:00.000Z`})
})

test('keeps times and time zones', () => {
  expect(parseDate('2026-03-14T09:30:00Z')).toMatchObject({iso: '2026-03-14T09:30:00.000Z'})
  expect(parseDate('2026-03-14 09:30 +02:00')).toMatchObject({iso: '2026-03-14T07:30:00.000Z'})
  expect(parseDate('March 5, 2026 3:00 PM')).toMatchObject({
    date: '2026-03-05',
    iso: new Date(2026, 2, 5, 15).toISOString(),
  })
  expect(parseDate('March 5, 2026 12:15 AM')).toMatchObject({time: '00:15:00'})
})

test.each([
  ['03/04/2026', /March 4 or April 3, 2026/],
  ['2026-02-30', /not a real calendar date/],
  ['someday', /not a date/],
  ['2026-03-14 25:00', /time that does not exist/],
])('refuses %s', (input, reason) => {
  const result = parseDate(input)
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.reason).toMatch(reason)
})
