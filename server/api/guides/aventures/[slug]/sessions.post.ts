import { saveGuideDeparture } from '../../../../utils/guide-departures'
import { outingDateSchema } from '~~/shared/utils/outing-availability'
import { z } from 'zod'
import { prisma } from '../../../../utils/prisma'
import { notifyStageNotificationSubscribers } from '../../../../utils/stage-notifications'

const bodySchema = z
  .object({
    dateDebut: outingDateSchema,
    demiJourneeDebut: z.enum(['AM', 'PM']).default('AM'),
  })

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const slug = event.context.params?.slug

  if (!session?.user?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Non authentifié' })
  }
  if (session.user.role !== 'GUIDE') {
    throw createError({ statusCode: 403, statusMessage: 'Accès réservé aux moniteurs' })
  }
  if (!slug || typeof slug !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Slug manquant' })
  }

  const body = bodySchema.parse(await readBody(event))
  const db = await prisma()
  const { session: created, outing } = await saveGuideDeparture(Number(session.user.id), slug, body.dateDebut, body.demiJourneeDebut)
  if (outing.estPublie) {
    const config = useRuntimeConfig(event)
    await notifyStageNotificationSubscribers({ db, aventureId: outing.id, sessionId: created.id, publicUrl: config.public.publicUrl }).catch(() => console.error('[outing] notification_failed', { sessionId: created.id }))
  }
  return { session: created }
})
