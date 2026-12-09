import { z } from 'zod'

export const outingDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const parsed = new Date(value + 'T12:00:00Z'); return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value }, 'Date invalide.')
const optionalDate = z.preprocess(value => value === '' ? null : value, outingDateSchema.nullable().optional())
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const blockedWindowSchema = z.object({
  weekday: z.number().int().min(1).max(7).nullable().default(null),
  allDay: z.boolean().default(false),
  start: time.default('08:00'),
  end: time.default('18:00'),
  from: optionalDate,
  until: optionalDate,
}).refine(window => (window.allDay || window.start < window.end) && (!window.from || !window.until || window.from <= window.until), 'Plage non réservable : vérifie les horaires et les dates.')
export const availabilitySchema = z.object({
  timeZone: z.string().refine(value => { try { new Intl.DateTimeFormat('fr', { timeZone: value }); return true } catch { return false } }, 'Fuseau horaire invalide.'),
  minNoticeHours: z.number().int().min(0).max(2160),
  horizonDays: z.number().int().min(1).max(365),
  windows: z.array(z.object({
    weekday: z.number().int().min(1).max(7).nullable(),
    start: time,
    end: time,
    from: optionalDate,
    until: optionalDate,
  }).refine(window => window.start < window.end && (!window.from || !window.until || window.from <= window.until), 'Plage horaire ou période invalide.')
    .refine(window => window.weekday !== null || Boolean(window.from && window.until), 'Renseigne les dates de début et de fin de la période réservable.')).max(100),
  blockedWindows: z.array(blockedWindowSchema).max(100).default([]),
})
export type AvailabilitySettings = z.infer<typeof availabilitySchema>
export type OutingSlot = { start: string; end: string }
export const defaultAvailability: AvailabilitySettings = { timeZone: 'Europe/Paris', minNoticeHours: 72, horizonDays: 180, windows: [], blockedWindows: [] }
export function hasBookableWindows(availability: unknown) {
  const parsed = availabilitySchema.safeParse(availability)
  return parsed.success && parsed.data.windows.length > 0
}
export const OUTING_HALF_DAY_HOURS = 4
export const OUTING_FULL_DAY_HOURS = OUTING_HALF_DAY_HOURS * 2

export function localDate(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value)
}

export function outingAvailabilityBounds(settings: AvailabilitySettings, now = new Date()) {
  return {
    timeZone: settings.timeZone,
    minDate: localDate(new Date(+now + settings.minNoticeHours * 3600000), settings.timeZone),
    maxDate: localDate(new Date(+now + settings.horizonDays * 86400000), settings.timeZone),
    horizonDays: settings.horizonDays,
    minNoticeHours: settings.minNoticeHours,
  }
}

export function addLocalDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function zonedDateTime(date: string, time: string, timeZone: string) {
  const target = new Date(`${date}T${time}:00Z`).getTime()
  let timestamp = target
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(timestamp)).map(part => [part.type, part.value]))
    const actual = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!)
    if (actual === target) return new Date(timestamp)
    timestamp += target - actual
  }
  return null // heure locale inexistante lors du passage à l'heure d'été
}

export function overlaps(start: string | Date, end: string | Date, busyStart: string | Date, busyEnd: string | Date) {
  return +new Date(start) < +new Date(busyEnd) && +new Date(end) > +new Date(busyStart)
}

// La durée représente une séance pour un forfait, la sortie entière sinon.
// Chaque journée complète doit disposer d’au moins huit heures dans une plage.
// Seule la dernière journée peut être une demi-journée pour les durées en x,5.
export function generateOutingSlots(settings: AvailabilitySettings, days: number, from: string, to: string, now = new Date()): OutingSlot[] {
  if (!Number.isFinite(days) || days < 0.5 || days > 30 || days * 2 % 1) return []
  const slots: OutingSlot[] = []
  const threshold = now.getTime() + settings.minNoticeHours * 3600000
  const lastDay = localDate(new Date(now.getTime() + settings.horizonDays * 86400000), settings.timeZone)
  const blockedWindows = settings.blockedWindows || []
  const blockedDays = new Map<string, { start: Date | null; end: Date | null }[]>()
  const isBlocked = (start: Date, end: Date, firstDay: string) => {
    if (!blockedWindows.length) return false
    const finalDay = localDate(end, settings.timeZone)
    for (let day = firstDay; day <= finalDay; day = addLocalDays(day, 1)) {
      if (!blockedDays.has(day)) {
        const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7
        const rules = blockedWindows.filter(window => (window.weekday == null || window.weekday === weekday) && (!window.from || window.from <= day) && (!window.until || window.until >= day))
        blockedDays.set(day, rules.map(window => ({
          // Une journée entière va jusqu'à minuit le lendemain, y compris les jours
          // de changement d'heure. Une heure inexistante élargit l'exclusion au jour.
          start: zonedDateTime(day, window.allDay ? '00:00' : window.start, settings.timeZone) || zonedDateTime(day, '00:00', settings.timeZone),
          end: zonedDateTime(window.allDay ? addLocalDays(day, 1) : day, window.allDay ? '00:00' : window.end, settings.timeZone) || zonedDateTime(addLocalDays(day, 1), '00:00', settings.timeZone),
        })))
      }
      if (blockedDays.get(day)!.some(interval => !interval.start || !interval.end || overlaps(start, end, interval.start, interval.end))) return true
    }
    return false
  }
  const openWindows = (day: string) => {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7
    return settings.windows.filter(window => (window.weekday === null || window.weekday === weekday) && (!window.from || window.from <= day) && (!window.until || window.until >= day))
  }
  for (let day = from, count = 0; day <= to && day <= lastDay && count < 367; day = addLocalDays(day, 1), count++) {
    const length = Math.ceil(days)
    for (const window of openWindows(day)) {
      // Deux créneaux par plage pour une demi-journée, un pour une journée.
      const starts = days === 0.5 ? [window.start, '13:00'].filter((value, index, list) => value >= window.start && value < window.end && list.indexOf(value) === index) : [window.start]
      for (const startTime of starts) {
        const start = zonedDateTime(day, startTime, settings.timeZone)
        if (!start || +start < threshold) continue
        let valid = true
        let end: Date | null = null
        for (let offset = 0; offset < length; offset++) {
          const currentDay = addLocalDays(day, offset)
          if (currentDay > lastDay) { valid = false; break }
          const half = (offset === length - 1 && days % 1 === 0.5)
          const requiredHours = half ? OUTING_HALF_DAY_HOURS : OUTING_FULL_DAY_HOURS
          let dayEnd: Date | null = null
          // Les journées peuvent avoir des horaires différents, mais chacune
          // doit contenir la durée requise : 13 h–18 h ne vaut pas une journée.
          for (const currentWindow of offset === 0 ? [window] : openWindows(currentDay)) {
            const base = zonedDateTime(currentDay, offset === 0 ? startTime : currentWindow.start, settings.timeZone)
            const limit = zonedDateTime(currentDay, currentWindow.end, settings.timeZone)
            if (!base || !limit || +limit - +base < requiredHours * 3600000) continue
            dayEnd = half ? new Date(+base + requiredHours * 3600000) : limit
            break
          }
          if (!dayEnd) { valid = false; break }
          end = dayEnd
        }
        if (valid && end && +end > +start && !isBlocked(start, end, day)) slots.push({ start: start.toISOString(), end: end.toISOString() })
      }
    }
  }
  return [...new Map(slots.map(slot => [slot.start, slot])).values()].sort((a, b) => a.start.localeCompare(b.start))
}

export function departureProgress(places: number, minimum: number) {
  const threshold = Math.max(1, minimum)
  return places >= threshold ? 'Seuil de départ atteint' : `Encore ${threshold - places} inscrit${threshold - places > 1 ? 's' : ''} pour confirmer le départ`
}
