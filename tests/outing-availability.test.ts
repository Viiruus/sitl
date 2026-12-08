import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availabilitySchema, defaultAvailability, generateOutingSlots, localDate } from '../shared/utils/outing-availability'

const now = new Date('2027-01-01T00:00:00Z')
const base = {
  ...defaultAvailability, minNoticeHours: 0,
  windows: Array.from({ length: 7 }, (_, i) => ({ weekday: i + 1, start: '08:00', end: '18:00' })),
}
const slots = (blockedWindows: unknown[], days = 0.5, from = '2027-01-09', to = from) =>
  generateOutingSlots(availabilitySchema.parse({ ...base, blockedWindows }), days, from, to, now)

test('période réservable : tous les jours sont ouverts, week-end et date de fin inclus, sans déborder', () => {
  const settings = availabilitySchema.parse({ ...base, windows: [{ weekday: null, start: '08:00', end: '18:00', from: '2027-01-08', until: '2027-01-11' }] })
  const result = generateOutingSlots(settings, 1, '2027-01-07', '2027-01-12', now)
  assert.deepEqual(result.map(slot => localDate(new Date(slot.start), settings.timeZone)), ['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11'])
  const multiDay = generateOutingSlots(settings, 2, '2027-01-07', '2027-01-12', now)
  assert.deepEqual(multiDay.map(slot => localDate(new Date(slot.start), settings.timeZone)), ['2027-01-08', '2027-01-09', '2027-01-10'])
  assert.equal(multiDay.at(-1)!.end, '2027-01-11T17:00:00.000Z')
})

test('une période réservable complète les plages récurrentes et respecte les exclusions', () => {
  const settings = availabilitySchema.parse({ ...base, windows: [
    { weekday: 4, start: '08:00', end: '18:00' },
    { weekday: null, start: '08:00', end: '18:00', from: '2027-01-08', until: '2027-01-11' },
  ], blockedWindows: [{ weekday: 6, allDay: true }] })
  const result = generateOutingSlots(settings, 1, '2027-01-07', '2027-01-12', now)
  assert.deepEqual(result.map(slot => localDate(new Date(slot.start), settings.timeZone)), ['2027-01-07', '2027-01-08', '2027-01-10', '2027-01-11'])
  assert.deepEqual(generateOutingSlots(settings, 2, '2027-01-08', '2027-01-11', now).map(slot => slot.start), ['2027-01-10T07:00:00.000Z'])
})

test('une période réservable respecte le préavis, l’horizon et les changements d’heure', () => {
  const settings = availabilitySchema.parse({ ...base, minNoticeHours: 24, horizonDays: 2, windows: [{ weekday: null, start: '08:00', end: '18:00', from: '2027-01-08', until: '2027-01-11' }] })
  assert.deepEqual(generateOutingSlots(settings, 1, '2027-01-08', '2027-01-11', new Date('2027-01-08T12:00:00Z')), [{ start: '2027-01-10T07:00:00.000Z', end: '2027-01-10T17:00:00.000Z' }])
  assert.deepEqual(generateOutingSlots(settings, 2, '2027-01-08', '2027-01-11', new Date('2027-01-08T12:00:00Z')), [])
  const summerTime = availabilitySchema.parse({ ...base, windows: [{ weekday: null, start: '08:00', end: '18:00', from: '2027-03-27', until: '2027-03-29' }] })
  assert.deepEqual(generateOutingSlots(summerTime, 2, '2027-03-27', '2027-03-27', now), [{ start: '2027-03-27T07:00:00.000Z', end: '2027-03-28T16:00:00.000Z' }])
})

test('une période réservable exige deux dates valides et ordonnées ainsi que des horaires valides', () => {
  const period = { weekday: null, start: '08:00', end: '18:00', from: '2027-01-08', until: '2027-01-11' }
  for (const invalid of [
    { ...period, from: null }, { ...period, until: '' },
    { ...period, from: '2027-02-31' }, { ...period, until: '2027-01-07' },
    { ...period, start: '18:00' }, { ...period, end: '25:00' },
  ]) assert.equal(availabilitySchema.safeParse({ ...base, windows: [invalid] }).success, false)
})

test('deux journées entières : le samedi 12 décembre après-midi ne peut pas ouvrir un départ de deux jours', () => {
  const settings = availabilitySchema.parse({
    ...base,
    windows: [
      { weekday: 6, start: '13:00', end: '18:00' },
      { weekday: 7, start: '08:00', end: '18:00' },
      { weekday: 1, start: '08:00', end: '18:00' },
    ],
  })
  const result = generateOutingSlots(settings, 2, '2026-12-12', '2026-12-13', new Date('2026-12-07T18:34:00Z'))
  assert.deepEqual(result, [{ start: '2026-12-13T07:00:00.000Z', end: '2026-12-14T17:00:00.000Z' }])
  assert.deepEqual(generateOutingSlots(settings, 1, '2026-12-12', '2026-12-12', new Date('2026-12-07T18:34:00Z')), [])
  assert.deepEqual(generateOutingSlots(settings, 0.5, '2026-12-12', '2026-12-12', new Date('2026-12-07T18:34:00Z')), [{ start: '2026-12-12T12:00:00.000Z', end: '2026-12-12T16:00:00.000Z' }])
})

test('une journée entière demande au moins huit heures, sur chaque journée du départ', () => {
  const settings = availabilitySchema.parse({ ...base, windows: [
    { weekday: 1, start: '08:00', end: '18:00' },
    { weekday: 2, start: '13:00', end: '18:00' },
    { weekday: 3, start: '08:00', end: '18:00' },
  ] })
  for (const days of [2, 3]) assert.deepEqual(generateOutingSlots(settings, days, '2027-01-04', '2027-01-04', now), [])
  settings.windows[1]!.start = '09:00'; settings.windows[1]!.end = '17:00'
  assert.equal(generateOutingSlots(settings, 3, '2027-01-04', '2027-01-04', now).length, 1)
  settings.windows[1]!.end = '16:59'
  assert.deepEqual(generateOutingSlots(settings, 3, '2027-01-04', '2027-01-04', now), [])
})

test('une demi-journée finale peut utiliser une plage d’après-midi après une vraie journée entière', () => {
  const settings = availabilitySchema.parse({ ...base, windows: [
    { weekday: 5, start: '08:00', end: '18:00' },
    { weekday: 6, start: '13:00', end: '18:00' },
    { weekday: 7, start: '08:00', end: '18:00' },
  ] })
  assert.deepEqual(generateOutingSlots(settings, 1.5, '2027-01-08', '2027-01-08', now), [{ start: '2027-01-08T07:00:00.000Z', end: '2027-01-09T16:00:00.000Z' }])
  assert.deepEqual(generateOutingSlots(settings, 1.5, '2027-01-09', '2027-01-09', now), [])
})

test('les anciennes disponibilités sans exclusions restent compatibles', () => {
  const { blockedWindows: _, ...legacy } = base
  const parsed = availabilitySchema.parse(legacy)
  assert.deepEqual(parsed.blockedWindows, [])
  assert.equal(generateOutingSlots(parsed, 0.5, '2027-01-09', '2027-01-09', now).length, 2)
})

test('exclusion hebdomadaire : le samedi matin est interdit, le samedi après-midi et le dimanche restent disponibles', () => {
  const rules = [{ weekday: 6, start: '08:00', end: '12:00' }]
  const saturday = slots(rules)
  assert.equal(saturday.length, 1)
  assert.equal(saturday[0].start, '2027-01-09T12:00:00.000Z')
  assert.equal(slots(rules, 0.5, '2027-01-10').length, 2)
  assert.equal(slots(rules, 1).length, 0)
})

test('vacances : tous les jours sont bloqués sur la période, avec une date de fin incluse', () => {
  const result = slots([{ allDay: true, from: '2027-01-09', until: '2027-01-10' }], 1, '2027-01-08', '2027-01-11')
  assert.deepEqual(result.map(slot => localDate(new Date(slot.start), 'Europe/Paris')), ['2027-01-08', '2027-01-11'])
})

test('une exclusion peut être limitée à un jour et à une saison, ou rester récurrente sans dates', () => {
  const seasonal = [{ weekday: 6, allDay: true, from: '2027-01-09', until: '2027-01-09' }]
  assert.equal(slots(seasonal, 1).length, 0)
  assert.equal(slots(seasonal, 1, '2027-01-16').length, 1)
  assert.equal(slots([{ weekday: 6, allDay: true }], 1, '2027-01-16').length, 0)
})

test('les bornes horaires sont exclusives : une pause entre deux demi-journées ne les bloque pas', () => {
  assert.equal(slots([{ start: '12:00', end: '13:00' }]).length, 2)
  assert.equal(slots([{ start: '11:59', end: '13:01' }]).length, 0)
  assert.equal(slots([{ start: '17:00', end: '18:00' }]).length, 2)
})

test('une exclusion sur la deuxième journée interdit une sortie de plusieurs jours', () => {
  const rules = [{ weekday: 6, allDay: true }]
  assert.equal(slots(rules, 2, '2027-01-08').length, 0)
  assert.equal(slots(rules, 2, '2027-01-07').length, 1)
  const saturdayAfternoon = [{ weekday: 6, start: '13:00', end: '18:00' }]
  assert.equal(slots(saturdayAfternoon, 1.5, '2027-01-08').length, 1)
  assert.equal(slots(saturdayAfternoon, 2, '2027-01-08').length, 0)
})

test('une journée bloquée reste entièrement interdite lors du changement d’heure', () => {
  const rules = [{ allDay: true, from: '2027-03-28', until: '2027-03-28' }]
  assert.equal(slots(rules, 1, '2027-03-28').length, 0)
  assert.equal(slots(rules, 2, '2027-03-27').length, 0)
  assert.equal(slots(rules, 1, '2027-03-29').length, 1)
})

test('les exclusions invalides sont refusées et les dates facultatives vidées restent acceptées', () => {
  for (const invalid of [
    { weekday: 0, allDay: true },
    { start: '18:00', end: '08:00' },
    { start: '25:00', end: '18:00' },
    { allDay: true, from: '2027-02-31' },
    { allDay: true, from: '2027-01-10', until: '2027-01-09' },
  ]) assert.equal(availabilitySchema.safeParse({ ...base, blockedWindows: [invalid] }).success, false)
  const result = availabilitySchema.parse({ ...base, blockedWindows: [{ weekday: 6, allDay: true, from: '', until: '' }] })
  assert.equal(result.blockedWindows[0].from, null)
  assert.equal(result.blockedWindows[0].until, null)
})

test('les exclusions ne créent aucune disponibilité en dehors des plages réservables', () => {
  const settings = availabilitySchema.parse({ ...base, windows: [], blockedWindows: [{ weekday: 6, start: '08:00', end: '12:00' }] })
  assert.deepEqual(generateOutingSlots(settings, 0.5, '2027-01-09', '2027-01-10', now), [])
})
