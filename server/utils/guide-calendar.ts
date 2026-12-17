import { departureIsConfirmed, guideDeparturesForConflicts, type DepartureForConflicts } from './departure-conflicts'
import { isFixedBundle, type Bundle } from '~~/shared/utils/outing-bundle'
import crypto from 'node:crypto'
import { prisma } from './prisma'
import { availabilitySchema, defaultAvailability, generateOutingSlots, overlaps, zonedDateTime } from '~~/shared/utils/outing-availability'
import { filterSlotsForOutingSeason, intersectOutingSeason, type OutingSeason } from '~~/shared/utils/outing-season'

export function calendarOAuthConfig() {
  // Réutiliser un client OAuth existant si aucun client Agenda dédié n'est défini.
  // Garder chaque paire ensemble : le secret d'un autre client ne peut pas convenir.
  const providers = ['GOOGLE_CALENDAR', 'GOOGLE_GUIDE', 'GOOGLE_CLIMBER'] as const
  const publicUrl = process.env.PUBLIC_URL || 'http://localhost:3000'
  for (const prefix of providers) {
    const clientId = process.env[`${prefix}_CLIENT_ID`]?.trim()
    const clientSecret = process.env[`${prefix}_CLIENT_SECRET`]?.trim()
    if (!clientId && !clientSecret) continue
    if (!clientId || !clientSecret) throw createError({ statusCode: 503, statusMessage: `La configuration Google Agenda est incomplète : renseigne ${prefix}_CLIENT_ID et ${prefix}_CLIENT_SECRET.` })
    return { clientId, clientSecret, redirectUri: `${publicUrl.replace(/\/$/, '')}/api/guides/calendar/callback` }
  }
  throw createError({ statusCode: 503, statusMessage: 'La connexion Google Agenda n’est pas configurée : renseigne GOOGLE_CALENDAR_CLIENT_ID et GOOGLE_CALENDAR_CLIENT_SECRET, ou les identifiants OAuth Google moniteur ou grimpeur existants.' })
}

function tokenKey() {
  const secret = process.env.GOOGLE_CALENDAR_TOKEN_KEY || process.env.NUXT_SESSION_PASSWORD
  if (!secret || secret.length < 32) throw createError({ statusCode: 503, statusMessage: 'La protection des connexions Google Agenda doit être configurée.' })
  return crypto.createHash('sha256').update(secret).digest()
}
export function encryptCalendarToken(token: string) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv)
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(value => value.toString('base64url')).join('.')
}
function decryptCalendarToken(token: string) {
  try {
    const [iv, tag, body] = token.split('.').map(value => Buffer.from(value, 'base64url'))
    const cipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), iv!)
    cipher.setAuthTag(tag!)
    return Buffer.concat([cipher.update(body!), cipher.final()]).toString('utf8')
  } catch {
    console.error('[guide-calendar] token_unreadable')
    throw createError({ statusCode: 503, statusMessage: 'Le moniteur doit reconnecter son Google Agenda.' })
  }
}

export const calendarScopes = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
]

async function fetchCalendar(guideId: number, url: string, init: RequestInit) {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(10000) }) }
  catch {
    console.error('[guide-calendar] transport_failed', { guideId, method: init.method || 'GET' })
    throw createError({ statusCode: 503, statusMessage: 'Google Agenda est temporairement indisponible. Réessaie dans un instant.' })
  }
}

export async function guideCalendarClient(guideId: number) {
  const db = await prisma()
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId } })
  if (!connection) throw createError({ statusCode: 409, statusMessage: 'Le moniteur doit connecter son Google Agenda pour proposer des créneaux.' })
  let token: string
  if (connection.accessToken && connection.accessTokenExpiresAt && +connection.accessTokenExpiresAt > Date.now() + 60000) {
    token = decryptCalendarToken(connection.accessToken)
  } else {
    const config = calendarOAuthConfig()
    const response = await fetchCalendar(guideId, 'https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: 'refresh_token', refresh_token: decryptCalendarToken(connection.refreshToken) }),
    })
    const data = await response.json().catch(() => null) as any
    if (!response.ok || !data?.access_token) {
      console.error('[guide-calendar] refresh_failed', { guideId, status: response.status, code: data?.error })
      throw createError({ statusCode: 503, statusMessage: 'Google Agenda est indisponible. Le moniteur doit vérifier sa connexion.' })
    }
    token = data.access_token
    await db.guideCalendarConnection.update({ where: { guideId }, data: { accessToken: encryptCalendarToken(token), accessTokenExpiresAt: new Date(Date.now() + Number(data.expires_in || 3600) * 1000) } })
  }
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetchCalendar(guideId, `https://www.googleapis.com/calendar/v3/${path}`, {
      method, signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (method === 'DELETE' && [404, 410].includes(response.status)) return null
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as any
      const disabled = payload?.error?.errors?.some((error: any) => error.reason === 'accessNotConfigured')
        || payload?.error?.details?.some((detail: any) => detail.reason === 'SERVICE_DISABLED')
      const code = disabled ? 'API_DISABLED' : 'API_UNAVAILABLE'
      console.error('[guide-calendar] api_failed', { guideId, method, status: response.status, code })
      throw createError({
        statusCode: 503,
        statusMessage: disabled
          ? 'Google Calendar API doit être activée pour le site avant de pouvoir utiliser les agendas.'
          : 'Impossible de vérifier ou mettre à jour Google Agenda. Réessaie dans un instant.',
        data: { code },
      })
    }
    return response.status === 204 ? null : response.json()
  }
  return { connection, request }
}

export async function availableOutingSlots(aventure: { guideId: number; jours: number; onDemandEnabled?: boolean } & OutingSeason & Bundle, from: string, to: string, client?: Awaited<ReturnType<typeof guideCalendarClient>>, database?: any) {
  if (isFixedBundle(aventure) || aventure.onDemandEnabled === false) return []
  const range = intersectOutingSeason(aventure, from, to)
  if (range.from > range.to) return []
  const db = database || await prisma()
  const calendar = client || await guideCalendarClient(aventure.guideId)
  const settings = availabilitySchema.parse(calendar.connection.availability || defaultAvailability)
  const candidates = filterSlotsForOutingSeason(generateOutingSlots(settings, aventure.jours, range.from, range.to), aventure, settings.timeZone)
  if (!candidates.length) return []
  const timeMin = candidates[0]!.start
  const timeMax = candidates.reduce((max, slot) => slot.end > max ? slot.end : max, candidates[0]!.end)
  const sessions = await guideDeparturesForConflicts(db, aventure.guideId)
  const busy = await guideCalendarBusy(calendar, aventure.guideId, timeMin, timeMax, db, { departures: sessions })
  return candidates.filter(slot => !busy.some(interval => overlaps(slot.start, slot.end, interval.start, interval.end))
    && !sessions.some(session => departureIsConfirmed(session) && overlaps(slot.start, slot.end, session.dateDebut, session.premiereSeanceFin || session.dateFin)))
}

type CalendarInterval = { start: string; end: string }
type CalendarClient = Awaited<ReturnType<typeof guideCalendarClient>>

function calendarReadFailure(guideId: number) {
  console.error('[guide-calendar] availability_read_failed', { guideId })
  return createError({ statusCode: 503, message: 'Les disponibilités du moniteur ne peuvent pas être vérifiées actuellement.' })
}

function eventBoundary(boundary: any, timeZone: string): Date | null {
  if (boundary?.date) return zonedDateTime(boundary.date, '00:00', boundary.timeZone || timeZone)
  if (typeof boundary?.dateTime !== 'string') return null
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(boundary.dateTime)) {
    const date = new Date(boundary.dateTime)
    return Number.isFinite(+date) ? date : null
  }
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(boundary.dateTime)
  const date = parts && zonedDateTime(parts[1]!, parts[2]!, boundary.timeZone || timeZone)
  return date ? new Date(+date + Number(parts![3] || 0) * 1000 + Number(parts![4] || 0) * 1000) : null
}

// FreeBusy fusionne les événements superposés : soustraire la plage d'un départ
// non confirmé risquerait de masquer un rendez-vous personnel. Lire les événements
// uniquement dans les agendas où un départ identifié doit être ignoré.
export async function guideCalendarBusy(calendar: CalendarClient, guideId: number, timeMin: string, timeMax: string, db: any, options: { calendarIds?: string[]; excludedSessionId?: number; departures?: DepartureForConflicts[] } = {}): Promise<CalendarInterval[]> {
  const ids = [...new Set(options.calendarIds || (Array.isArray(calendar.connection.busyCalendarIds) ? calendar.connection.busyCalendarIds.map(String) : []))]
  if (!ids.length) throw createError({ statusCode: 503, message: 'Le moniteur doit choisir au moins un agenda à consulter pour les disponibilités.' })
  const departures = options.departures || await guideDeparturesForConflicts(db, guideId)
  const ignored = departures.filter(departure => departure.googleEventId && departure.googleCalendarId
    && (departure.id === options.excludedSessionId || !departureIsConfirmed(departure)))
  let primaryId = 'primary'
  if ((ignored.some(departure => departure.googleCalendarId === 'primary') && ids.some(id => id !== 'primary'))
    || (ids.includes('primary') && ignored.some(departure => departure.googleCalendarId !== 'primary'))) {
    const primary = await calendar.request('users/me/calendarList/primary') as any
    if (!primary?.id) throw calendarReadFailure(guideId)
    primaryId = primary.id
  }
  const normalizeId = (id: string) => id === 'primary' ? primaryId : id
  const ignoredByCalendar = new Map<string, Set<string>>()
  for (const departure of ignored) {
    const id = normalizeId(departure.googleCalendarId!)
    if (!ignoredByCalendar.has(id)) ignoredByCalendar.set(id, new Set())
    ignoredByCalendar.get(id)!.add(departure.googleEventId!)
  }
  const settings = calendar.connection.availability as any
  const timeZone = settings?.timeZone || 'Europe/Paris'
  const busy: CalendarInterval[] = []
  const plainIds = ids.filter(id => !ignoredByCalendar.has(normalizeId(id)))
  if (plainIds.length) {
    const result = await calendar.request('freeBusy', 'POST', { timeMin, timeMax, timeZone, items: plainIds.map(id => ({ id })) }) as any
    for (const id of plainIds) {
      const entry = result?.calendars?.[id]
      if (!entry || entry.errors?.length || !Array.isArray(entry.busy)) throw calendarReadFailure(guideId)
      for (const interval of entry.busy) {
        if (!interval?.start || !interval?.end || !Number.isFinite(+new Date(interval.start)) || !Number.isFinite(+new Date(interval.end)) || +new Date(interval.start) >= +new Date(interval.end)) throw calendarReadFailure(guideId)
        busy.push(interval)
      }
    }
  }
  for (const id of ids.filter(id => ignoredByCalendar.has(normalizeId(id)))) {
    const seenPages = new Set<string>()
    let pageToken: string | undefined
    do {
      const query = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', showDeleted: 'false', maxResults: '2500', ...(pageToken ? { pageToken } : {}) })
      const result = await calendar.request(`calendars/${encodeURIComponent(id)}/events?${query}`) as any
      if (!Array.isArray(result?.items) || result.accessRole === 'freeBusyReader') throw calendarReadFailure(guideId)
      for (const event of result.items) {
        if (ignoredByCalendar.get(normalizeId(id))!.has(event.id) || event.status === 'cancelled' || event.transparency === 'transparent'
          || event.attendees?.some((attendee: any) => attendee.self && attendee.responseStatus === 'declined')) continue
        const start = eventBoundary(event.start, result.timeZone || timeZone)
        const end = eventBoundary(event.end, result.timeZone || timeZone)
        if (!start || !end || +start >= +end) throw calendarReadFailure(guideId)
        busy.push({ start: start.toISOString(), end: end.toISOString() })
      }
      pageToken = result.nextPageToken
      if (pageToken && seenPages.has(pageToken)) throw calendarReadFailure(guideId)
      if (pageToken) seenPages.add(pageToken)
    } while (pageToken)
  }
  return busy
}

export async function removeSessionCalendarEvent(guideId: number, session: { googleEventId?: string | null; googleCalendarId?: string | null }) {
  if (!session.googleEventId || !session.googleCalendarId) return
  const calendar = await guideCalendarClient(guideId)
  await calendar.request(`calendars/${encodeURIComponent(session.googleCalendarId)}/events/${encodeURIComponent(session.googleEventId)}?sendUpdates=none`, 'DELETE')
}

export function bundleEnd(start: Date, end: Date, periodeJours?: number | null) {
  if (!periodeJours) return end
  const result = new Date(start)
  result.setUTCDate(result.getUTCDate() + periodeJours - 1)
  return new Date(Math.max(+result, +end))
}
