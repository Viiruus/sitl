// server/api/bookings.post.ts
import { prisma } from '../utils/prisma'
import { reserveDeparture, notifyOutingBooking } from '../utils/outing-bookings'
import { assertClimberOnboardingComplete } from '../utils/climber-onboarding'
import { parseBookingGroup } from '../utils/booking-group'

export default defineEventHandler(async (event) => {
  const db = await prisma()
  const sessionAuth = await getUserSession(event)

  if (!sessionAuth?.user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Tu dois être connecté·e pour réserver.',
    })
  }

  if (sessionAuth.user.role && sessionAuth.user.role !== 'CLIMBER') {
    throw createError({
      statusCode: 403,
      statusMessage: "Seuls les grimpeurs peuvent s'inscrire à une date.",
    })
  }

  const userId = Number(sessionAuth.user.id)
  if (Number.isNaN(userId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Identifiant utilisateur invalide.',
    })
  }

  const body = await readBody<{ sessionId?: number | string; participants?: number; groupMembers?: unknown }>(event)
  const sessionId = Number(body?.sessionId)

  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'SessionId manquant ou invalide.',
    })
  }

  const climber = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      whatsappOptIn: true,
      onboarded: true,
    },
  })

  if (!climber || climber.role === 'GUIDE') {
    throw createError({
      statusCode: 403,
      statusMessage: "Seuls les grimpeurs peuvent s'inscrire à une date.",
    })
  }

  await assertClimberOnboardingComplete(db, climber)

  const participants = Number(body.participants ?? 1)
  if (!Number.isInteger(participants) || participants < 1 || participants > 20) {
    throw createError({ statusCode: 422, statusMessage: 'Nombre de participants invalide.' })
  }
  const group = parseBookingGroup({ ...body, participants })
  const result = await db.$transaction(tx => reserveDeparture(tx, sessionId, userId, participants, group.groupMembers))
  await notifyOutingBooking(result, climber)
  return { booking: result.booking, already: result.already, message: 'Réservation enregistrée. Le moniteur prend le relais sur WhatsApp.' }
})
