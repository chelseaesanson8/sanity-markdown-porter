export type DateResult =
  {ok: true; date: string; time?: string; iso: string} | {ok: false; reason: string}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const pad = (value: number): string => String(value).padStart(2, '0')

interface Parts {
  year: number
  month: number
  day: number
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
}

function readDay(text: string): Parts | {reason: string} | null {
  let match =
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text) ?? /^(\d{4})(\d\d)(\d\d)$/.exec(text)
  if (match) return {year: Number(match[1]), month: Number(match[2]), day: Number(match[3])}

  const words = text.replace(/^[a-z]+day,?\s+/i, '').replace(/(\d)(st|nd|rd|th)\b/i, '$1')
  match = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(words)
  if (match) return {year: Number(match[3]), month: monthNumber(match[1]), day: Number(match[2])}
  match = /^(\d{1,2})[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4})$/i.exec(words)
  if (match) return {year: Number(match[3]), month: monthNumber(match[2]), day: Number(match[1])}

  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text)
  if (match) {
    const [first, second, year] = match.slice(1).map(Number)
    if (first === second) return {year, month: first, day: second}
    if (first > 12) return {year, month: second, day: first}
    if (second > 12) return {year, month: first, day: second}
    const day = (month: number, date: number) => `${LONG_MONTHS[month - 1]} ${date}`
    const [one, two] = [day(first, second), day(second, first)]
    const example = `${year}-${pad(first)}-${pad(second)}`
    return {
      reason: `This could be ${one} or ${two}, ${year}. Type the one you mean, such as ${example}.`,
    }
  }
  return null
}

/**
 * Reads the date formats Notion, Obsidian and people use. Never guesses: a date that could mean two
 * days, or a day that does not exist, comes back with a reason.
 */
export function parseDate(input: string): DateResult {
  const text = input.trim().replace(/^@/, '')
  if (text === '') return {ok: false, reason: 'No date given.'}

  const timed =
    /^(.*?\d)(?:T|,?\s+(?:at\s+)?)(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([ap]m)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i.exec(
      text,
    )
  const day = readDay(timed ? timed[1].trim() : text)

  if (!day) {
    return {ok: false, reason: `"${input}" is not a date we can read. Try 2026-03-14.`}
  }
  if ('reason' in day) return {ok: false, reason: day.reason}

  const {year, month, day: dayOfMonth} = day
  const check = new Date(Date.UTC(year, month - 1, dayOfMonth))
  if (month < 1 || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== dayOfMonth) {
    return {ok: false, reason: `"${input}" is not a real calendar date.`}
  }
  const date = `${year}-${pad(month)}-${pad(dayOfMonth)}`

  // With no time, noon UTC keeps the same calendar day for readers almost everywhere.
  if (!timed) return {ok: true, date, iso: `${date}T12:00:00.000Z`}

  let hours = Number(timed[2])
  const half = timed[5]?.toLowerCase()
  if (half) {
    if (hours < 1 || hours > 12)
      return {ok: false, reason: `"${input}" has a time that does not exist.`}
    hours = (hours % 12) + (half === 'pm' ? 12 : 0)
  }
  const [minutes, seconds] = [Number(timed[3]), Number(timed[4] ?? 0)]
  if (hours > 23 || minutes > 59 || seconds > 59) {
    return {ok: false, reason: `"${input}" has a time that does not exist.`}
  }
  const time = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  const zone = timed[6]
  const offset = zone && /^[+-]/.test(zone) ? zone.replace(/^(.\d\d):?(\d\d)$/, '$1:$2') : 'Z'
  // A time with no zone means the writer's own clock, which is this browser's.
  const moment = zone
    ? new Date(`${date}T${time}${offset}`)
    : new Date(year, month - 1, dayOfMonth, hours, minutes, seconds)
  return {ok: true, date, time, iso: moment.toISOString()}
}
