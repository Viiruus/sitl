import { z } from 'zod'
import { bundleFields, bundleFormat, completeWeekends, isFixedBundle, bundleRegistrationOpen, type Bundle } from '~~/shared/utils/outing-bundle'
import { availabilitySchema } from '~~/shared/utils/outing-availability'
import { outingSeasonFields, outingSeasonSchema, type OutingSeason } from '~~/shared/utils/outing-season'

export const outingOfferFields = {
  ...outingSeasonFields,
  ...bundleFields,
  onDemandEnabled: z.boolean().optional(),
  offreType: z.enum(['SORTIE', 'FORFAIT']).default('SORTIE'),
  nombreSeances: z.number().int().min(2).max(100).nullable().optional(),
  periodeJours: z.number().int().min(1).max(365).nullable().optional(),
}
export function validateOutingOffer(data: { offreType: string; jours: number } & Bundle & OutingSeason) {
  const season = outingSeasonSchema.safeParse(data)
  if (!season.success) throw createError({ statusCode: 422, message: season.error.issues[0]?.message || 'Période de réservation invalide.' })
  if (data.offreType !== 'FORFAIT') return
  const fail = (message: string) => { throw createError({ statusCode: 422, message }) }
  if (!data.nombreSeances || data.nombreSeances < 2) fail('Précise au moins deux demi-journées, journées ou week-ends pour ton forfait.')
  const format = bundleFormat(data.formatSeance)
  if (format && data.jours !== format.days) fail('La durée de la séance ne correspond pas au format du forfait.')
  if (data.forfaitDebut || data.forfaitFin || format) {
    if (!data.forfaitDebut || !data.forfaitFin || data.forfaitDebut > data.forfaitFin) fail('Précise les dates de début et de fin du forfait dans le bon ordre.')
    const days = Math.round((+new Date(data.forfaitFin!) - +new Date(data.forfaitDebut!)) / 86400000) + 1
    if (days < Math.ceil(data.nombreSeances! * data.jours)) fail('La période est trop courte pour réaliser toutes les séances du forfait.')
    if (data.formatSeance === 'WEEK_END' && completeWeekends(data.forfaitDebut!, data.forfaitFin!) < data.nombreSeances!) fail('La période doit contenir assez de week-ends complets pour ton forfait.')
  } else if (!data.periodeJours || data.periodeJours < Math.ceil(data.jours)) {
    fail('Précise la période du forfait.')
  }
}
export async function assertOutingSchedule(db: any, guideId: number, sessions: { dateDebut: Date; statut: string }[], onDemandEnabled = true, offer?: Bundle) {
  if (offer && isFixedBundle(offer)) {
    if (!bundleRegistrationOpen(offer)) throw createError({ statusCode: 422, message: 'La période du forfait est terminée. Choisis une nouvelle période avant de le publier.' })
    return
  }
  if (sessions.some(session => ['OUVERT', 'COMPLET'].includes(session.statut) && +session.dateDebut > Date.now())) return
  if (!onDemandEnabled) throw createError({ statusCode: 422, message: 'Ajoute au moins un départ futur pour publier une sortie sans réservation à la demande.' })
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId }, select: { availability: true } })
  if (!connection) throw createError({ statusCode: 422, message: 'Sans prochain départ, connecte ton Google Agenda et définis tes plages réservables dans Mes disponibilités.' })
  const parsed = availabilitySchema.safeParse(connection.availability)
  if (!parsed.success) throw createError({ statusCode: 422, message: 'Vérifie puis enregistre tes plages réservables dans Mes disponibilités avant de publier une sortie à la demande.' })
  if (!parsed.data.windows.length) throw createError({ statusCode: 422, message: 'Ton Google Agenda est connecté, mais aucune plage réservable n’est enregistrée. Ajoute au moins une plage dans Mes disponibilités ; les plages non réservables servent uniquement à exclure des créneaux.' })
}
