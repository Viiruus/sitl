import { z } from 'zod'
import { requireGuide } from '../../../utils/guide-article'
import { guideCalendarClient } from '../../../utils/guide-calendar'
import { prisma } from '../../../utils/prisma'
import { availabilitySchema } from '~~/shared/utils/outing-availability'

const schema = z.object({ calendarId: z.string().min(1).max(500), busyCalendarIds: z.array(z.string().min(1).max(500)).min(1).max(40), availability: availabilitySchema })
export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const body = schema.parse(await readBody(event))
  const calendar = await guideCalendarClient(guideId)
  const chosen = await calendar.request(`users/me/calendarList/${encodeURIComponent(body.calendarId)}`) as any
  if (chosen.accessRole !== 'owner') throw createError({ statusCode: 422, statusMessage: 'Choisis un agenda dont tu es propriétaire pour les réservations.' })
  const db = await prisma()
  const primary = body.calendarId === 'primary' ? chosen : body.busyCalendarIds.includes('primary') ? await calendar.request('users/me/calendarList/primary') as any : null
  const calendarId = chosen.id || body.calendarId
  const busyCalendarIds = [...new Set(body.busyCalendarIds.map(id => id === 'primary' ? primary?.id || id : id))]
  await db.guideCalendarConnection.update({ where: { guideId }, data: { calendarId, busyCalendarIds, availability: body.availability, revision: { increment: 1 } } })
  return { ok: true }
})
