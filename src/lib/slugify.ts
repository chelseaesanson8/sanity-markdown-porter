const SPECIAL: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  ı: 'i',
  '&': ' and ',
}

/** Turns a title into a URL slug. Letters from other scripts are kept; accents are removed. */
export function slugify(input: string, maxLength = 96): string {
  const slug = input
    .toLowerCase()
    .replace(/[ßæœøđðþłı&]/g, (char) => SPECIAL[char] ?? char)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/['’‘"“”]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '')

  const chars = Array.from(slug)
  if (chars.length <= maxLength) return slug

  // Cut at a word boundary when there is one in the second half, so words are not chopped.
  const cut = chars.slice(0, maxLength).join('')
  const nextIsBoundary = chars[maxLength] === '-'
  const lastDash = cut.lastIndexOf('-')
  const atWord = !nextIsBoundary && lastDash > maxLength / 2 ? cut.slice(0, lastDash) : cut
  return atWord.replace(/-+$/, '')
}
