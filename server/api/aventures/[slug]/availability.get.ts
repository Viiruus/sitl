import { availabilitySchema, outingAvailabilityBounds, outingDateSchema } from '~~/shared/utils/outing-availability'
import { z } from 'zod'
import { prisma } from '../../../utils/prisma'
import { availableOutingSlots, guideCalendarClient } from '../../../utils/guide-calendar'

const querySchema = z.object({ from: outingDateSchema.optional(), to: outingDateSchema.optional() })
  .refine(value => Boolean(value.from) === Boolean(value.to), 'Précise les deux bornes du mois.')
  .refine(value => !value.from || !value.to || (value.from <= value.to && +new Date(value.to) - +new Date(value.from) <= 31 * 86400000), 'Choisis un mois à afficher.')
export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  const { from, to } = querySchema.parse(getQuery(event))
  const db = await prisma()
  const aventure = await db.aventure.findFirst({ where: { slug: event.context.params?.slug, estPublie: true }, select: { guideId: true, jours: true } })
  if (!aventure) throw createError({ statusCode: 404, statusMessage: 'Sortie introuvable.' })
  const connected = await db.guideCalendarConnection.findUnique({ where: { guideId: aventure.guideId }, select: { availability: true } })
  if (!connected) return { slots: [], timeZone: 'Europe/Paris', minDate: null, maxDate: null, horizonDays: null, minNoticeHours: null, unavailableReason: 'Le moniteur ne propose pas de nouveaux créneaux à la demande pour le moment.' }
  const bounds = outingAvailabilityBounds(availabilitySchema.parse(connected.availability))
  if (!from || !to) return { slots: [], ...bounds, unavailableReason: null }
  const firstDay = from < bounds.minDate ? bounds.minDate : from
  const lastDay = to > bounds.maxDate ? bounds.maxDate : to
  if (firstDay > lastDay) return { slots: [], ...bounds, unavailableReason: null }
  const calendar = await guideCalendarClient(aventure.guideId)
  const slots = await availableOutingSlots(aventure, firstDay, lastDay, calendar)
  return { slots, ...bounds, unavailableReason: null }
})
