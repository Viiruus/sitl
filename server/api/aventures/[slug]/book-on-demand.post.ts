import { isFixedBundle } from '~~/shared/utils/outing-bundle'
import crypto from 'node:crypto'
import { z } from 'zod'
import { prisma } from '../../../utils/prisma'
import { assertClimberOnboardingComplete } from '../../../utils/climber-onboarding'
import { availableOutingSlots, guideCalendarClient, bundleEnd } from '../../../utils/guide-calendar'
import { localDate } from '~~/shared/utils/outing-availability'
import { reserveDeparture, notifyOutingBooking } from '../../../utils/outing-bookings'
import { parseBookingGroup } from '../../../utils/booking-group'
import { notifyStageNotificationSubscribers } from '../../../utils/stage-notifications'

const schema = z.object({ start: z.string().datetime({ offset: true }), participants: z.number().int().min(1).max(20).default(1) })
export default defineEventHandler(async event => {
  const session = await getUserSession(event)
  if (!session?.user?.id) throw createError({ statusCode: 401, statusMessage: 'Connecte-toi pour réserver une sortie.' })
  if (session.user.role !== 'CLIMBER') throw createError({ statusCode: 403, statusMessage: 'Réservé aux grimpeurs.' })
  const rawBody = await readBody(event)
  const body = { ...schema.parse(rawBody), ...parseBookingGroup(rawBody) }
  const db = await prisma()
  const climber = await db.user.findUnique({ where: { id: Number(session.user.id) } })
  await assertClimberOnboardingComplete(db, climber)
  const aventure = await db.aventure.findFirst({ where: { slug: event.context.params?.slug, estPublie: true } })
  if (!aventure) throw createError({ statusCode: 404, statusMessage: 'Sortie introuvable.' })
  if (isFixedBundle(aventure) || !aventure.onDemandEnabled) throw createError({ statusCode: 409, message: 'Cette sortie ne propose plus de réservation à la demande. Choisis un départ programmé.' })
  const start = new Date(body.start)
  const existing = await db.aventureSession.findFirst({ where: { aventureId: aventure.id, dateDebut: start, creeALaDemande: true, statut: 'OUVERT' } })
  if (existing) {
    const result = await db.$transaction(tx => reserveDeparture(tx, existing.id, climber.id, body.participants, body.groupMembers))
    await notifyOutingBooking(result, climber)
    return { booking: result.booking, already: result.already, sessionId: existing.id }
  }
  const calendar = await guideCalendarClient(aventure.guideId)
  const connection = calendar.connection
  const day = localDate(start, (connection.availability as any).timeZone || 'Europe/Paris')
  // Google reste hors transaction : Turso limite les transactions interactives à 5 s.
  const slots = await availableOutingSlots(aventure, day, day, calendar)
  const slot = slots.find(slot => +new Date(slot.start) === +start)
  if (!slot) throw createError({ statusCode: 409, statusMessage: 'Ce créneau n’est plus disponible. Choisis une autre date.' })
  const eventId = `bdk${crypto.randomUUID().replace(/-/g, '')}`
  const eventPath = `calendars/${encodeURIComponent(connection.calendarId)}/events/${eventId}?sendUpdates=none`
  let createdSession = false
  let result: Awaited<ReturnType<typeof reserveDeparture>>
  const cleanup = () => calendar.request(eventPath, 'DELETE').catch(() => console.error('[outing-booking] calendar_cleanup_failed', { guideId: aventure.guideId, eventId, calendarId: connection.calendarId }))
  try {
    await calendar.request(`calendars/${encodeURIComponent(connection.calendarId)}/events?sendUpdates=none`, 'POST', {
      id: eventId,
      summary: `BDK · ${aventure.titre}${aventure.offreType === 'FORFAIT' ? ' · première séance' : ''}`,
      location: aventure.lieuLabel,
      description: 'Départ Brigade du Kiff. Les inscriptions sont gérées sur le site ; les échanges se poursuivent sur WhatsApp.',
      start: { dateTime: slot.start }, end: { dateTime: slot.end }, transparency: 'opaque', visibility: 'private',
      extendedProperties: { private: { bdkOutingId: String(aventure.id) } },
    })
    result = await db.$transaction(async tx => {
      await tx.guideCalendarConnection.update({ where: { guideId: aventure.guideId }, data: { revision: { increment: 1 } } })
      const current = await tx.guideCalendarConnection.findUniqueOrThrow({ where: { guideId: aventure.guideId } })
      if (current.refreshToken !== connection.refreshToken || current.calendarId !== connection.calendarId || JSON.stringify(current.availability) !== JSON.stringify(connection.availability) || JSON.stringify(current.busyCalendarIds) !== JSON.stringify(connection.busyCalendarIds)) throw createError({ statusCode: 409, statusMessage: 'Les disponibilités viennent de changer. Recharge-les.' })
      const outing = await tx.aventure.findUniqueOrThrow({ where: { id: aventure.id } })
      if (!outing.estPublie || !outing.onDemandEnabled || outing.jours !== aventure.jours || outing.offreType !== aventure.offreType || outing.periodeJours !== aventure.periodeJours || outing.nombreSeances !== aventure.nombreSeances || outing.formatSeance !== aventure.formatSeance || outing.forfaitDebut !== aventure.forfaitDebut || outing.forfaitFin !== aventure.forfaitFin || outing.prixParPersonne !== aventure.prixParPersonne || outing.onDemandFrom !== aventure.onDemandFrom || outing.onDemandUntil !== aventure.onDemandUntil) throw createError({ statusCode: 409, statusMessage: 'La sortie vient de changer. Recharge sa fiche avant de réserver.' })
      const opened = await tx.aventureSession.findFirst({ where: { aventureId: outing.id, dateDebut: start, creeALaDemande: true, statut: 'OUVERT' } })
      if (opened) return reserveDeparture(tx, opened.id, climber.id, body.participants, body.groupMembers)

      const departure = await tx.aventureSession.create({ data: {
        aventureId: outing.id, dateDebut: start,
        dateFin: outing.offreType === 'FORFAIT' ? bundleEnd(start, new Date(slot.end), outing.periodeJours) : new Date(slot.end),
        premiereSeanceFin: new Date(slot.end), placesTotales: outing.placesMax, statut: 'OUVERT', creeALaDemande: true,
        googleEventId: eventId, googleCalendarId: connection.calendarId,
      } })
      createdSession = true
      return reserveDeparture(tx, departure.id, climber.id, body.participants, body.groupMembers)
    })
  } catch (error) {
    await cleanup() // y compris un timeout ambigu après insertion chez Google
    throw error
  }
  // Une demande concurrente a ouvert le même départ : garder son événement uniquement.
  if (!createdSession) await cleanup()
  await notifyOutingBooking(result, climber)
  if (createdSession) {
    const config = useRuntimeConfig(event)
    await notifyStageNotificationSubscribers({ db, aventureId: aventure.id, sessionId: result.departure.id, publicUrl: config.public.publicUrl }).catch(() => console.error('[outing-booking] departure_notification_failed', { sessionId: result.departure.id }))
  }
  return { booking: result.booking, already: result.already, sessionId: result.departure.id, message: 'Réservation enregistrée. Le moniteur prend le relais sur WhatsApp.' }
})
