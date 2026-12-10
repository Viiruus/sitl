import crypto from 'node:crypto'
import { prisma } from './prisma'
import { availabilitySchema, defaultAvailability, generateOutingSlots, overlaps } from '~~/shared/utils/outing-availability'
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

export async function availableOutingSlots(aventure: { guideId: number; jours: number } & OutingSeason, from: string, to: string, client?: Awaited<ReturnType<typeof guideCalendarClient>>, database?: any) {
  const range = intersectOutingSeason(aventure, from, to)
  if (range.from > range.to) return []
  const db = database || await prisma()
  const calendar = client || await guideCalendarClient(aventure.guideId)
  const settings = availabilitySchema.parse(calendar.connection.availability || defaultAvailability)
  const candidates = filterSlotsForOutingSeason(generateOutingSlots(settings, aventure.jours, range.from, range.to), aventure, settings.timeZone)
  if (!candidates.length) return []
  const timeMin = candidates[0]!.start
  const timeMax = candidates.reduce((max, slot) => slot.end > max ? slot.end : max, candidates[0]!.end)
  // L’agenda de destination sert à écrire les départs. Le consulter pour les
  // conflits reste un choix explicite du moniteur, comme pour les autres agendas.
  const calendarIds = [...new Set(Array.isArray(calendar.connection.busyCalendarIds) ? calendar.connection.busyCalendarIds : [])].map(String)
  if (!calendarIds.length) throw createError({ statusCode: 503, statusMessage: 'Le moniteur doit choisir au moins un agenda à consulter pour les disponibilités.' })
  const result = await calendar.request('freeBusy', 'POST', { timeMin, timeMax, timeZone: settings.timeZone, items: calendarIds.map(id => ({ id })) }) as any
  const busy: { start: string; end: string }[] = []
  for (const id of calendarIds) {
    const entry = result?.calendars?.[id]
    if (!entry || entry.errors?.length || !Array.isArray(entry.busy)) {
      console.error('[guide-calendar] freebusy_failed', { guideId: aventure.guideId })
      throw createError({ statusCode: 503, statusMessage: 'Les disponibilités du moniteur ne peuvent pas être vérifiées actuellement.' })
    }
    busy.push(...entry.busy)
  }
  const sessions = await db.aventureSession.findMany({
    where: { aventure: { guideId: aventure.guideId }, statut: { notIn: ['ANNULE', 'BROUILLON'] } },
    select: { dateDebut: true, dateFin: true, premiereSeanceFin: true },
  })
  return candidates.filter(slot => !busy.some(interval => overlaps(slot.start, slot.end, interval.start, interval.end))
    && !sessions.some((session: any) => overlaps(slot.start, slot.end, session.dateDebut, session.premiereSeanceFin || session.dateFin)))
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
