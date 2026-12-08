import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultAvailability, outingAvailabilityBounds } from '../shared/utils/outing-availability'
import { outingCalendarMonths, outingCalendarDays, outingCalendarMonthRange, outingCalendarDateLabel } from '../shared/utils/outing-calendar'

test('le calendrier donne accès à tous les mois de l’horizon, y compris au-delà de 31 jours et au changement d’année', () => {
  assert.deepEqual(outingCalendarMonths('2026-12-10', '2027-06-05'), ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'])
  assert.deepEqual(outingCalendarMonths('2027-04-01', '2027-04-30'), ['2027-04'])
  assert.deepEqual(outingCalendarMonths('2027-04-01', '2027-03-31'), [])
})

test('chaque mois est demandé intégralement avec ses vraies bornes, sans déborder sur le mois suivant', () => {
  assert.deepEqual(outingCalendarMonthRange('2027-02'), { from: '2027-02-01', to: '2027-02-28' })
  assert.deepEqual(outingCalendarMonthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' })
  assert.deepEqual(outingCalendarMonthRange('2027-04'), { from: '2027-04-01', to: '2027-04-30' })
  assert.deepEqual(outingCalendarMonthRange('2026-12'), { from: '2026-12-01', to: '2026-12-31' })
})

test('la grille commence le lundi et place correctement les jours, y compris le 29 février', () => {
  const april = outingCalendarDays('2027-04')
  assert.deepEqual(april.slice(0, 4), [null, null, null, '2027-04-01'])
  assert.equal(april.filter(Boolean).length, 30)
  assert.equal(april.length % 7, 0)
  assert.equal(outingCalendarDays('2028-02').includes('2028-02-29'), true)
  assert.match(outingCalendarDateLabel('2027-04-01'), /^jeudi 1 avril 2027$/)
})

test('la limite de réservation correspond aux 180 jours configurés, avec le préavis du moniteur', () => {
  const bounds = outingAvailabilityBounds(defaultAvailability, new Date('2027-01-01T00:00:00Z'))
  assert.equal(bounds.horizonDays, 180)
  assert.equal(bounds.minDate, '2027-01-04')
  assert.equal(bounds.maxDate, '2027-06-30')
  assert.equal(bounds.minNoticeHours, 72)
})

test('les bornes utilisent la date du moniteur et gèrent un préavis supérieur à l’horizon', () => {
  const bounds = outingAvailabilityBounds({ ...defaultAvailability, timeZone: 'America/Los_Angeles', minNoticeHours: 0 }, new Date('2027-01-01T00:30:00Z'))
  assert.equal(bounds.minDate, '2026-12-31')
  const closed = outingAvailabilityBounds({ ...defaultAvailability, horizonDays: 1 }, new Date('2027-03-27T23:30:00Z'))
  assert.deepEqual(outingCalendarMonths(closed.minDate, closed.maxDate), [])
})
