import { z } from 'zod'
import { availabilitySchema } from '~~/shared/utils/outing-availability'
import { outingSeasonFields, outingSeasonSchema, type OutingSeason } from '~~/shared/utils/outing-season'

export const outingOfferFields = {
  ...outingSeasonFields,
  offreType: z.enum(['SORTIE', 'FORFAIT']).default('SORTIE'),
  nombreSeances: z.number().int().min(2).max(100).nullable().optional(),
  periodeJours: z.number().int().min(1).max(365).nullable().optional(),
}
export function validateOutingOffer(data: { offreType: string; nombreSeances?: number | null; periodeJours?: number | null; jours: number } & OutingSeason) {
  const season = outingSeasonSchema.safeParse(data)
  if (!season.success) throw createError({ statusCode: 422, message: season.error.issues[0]?.message || 'Période de réservation invalide.' })
  if (data.offreType === 'FORFAIT' && (!data.nombreSeances || !data.periodeJours || data.periodeJours < Math.ceil(data.jours))) {
    throw createError({ statusCode: 422, statusMessage: 'Précise le nombre de séances et la durée de la période du forfait.' })
  }
}
export async function assertOutingSchedule(db: any, guideId: number, sessions: { dateDebut: Date; statut: string }[]) {
  if (sessions.some(session => ['OUVERT', 'COMPLET'].includes(session.statut) && +session.dateDebut > Date.now())) return
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId }, select: { availability: true } })
  if (!connection) throw createError({ statusCode: 422, message: 'Sans prochain départ, connecte ton Google Agenda et définis tes plages réservables dans Mes disponibilités.' })
  const parsed = availabilitySchema.safeParse(connection.availability)
  if (!parsed.success) throw createError({ statusCode: 422, message: 'Vérifie puis enregistre tes plages réservables dans Mes disponibilités avant de publier une sortie à la demande.' })
  if (!parsed.data.windows.length) throw createError({ statusCode: 422, message: 'Ton Google Agenda est connecté, mais aucune plage réservable n’est enregistrée. Ajoute au moins une plage dans Mes disponibilités ; les plages non réservables servent uniquement à exclure des créneaux.' })
}
