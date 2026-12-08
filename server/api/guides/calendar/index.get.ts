import { requireGuide } from '../../../utils/guide-article'
import { prisma } from '../../../utils/prisma'
import { guideCalendarClient } from '../../../utils/guide-calendar'
import { defaultAvailability } from '~~/shared/utils/outing-availability'

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { guideId } = await requireGuide(event)
  const db = await prisma()
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId }, select: { calendarId: true, busyCalendarIds: true, availability: true, connectedAt: true } })
  if (!connection) return { connected: false, calendarId: 'primary', busyCalendarIds: ['primary'], availability: defaultAvailability, calendars: [], connectionError: null as string | null }
  try {
    const calendar = await guideCalendarClient(guideId)
    const calendars = [] as any[]
    let pageToken: string | undefined
    do {
      const result = await calendar.request(`users/me/calendarList?maxResults=250${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`) as any
      calendars.push(...(result.items || []).map((entry: any) => ({ id: entry.id, label: entry.summary, canWrite: entry.accessRole === 'owner', primary: Boolean(entry.primary) })))
      pageToken = result.nextPageToken
    } while (pageToken && calendars.length < 1000)
    return { connected: true, ...connection, calendars, connectionError: null as string | null }
  } catch (error: any) {
    if (error?.data?.code === 'API_DISABLED') {
      return { connected: true, ...connection, calendars: [], connectionError: 'Google Calendar API n’est pas activée pour le site. L’équipe Brigade du Kiff doit l’activer dans Google Cloud ; tu pourras ensuite réessayer ici.' }
    }
    return { connected: true, ...connection, calendars: [], connectionError: 'Connexion Google Agenda à vérifier. Reconnecte ton compte pour rétablir les disponibilités.' }
  }
})
