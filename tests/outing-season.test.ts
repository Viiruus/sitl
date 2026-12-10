import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultAvailability, generateOutingSlots } from '../shared/utils/outing-availability'
import { filterSlotsForOutingSeason, intersectOutingSeason, outingSeasonSchema } from '../shared/utils/outing-season'

const season = { onDemandFrom: '2027-01-08', onDemandUntil: '2027-01-10' }
const settings = { ...defaultAvailability, minNoticeHours: 0, windows: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, start: '08:00', end: '18:00' })) }

test('une saison exige deux dates valides et ordonnées ; une sortie sans saison reste compatible', () => {
  for (const value of [{}, { onDemandFrom: null, onDemandUntil: null }, season]) assert.equal(outingSeasonSchema.safeParse(value).success, true)
  for (const value of [
    { onDemandFrom: null }, { onDemandUntil: null },
    { ...season, onDemandFrom: null }, { ...season, onDemandUntil: undefined },
    { ...season, onDemandUntil: '2027-01-07' }, { ...season, onDemandFrom: '2027-02-31' },
  ]) assert.equal(outingSeasonSchema.safeParse(value).success, false)
})

test('la saison est croisée avec les bornes demandées sans élargir l’horizon du moniteur', () => {
  assert.deepEqual(intersectOutingSeason(season, '2027-01-01', '2027-01-31'), { from: '2027-01-08', to: '2027-01-10' })
  assert.deepEqual(intersectOutingSeason(season, '2027-01-09', '2027-01-09'), { from: '2027-01-09', to: '2027-01-09' })
  assert.deepEqual(intersectOutingSeason({}, '2027-01-01', '2027-01-31'), { from: '2027-01-01', to: '2027-01-31' })
  const outside = intersectOutingSeason(season, '2027-02-01', '2027-02-28')
  assert.ok(outside.from > outside.to)
})

test('une sortie de plusieurs jours doit finir dans sa saison, fin incluse', () => {
  const slots = generateOutingSlots(settings, 2, '2027-01-07', '2027-01-11', new Date('2027-01-01T00:00:00Z'))
  const filtered = filterSlotsForOutingSeason(slots, season, settings.timeZone)
  assert.deepEqual(filtered.map(slot => slot.start), ['2027-01-08T07:00:00.000Z', '2027-01-09T07:00:00.000Z'])
  assert.equal(filtered.at(-1)!.end, '2027-01-10T17:00:00.000Z')
  assert.equal(filterSlotsForOutingSeason(slots, {}, settings.timeZone), slots)
})

test('la fin de saison utilise les dates locales françaises, y compris au changement d’heure', () => {
  const slots = [
    { start: '2027-03-27T23:30:00Z', end: '2027-03-28T16:00:00Z' },
    { start: '2027-03-28T06:00:00Z', end: '2027-03-28T22:30:00Z' },
  ]
  assert.deepEqual(filterSlotsForOutingSeason(slots, { onDemandFrom: '2027-03-28', onDemandUntil: '2027-03-28' }, 'Europe/Paris'), [slots[0]])
})
