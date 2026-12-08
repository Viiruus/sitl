import { saveGuideDeparture } from '../../../../../utils/guide-departures'
import { outingDateSchema } from '~~/shared/utils/outing-availability'
import { z } from 'zod'

const bodySchema = z
  .object({
    dateDebut: outingDateSchema,
    demiJourneeDebut: z.enum(['AM', 'PM']).default('AM'),
  })

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const slug = event.context.params?.slug
  const rawSessionId = event.context.params?.sessionId

  if (!session?.user?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Non authentifié' })
  }
  if (session.user.role !== 'GUIDE') {
    throw createError({ statusCode: 403, statusMessage: 'Accès réservé aux moniteurs' })
  }
  if (!slug || typeof slug !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Slug manquant' })
  }

  const sessionId = Number(rawSessionId)
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Session invalide' })
  }

  const body = bodySchema.parse(await readBody(event))
  const result = await saveGuideDeparture(Number(session.user.id), slug, body.dateDebut, body.demiJourneeDebut, sessionId)
  return { session: result.session }
})
