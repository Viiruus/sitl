import { z } from 'zod'
import { requireGuide } from '../../../utils/guide-article'
import { prisma } from '../../../utils/prisma'
import { guideBusinessClient, listBusinessLocations, readBusinessReviews, clearBusinessSummary } from '../../../utils/guide-business'

const schema = z.object({ accountName: z.string().regex(/^accounts\/\d+$/), locationName: z.string().regex(/^locations\/\d+$/) })
export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const body = schema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 422, message: 'Choisis une fiche Google dans la liste.' })
  const client = await guideBusinessClient(guideId)
  const location = (await listBusinessLocations(client)).find(location => location.accountName === body.data.accountName && location.locationName === body.data.locationName)
  if (!location) throw createError({ statusCode: 403, message: 'Cette fiche n’est pas accessible avec ton compte Google.' })
  await readBusinessReviews(client, location.accountName, location.locationName)
  const db = await prisma()
  const result = await db.guideBusinessConnection.updateMany({ where: { guideId, refreshToken: client.connection.refreshToken }, data: { accountName: location.accountName, locationName: location.locationName, locationTitle: location.title, placeId: location.placeId, mapsUrl: location.mapsUrl, writeReviewUrl: location.writeReviewUrl } })
  if (!result.count) throw createError({ statusCode: 409, message: 'La connexion a changé. Recharge ton profil.' })
  clearBusinessSummary(guideId)
  return { saved: true }
})
