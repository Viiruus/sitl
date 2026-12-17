import type { Prisma } from '@prisma/client'
import { overlaps } from '~~/shared/utils/outing-availability'

export const departureConflictSelect = {
  id: true, dateDebut: true, dateFin: true, premiereSeanceFin: true,
  statut: true, placesReservees: true, inscriptionForfait: true,
  googleEventId: true, googleCalendarId: true,
  aventure: { select: { placesMin: true } },
} as const

export type DepartureForConflicts = Prisma.AventureSessionGetPayload<{ select: typeof departureConflictSelect }>

export function departureIsConfirmed(departure: DepartureForConflicts) {
  return !departure.inscriptionForfait && ['OUVERT', 'COMPLET'].includes(departure.statut)
    && departure.placesReservees >= Math.max(1, departure.aventure.placesMin)
}

export const guideDeparturesForConflicts = (db: any, guideId: number): Promise<DepartureForConflicts[]> => db.aventureSession.findMany({
  where: { aventure: { guideId }, inscriptionForfait: false }, select: departureConflictSelect,
})

export async function assertNoConfirmedDepartureConflict(db: any, guideId: number, start: Date | string, end: Date | string, excludedId?: number) {
  const departures = await guideDeparturesForConflicts(db, guideId)
  if (departures.some(departure => departure.id !== excludedId && departureIsConfirmed(departure)
    && overlaps(start, end, departure.dateDebut, departure.premiereSeanceFin || departure.dateFin))) {
    throw createError({ statusCode: 409, message: 'Le moniteur a déjà un départ confirmé sur ce créneau. Choisis une autre date.' })
  }
}
