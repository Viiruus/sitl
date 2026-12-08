import { addLocalDays } from './outing-availability'

export function outingCalendarMonths(minDate: string, maxDate: string) {
  if (!minDate || !maxDate || minDate > maxDate) return []
  const months: string[] = []
  for (let month = minDate.slice(0, 7); month <= maxDate.slice(0, 7) && months.length < 14;) {
    months.push(month)
    const next = new Date(`${month}-01T12:00:00Z`)
    next.setUTCMonth(next.getUTCMonth() + 1)
    month = next.toISOString().slice(0, 7)
  }
  return months
}

export function outingCalendarMonthRange(month: string) {
  const end = new Date(`${month}-01T12:00:00Z`)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  return { from: `${month}-01`, to: end.toISOString().slice(0, 10) }
}

export function outingCalendarDays(month: string) {
  if (!month) return []
  const range = outingCalendarMonthRange(month)
  const weekday = new Date(`${range.from}T12:00:00Z`).getUTCDay() || 7
  const cells: (string | null)[] = Array.from({ length: weekday - 1 }, () => null)
  for (let day = range.from; day <= range.to; day = addLocalDays(day, 1)) cells.push(day)
  while (cells.length % 7) cells.push(null)
  return cells
}

export function outingCalendarMonthLabel(month: string) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00Z`))
}

export function outingCalendarDateLabel(day: string) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${day}T12:00:00Z`))
}
