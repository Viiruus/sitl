import { requireGuide } from '../../../utils/guide-article'
import { prisma } from '../../../utils/prisma'
import { businessOAuthConfig, guideBusinessClient, listBusinessLocations, readBusinessReviews } from '../../../utils/guide-business'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  let configured = true
  try { businessOAuthConfig() } catch { configured = false }
  const db = await prisma()
  const connection = await db.guideBusinessConnection.findUnique({ where: { guideId }, select: { accountName: true, locationName: true, locationTitle: true, mapsUrl: true } })
  if (!connection) return { connected: false, configured, selected: null, locations: [], connectionError: null as string | null }
  try {
    const client = await guideBusinessClient(guideId)
    const locations = await listBusinessLocations(client)
    if (connection.accountName && connection.locationName) {
      if (!locations.some(location => location.accountName === connection.accountName && location.locationName === connection.locationName)) throw createError({ message: 'La fiche sélectionnée n’est plus accessible avec ce compte. Choisis une autre fiche ou reconnecte Google.' })
      await readBusinessReviews(client, connection.accountName, connection.locationName)
    }
    return { connected: true, configured, selected: connection.locationName ? connection : null, locations, connectionError: null as string | null }
  } catch (error: any) {
    return { connected: true, configured, selected: connection.locationName ? connection : null, locations: [], connectionError: error.message || 'Impossible de lire les fiches Google pour le moment.' }
  }
})
