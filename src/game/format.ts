import { START_YEAR } from './data.ts'

export function money(n: number, opts: { sign?: boolean } = {}): string {
  const sign = n < 0 ? '-' : opts.sign && n > 0 ? '+' : ''
  const a = Math.abs(n)
  let body: string
  if (a >= 1_000_000_000) body = `${(a / 1_000_000_000).toFixed(2)}B`
  else if (a >= 1_000_000) body = `${(a / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2)}M`
  else if (a >= 10_000) body = `${Math.round(a / 1_000)}k`
  else if (a >= 1_000) body = `${(a / 1_000).toFixed(1)}k`
  else body = `${Math.round(a)}`
  return `${sign}$${body}`
}

export function num(n: number, digits = 0, opts: { sign?: boolean } = {}): string {
  const sign = opts.sign && n > 0 ? '+' : ''
  return sign + n.toFixed(digits)
}

export function pct(n: number, digits = 1): string {
  return `${(n * 100).toFixed(digits)}%`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

let calendarOffset = 0

/** Later companies in a career start later on the calendar; set when a company is loaded. */
export function setCalendarOffset(months: number) {
  calendarOffset = Math.max(0, Math.round(months || 0))
}

export function monthLabel(month: number): string {
  const m = month + calendarOffset
  return `${MONTHS[m % 12]} ${START_YEAR + Math.floor(m / 12)}`
}

export function runwayLabel(months: number): string {
  if (!Number.isFinite(months)) return 'Profitable'
  if (months > 36) return '36+ mo'
  return `${months.toFixed(1)} mo`
}
