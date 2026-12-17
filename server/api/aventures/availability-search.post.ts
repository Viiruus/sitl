import { outingDateSchema } from '~~/shared/utils/outing-availability'
import { z } from 'zod'
import { prisma } from '../../utils/prisma'
import { guideCalendarClient, availableOutingSlots } from '../../utils/guide-calendar'
import { intersectOutingSeason } from '~~/shared/utils/outing-season'

const schema = z.object({ ids: z.array(z.number().int().positive()).max(60), from: outingDateSchema, to: outingDateSchema }).refine(body => body.from <= body.to && +new Date(body.to) - +new Date(body.from) <= 366 * 86400000, 'Période de recherche invalide.')
export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  const body = schema.parse(await readBody(event))
  const db = await prisma()
  const outings = await db.aventure.findMany({ where: { id: { in: body.ids }, estPublie: true, onDemandEnabled: true, guide: { calendarConnection: { isNot: null } } }, select: { id: true, guideId: true, jours: true, offreType: true, nombreSeances: true, formatSeance: true, forfaitDebut: true, forfaitFin: true, onDemandFrom: true, onDemandUntil: true } })
  const clients = new Map<number, Promise<Awaited<ReturnType<typeof guideCalendarClient>>>>()
  const availableIds: number[] = []
  let unavailableCount = 0
  for (let index = 0; index < outings.length; index += 3) {
    await Promise.all(outings.slice(index, index + 3).map(async outing => {
      try {
        const range = intersectOutingSeason(outing, body.from, body.to)
        if (range.from > range.to) return
        if (!clients.has(outing.guideId)) clients.set(outing.guideId, guideCalendarClient(outing.guideId))
        const client = await clients.get(outing.guideId)!
        if ((await availableOutingSlots(outing, body.from, body.to, client)).length) availableIds.push(outing.id)
      } catch { unavailableCount++ }
    }))
  }
  return { availableIds, unavailableCount }
})
