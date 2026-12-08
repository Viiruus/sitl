import { prisma } from '../../../../../utils/prisma'
import { removeSessionCalendarEvent } from '../../../../../utils/guide-calendar'
import { requireGuide } from '../../../../../utils/guide-article'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const slug = event.context.params?.slug
  const sessionId = Number(event.context.params?.sessionId)
  if (!slug || !Number.isInteger(sessionId) || sessionId <= 0) throw createError({ statusCode: 400, statusMessage: 'Départ invalide.' })
  const db = await prisma()
  // Fermer d’abord le départ dans une transaction courte : aucune nouvelle inscription
  // n’est acceptée pendant la suppression Google, et aucun appel distant ne bloque Turso.
  const target = await db.$transaction(async tx => {
    const lock = await tx.aventureSession.updateMany({ where: { id: sessionId, aventure: { slug, guideId } }, data: { placesReservees: { increment: 0 } } })
    if (!lock.count) throw createError({ statusCode: 404, statusMessage: 'Départ introuvable.' })
    const target = await tx.aventureSession.findUniqueOrThrow({ where: { id: sessionId } })
    const count = await tx.booking.count({ where: { sessionId, statut: { not: 'ANNULEE' } } })
    if (count) throw createError({ statusCode: 409, statusMessage: 'Impossible de supprimer un départ qui contient des réservations actives.' })
    await tx.aventureSession.update({ where: { id: sessionId }, data: { statut: 'ANNULE' } })
    return target
  })
  try {
    await removeSessionCalendarEvent(guideId, target)
    await db.aventureSession.updateMany({ where: { id: sessionId, statut: 'ANNULE' }, data: { googleEventId: null, googleCalendarId: null } })
  } catch (error) {
    if (target.statut !== 'ANNULE') await db.aventureSession.updateMany({ where: { id: sessionId, statut: 'ANNULE', googleEventId: target.googleEventId }, data: { statut: target.statut } }).catch(() => console.error('[guide-calendar] departure_restore_failed', { guideId, sessionId }))
    throw error
  }
  const remainingSessionsCount = await db.aventureSession.count({ where: { aventureId: target.aventureId, statut: { not: 'ANNULE' } } })
  return { deleted: true, sessionId, remainingSessionsCount, unpublishedAventure: false }
})
