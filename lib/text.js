// En and em dashes become a spaced hyphen, so saved text never contains them.
// Line breaks are kept, because notes can have several lines.
export function normalizeDashes(text) {
  if (typeof text !== 'string') return text
  return text.replace(/[^\S\r\n]*(?:[\u2013\u2014][^\S\r\n]*)+/g, ' - ').trim()
}
