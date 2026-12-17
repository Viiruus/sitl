import { assertNoConfirmedDepartureConflict } from './departure-conflicts'
import { isFixedBundle } from '~~/shared/utils/outing-bundle'
import { prisma } from './prisma'
import { guideCalendarClient, guideCalendarBusy, bundleEnd } from './guide-calendar'
import { computeSessionEndFromDuration, type SessionHalfDay } from '~~/shared/utils/aventure-schedule'
import { overlaps } from '~~/shared/utils/outing-availability'

export async function saveGuideDeparture(guideId: number, slug: string, date: string, halfDay: SessionHalfDay, sessionId?: number) {
  const db = await prisma()
  const outing = await db.aventure.findFirst({ where: { slug, guideId } })
  if (!outing) throw createError({ statusCode: 404, statusMessage: 'Sortie introuvable.' })
  if (isFixedBundle(outing)) throw createError({ statusCode: 422, message: 'Ce forfait reçoit des inscriptions sans date de séance. Organise les séances directement avec les inscrits.' })
  const previous = sessionId ? await db.aventureSession.findFirst({ where: { id: sessionId, aventureId: outing.id } }) : null
  if (sessionId && !previous) throw createError({ statusCode: 404, statusMessage: 'Départ introuvable.' })
  if (previous?.statut === 'ANNULE') throw createError({ statusCode: 409, statusMessage: 'Ce départ a été supprimé.' })
  const range = computeSessionEndFromDuration(date, halfDay, outing.jours)
  if (!range?.dateDebut || !range.dateFin || +range.dateDebut <= Date.now()) throw createError({ statusCode: 422, statusMessage: 'Choisis une date future valide.' })
  const start = range.dateDebut, end = range.dateFin

  await assertNoConfirmedDepartureConflict(db, guideId, start, end, sessionId)
  const connected = await db.guideCalendarConnection.findUnique({ where: { guideId } })
  const calendar = connected ? await guideCalendarClient(guideId) : null
  let eventPath: string | null = null
  try {
    // Les appels Google sont hors transaction : aucun verrou Turso pendant le réseau.
    if (connected && calendar) {
      const ids = [...new Set([connected.calendarId, ...(Array.isArray(connected.busyCalendarIds) ? connected.busyCalendarIds.map(String) : []), ...(previous?.googleCalendarId ? [previous.googleCalendarId] : [])])]
      const busy = await guideCalendarBusy(calendar, guideId, start.toISOString(), end.toISOString(), db, { calendarIds: ids, excludedSessionId: sessionId })
      if (busy.some(interval => overlaps(start, end, interval.start, interval.end))) throw createError({ statusCode: 409, message: 'Ce créneau est occupé dans Google Agenda.' })
      if (previous?.googleEventId && previous.googleCalendarId) {
        eventPath = `calendars/${encodeURIComponent(previous.googleCalendarId)}/events/${encodeURIComponent(previous.googleEventId)}?sendUpdates=none`
        await calendar.request(eventPath, 'PATCH', { start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } })
      }
    }
    return await db.$transaction(async tx => {
      const lock = await tx.aventure.updateMany({ where: { id: outing.id, guideId }, data: { placesMax: { increment: 0 } } })
      if (!lock.count) throw createError({ statusCode: 404, statusMessage: 'Sortie introuvable.' })
      const currentOuting = await tx.aventure.findUniqueOrThrow({ where: { id: outing.id } })
      const currentConnection = await tx.guideCalendarConnection.findUnique({ where: { guideId } })
      if (currentConnection?.refreshToken !== connected?.refreshToken || currentConnection?.calendarId !== connected?.calendarId || JSON.stringify(currentConnection?.busyCalendarIds) !== JSON.stringify(connected?.busyCalendarIds)) throw createError({ statusCode: 409, statusMessage: 'L’agenda vient de changer. Recommence le déplacement.' })
      if (currentOuting.jours !== outing.jours || currentOuting.offreType !== outing.offreType || currentOuting.periodeJours !== outing.periodeJours || currentOuting.formatSeance !== outing.formatSeance || currentOuting.forfaitDebut !== outing.forfaitDebut || currentOuting.forfaitFin !== outing.forfaitFin) throw createError({ statusCode: 409, statusMessage: 'Le format de la sortie vient de changer. Recharge sa fiche.' })
      if (sessionId) {
        const current = await tx.aventureSession.findUniqueOrThrow({ where: { id: sessionId } })
        if (current.statut === 'ANNULE' || +current.dateDebut !== +previous!.dateDebut || +current.dateFin !== +previous!.dateFin || current.googleEventId !== previous!.googleEventId) throw createError({ statusCode: 409, statusMessage: 'Ce départ vient d’être modifié. Recharge la page.' })
      }
      await assertNoConfirmedDepartureConflict(tx, guideId, start, end, sessionId)
      const values = { dateDebut: start, dateFin: outing.offreType === 'FORFAIT' ? bundleEnd(start, end, outing.periodeJours) : end, premiereSeanceFin: end }
      const departure = sessionId
        ? await tx.aventureSession.update({ where: { id: sessionId }, data: values })
        : await tx.aventureSession.create({ data: { ...values, aventureId: outing.id, placesTotales: currentOuting.placesMax, statut: 'OUVERT' } })
      return { session: departure, outing: currentOuting }
    })
  } catch (error) {
    if (eventPath && calendar && previous) {
      // Restaurer la version effectivement conservée en base, y compris si un autre
      // déplacement a gagné la course. Une suppression concurrente reste prioritaire.
      try {
        const current = await db.aventureSession.findUnique({ where: { id: previous.id } })
        if (current && current.statut !== 'ANNULE' && current.googleEventId === previous.googleEventId) await calendar.request(eventPath, 'PATCH', { start: { dateTime: current.dateDebut.toISOString() }, end: { dateTime: (current.premiereSeanceFin || current.dateFin).toISOString() } })
      } catch { console.error('[guide-calendar] reschedule_restore_failed', { guideId, sessionId }) }
    }
    throw error
  }
}
