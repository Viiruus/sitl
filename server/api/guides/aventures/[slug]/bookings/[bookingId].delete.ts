import { requireGuide } from '../../../../../utils/guide-article'
import { prisma } from '../../../../../utils/prisma'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const slug = event.context.params?.slug
  const bookingId = Number(event.context.params?.bookingId)
  if (typeof slug !== 'string' || !slug || !Number.isSafeInteger(bookingId) || bookingId <= 0) {
    throw createError({ statusCode: 400, message: 'Réservation invalide.' })
  }

  const db = await prisma()
  return db.$transaction(async tx => {
    // Première écriture : sérialiser la suppression avec les autres inscriptions.
    // Le contrôle du moniteur et de la sortie fait partie de cette écriture.
    const locked = await tx.booking.updateMany({
      where: { id: bookingId, session: { aventure: { slug, guideId } } },
      data: { participants: { increment: 0 } },
    })
    if (!locked.count) throw createError({ statusCode: 404, message: 'Réservation introuvable.' })

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        sessionId: true,
        session: { select: { statut: true, dateDebut: true, placesTotales: true, aventure: { select: { placesMax: true } } } },
      },
    })
    await tx.booking.delete({ where: { id: bookingId } })
    const remaining = await tx.booking.aggregate({
      where: { sessionId: booking.sessionId, statut: { not: 'ANNULEE' } },
      _sum: { participants: true },
    })
    const placesReservees = remaining._sum.participants ?? 0
    const capacity = Math.min(booking.session.placesTotales, booking.session.aventure.placesMax)
    const reopen = booking.session.statut === 'COMPLET' && +booking.session.dateDebut > Date.now() && placesReservees < capacity
    await tx.aventureSession.update({
      where: { id: booking.sessionId },
      data: { placesReservees, ...(reopen ? { statut: 'OUVERT' } : {}) },
    })
    // Le départ et son événement Google restent en place, même sans inscrit.
    return { deleted: true, id: bookingId, sessionId: booking.sessionId, placesReservees }
  })
})
