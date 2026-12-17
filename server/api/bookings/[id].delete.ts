import { formatBundlePeriod } from '~~/shared/utils/outing-bundle'
import { normalizePhoneNumber } from '~~/shared/utils/phone-number'
import { prisma } from '../../utils/prisma'
import {
  formatBookingStageDate,
  sendGuideClimberStageCancelationViaWhatsapp,
} from '../../utils/whatsapp-booking-subscription'
import { isClimberOnboardingComplete } from '../../utils/climber-onboarding'

export default defineEventHandler(async (event) => {
  const db = await prisma()
  const sessionAuth = await getUserSession(event)

  if (!sessionAuth?.user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Tu dois être connecté·e pour annuler.',
    })
  }

  if (sessionAuth.user.role && sessionAuth.user.role !== 'CLIMBER') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Seuls les grimpeurs peuvent annuler leurs sessions.',
    })
  }

  const idParam = event.context.params?.id
  const bookingId = Number(idParam)
  if (!bookingId || Number.isNaN(bookingId)) {
    throw createError({ statusCode: 400, statusMessage: 'Identifiant de réservation invalide.' })
  }

  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: {
      session: {
        include: {
          aventure: {
            include: {
              guide: {
                select: {
      id: true,
      role: true,
      firstName: true,
      lastName: true,
                  phoneNumber: true,
                  whatsappOptIn: true,
                },
              },
            },
          },
        },
      },
    },
  })

  if (!booking) {
    throw createError({ statusCode: 404, statusMessage: 'Réservation introuvable.' })
  }

  if (booking.userId !== Number(sessionAuth.user.id)) {
    throw createError({ statusCode: 403, statusMessage: 'Tu ne peux annuler que tes propres réservations.' })
  }

  if (booking.statut === 'ANNULEE') {
    return { ok: true, message: 'Déjà annulée.' }
  }

  const climber = await db.user.findUnique({
    where: { id: booking.userId },
    select: {
      id: true,
      role: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      onboarded: true,
    },
  })

  const cancelled = await db.$transaction(async tx => {
    const changed = await tx.booking.updateMany({ where: { id: bookingId, statut: { not: 'ANNULEE' } }, data: { statut: 'ANNULEE' } })
    if (!changed.count) return false
    const count = await tx.booking.aggregate({ where: { sessionId: booking.sessionId, statut: { not: 'ANNULEE' } }, _sum: { participants: true } })
    await tx.aventureSession.update({ where: { id: booking.sessionId }, data: { placesReservees: count._sum.participants ?? 0 } })
    return true
  })
  if (!cancelled) return { ok: true, message: 'Déjà annulée.' }

  const guide = booking.session?.aventure?.guide
  const normalizedGuidePhone = normalizePhoneNumber(guide?.phoneNumber || '')
  const normalizedClimberPhone = normalizePhoneNumber(climber?.phoneNumber || sessionAuth.user.phoneNumber || '')
  const canNotifyGuide = await isClimberOnboardingComplete(db, climber)

  if (canNotifyGuide && guide?.whatsappOptIn && normalizedGuidePhone && normalizedClimberPhone) {
    const stageTitle = booking.session.aventure.titre
    const stageLocalization = booking.session.aventure.lieuLabel || 'Lieu à confirmer'
    const stageDate = formatBookingStageDate(booking.session.dateDebut, booking.session.dateFin)

    try {
      const result = await sendGuideClimberStageCancelationViaWhatsapp({
        guideId: guide.id,
        phoneNumber: normalizedGuidePhone,
        stageTitle,
        stageLocalization,
        stageDate,
        climberFirstName: climber?.firstName,
        climberLastName: climber?.lastName,
        climberPhoneNumber: normalizedClimberPhone,
      })

      if (!result.ok) {
        console.error('[whatsapp-guide-climber-stage-cancelation] Non-blocking send failure', {
          bookingId,
          guideId: guide.id,
          phoneNumber: normalizedGuidePhone,
          reason: result.reason,
          statusCode: result.statusCode,
          raw: typeof result.raw === 'string' ? result.raw : JSON.stringify(result.raw),
        })
      }
    } catch (error) {
      console.error('[whatsapp-guide-climber-stage-cancelation] Non-blocking send exception', {
        bookingId,
        guideId: guide.id,
        phoneNumber: normalizedGuidePhone,
        error,
      })
    }
  }

  return { ok: true, message: 'Réservation annulée.' }
})
