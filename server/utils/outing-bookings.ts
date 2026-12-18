import { assertNoConfirmedDepartureConflict } from './departure-conflicts'
import { parseBookingGroup } from './booking-group'
import { groupMemberHasDetails, type BookingGroupMember } from '~~/shared/utils/booking-group'
import { isFixedBundle, bundleRegistrationOpen, formatBundlePeriod } from '~~/shared/utils/outing-bundle'
import { normalizePhoneNumber } from '~~/shared/utils/phone-number'
import { formatBookingStageDate, sendClimberSubscriptionOkViaWhatsapp, sendGuideNewSubscriptionViaWhatsapp } from './whatsapp-booking-subscription'

export async function reserveDeparture(tx: any, sessionId: number, userId: number, participants = 1, members: BookingGroupMember[] = []) {
  const { groupMembers } = parseBookingGroup({ participants, groupMembers: members })
  // Première écriture : sérialiser les demandes concurrentes sur le départ.
  const lock = await tx.aventureSession.updateMany({ where: { id: sessionId }, data: { placesReservees: { increment: 0 } } })
  if (!lock.count) throw createError({ statusCode: 404, statusMessage: 'Départ introuvable.' })
  const departure = await tx.aventureSession.findUnique({
    where: { id: sessionId },
    include: { aventure: { include: { guide: { select: { id: true, firstName: true, lastName: true, phoneNumber: true, whatsappOptIn: true } } } } },
  })
  if (!departure?.aventure.estPublie) throw createError({ statusCode: 404, statusMessage: 'Sortie introuvable.' })
  const existing = await tx.booking.findFirst({ where: { sessionId, userId, statut: { not: 'ANNULEE' } } })
  if (existing) return { booking: existing, already: true, departure }
  const bundleClosed = departure.inscriptionForfait && (!isFixedBundle(departure.aventure) || !bundleRegistrationOpen(departure.aventure) || +departure.dateFin <= Date.now())
  if (departure.statut !== 'OUVERT' || bundleClosed || (!departure.inscriptionForfait && +departure.dateDebut <= Date.now())) throw createError({ statusCode: 409, statusMessage: 'Ce départ n’est plus ouvert aux réservations.' })
  const occupied = await tx.booking.aggregate({ where: { sessionId, statut: { not: 'ANNULEE' } }, _sum: { participants: true } })
  const reserved = occupied._sum.participants || 0
  if (reserved + participants > Math.min(departure.placesTotales, departure.aventure.placesMax)) throw createError({ statusCode: 409, statusMessage: 'Il ne reste pas assez de places pour ce départ.' })
  if (!departure.inscriptionForfait) await assertNoConfirmedDepartureConflict(tx, departure.aventure.guideId, departure.dateDebut, departure.premiereSeanceFin || departure.dateFin, departure.id)
  const booking = await tx.booking.create({ data: {
    sessionId, userId, participants, montant: participants * (departure.prixSpecifique ?? departure.aventure.prixParPersonne), statut: 'CONFIRMEE',
    ...(groupMembers.some(groupMemberHasDetails) ? { groupMembers } : {}),
  } })
  await tx.aventureSession.update({ where: { id: sessionId }, data: { placesReservees: reserved + participants } })
  return { booking, already: false, departure }
}

export async function notifyOutingBooking(result: { booking: any; already: boolean; departure: any }, climber: any) {
  if (result.already) return
  const { departure, booking } = result
  const guide = departure.aventure.guide
  const guidePhone = normalizePhoneNumber(guide?.phoneNumber || '')
  const climberPhone = normalizePhoneNumber(climber.phoneNumber || '')
  const details = {
    stageTitle: departure.aventure.titre,
    stageLocalization: departure.aventure.lieuLabel || 'Lieu à confirmer',
    stageDate: departure.inscriptionForfait ? `${formatBundlePeriod(departure.aventure)} · séances à organiser avec le moniteur` : formatBookingStageDate(departure.dateDebut, departure.dateFin),
    climberFirstName: climber.firstName,
    climberLastName: climber.lastName,
    climberPhoneNumber: climberPhone,
  }
  const jobs: ReturnType<typeof sendGuideNewSubscriptionViaWhatsapp>[] = []
  if (guidePhone && climberPhone && guide?.whatsappOptIn) jobs.push(sendGuideNewSubscriptionViaWhatsapp({ ...details, guideId: guide.id, phoneNumber: guidePhone }))
  if (climberPhone && climber.whatsappOptIn) jobs.push(sendClimberSubscriptionOkViaWhatsapp({ ...details, phoneNumber: climberPhone, stageUrlPath: departure.aventure.slug }))
  const results = await Promise.allSettled(jobs)
  for (const result of results) {
    if (result.status === 'rejected' || !result.value?.ok) console.error('[outing-booking] notification_failed', { bookingId: booking.id, reason: result.status === 'rejected' ? 'transport' : result.value?.reason })
  }
}
