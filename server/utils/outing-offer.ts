import { z } from 'zod'
import { availabilitySchema } from '~~/shared/utils/outing-availability'

export const outingOfferFields = {
  offreType: z.enum(['SORTIE', 'FORFAIT']).default('SORTIE'),
  nombreSeances: z.number().int().min(2).max(100).nullable().optional(),
  periodeJours: z.number().int().min(1).max(365).nullable().optional(),
}
export function validateOutingOffer(data: { offreType: string; nombreSeances?: number | null; periodeJours?: number | null; jours: number }) {
  if (data.offreType === 'FORFAIT' && (!data.nombreSeances || !data.periodeJours || data.periodeJours < Math.ceil(data.jours))) {
    throw createError({ statusCode: 422, statusMessage: 'Précise le nombre de séances et la durée de la période du forfait.' })
  }
}
export async function assertOutingSchedule(db: any, guideId: number, sessions: { dateDebut: Date; statut: string }[]) {
  if (sessions.some(session => ['OUVERT', 'COMPLET'].includes(session.statut) && +session.dateDebut > Date.now())) return
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId }, select: { availability: true } })
  const parsed = availabilitySchema.safeParse(connection?.availability)
  if (!parsed.success || !parsed.data.windows.length) throw createError({ statusCode: 422, statusMessage: 'Sans prochain départ, connecte ton Google Agenda et définis tes plages réservables dans Mes disponibilités.' })
}
