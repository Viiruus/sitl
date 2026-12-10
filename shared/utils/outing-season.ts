import { z } from 'zod'
import { localDate, outingDateSchema, type OutingSlot } from './outing-availability'

export const outingSeasonFields = {
  onDemandFrom: outingDateSchema.nullable().optional(),
  onDemandUntil: outingDateSchema.nullable().optional(),
}
export const outingSeasonSchema = z.object(outingSeasonFields).refine(
  value => (value.onDemandFrom === undefined) === (value.onDemandUntil === undefined)
    && Boolean(value.onDemandFrom) === Boolean(value.onDemandUntil)
    && (!value.onDemandFrom || !value.onDemandUntil || value.onDemandFrom <= value.onDemandUntil),
  'Précise une date de début et une date de fin de saison dans le bon ordre.',
)
export type OutingSeason = z.infer<typeof outingSeasonSchema>

export function intersectOutingSeason(season: OutingSeason, from: string, to: string) {
  return {
    from: season.onDemandFrom && season.onDemandFrom > from ? season.onDemandFrom : from,
    to: season.onDemandUntil && season.onDemandUntil < to ? season.onDemandUntil : to,
  }
}

export function filterSlotsForOutingSeason(slots: OutingSlot[], season: OutingSeason, timeZone: string) {
  if (!season.onDemandFrom && !season.onDemandUntil) return slots
  return slots.filter(slot => (!season.onDemandFrom || localDate(new Date(slot.start), timeZone) >= season.onDemandFrom)
    && (!season.onDemandUntil || localDate(new Date(slot.end), timeZone) <= season.onDemandUntil))
}
