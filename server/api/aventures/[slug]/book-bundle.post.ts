import { z } from 'zod'
import { prisma } from '../../../utils/prisma'
import { assertClimberOnboardingComplete } from '../../../utils/climber-onboarding'
import { reserveDeparture, notifyOutingBooking } from '../../../utils/outing-bookings'
import { isFixedBundle, bundleRegistrationOpen, bundleEnrollmentDates } from '~~/shared/utils/outing-bundle'

const schema = z.object({ participants: z.number().int().min(1).max(20).default(1) })
export default defineEventHandler(async event => {
  const auth = await getUserSession(event)
  if (!auth?.user?.id) throw createError({ statusCode: 401, message: 'Connecte-toi pour t’inscrire au forfait.' })
  if (auth.user.role !== 'CLIMBER') throw createError({ statusCode: 403, message: 'Réservé aux grimpeurs.' })
  const slug = event.context.params?.slug
  if (!slug) throw createError({ statusCode: 400, message: 'Forfait manquant.' })
  const body = schema.parse(await readBody(event))
  const db = await prisma()
  const climber = await db.user.findUnique({ where: { id: Number(auth.user.id) } })
  await assertClimberOnboardingComplete(db, climber)
  const result = await db.$transaction(async tx => {
    // Serialize registrations before finding/creating the enrollment group.
    const lock = await tx.aventure.updateMany({ where: { slug, estPublie: true }, data: { placesMax: { increment: 0 } } })
    if (!lock.count) throw createError({ statusCode: 404, message: 'Forfait introuvable.' })
    const outing = await tx.aventure.findUniqueOrThrow({ where: { slug } })
    if (!isFixedBundle(outing) || !bundleRegistrationOpen(outing)) throw createError({ statusCode: 409, message: 'Les inscriptions à ce forfait ne sont pas ouvertes.' })
    let enrollment = await tx.aventureSession.findFirst({ where: { aventureId: outing.id, inscriptionForfait: true, statut: { not: 'ANNULE' } } })
    if (!enrollment) {
      // A shared registration group, not a first session or a calendar event.
      enrollment = await tx.aventureSession.create({ data: {
        aventureId: outing.id, inscriptionForfait: true, placesTotales: outing.placesMax,
        ...bundleEnrollmentDates(outing),
      } })
    }
    return reserveDeparture(tx, enrollment.id, climber.id, body.participants)
  })
  await notifyOutingBooking(result, climber)
  return { booking: result.booking, already: result.already, message: 'Inscription enregistrée. Le moniteur organise les séances avec toi pendant la période du forfait.' }
})
