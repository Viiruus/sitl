import crypto from 'node:crypto'
import { prisma } from './prisma'
import { googlePlaceLinks } from './google-place-details'
import type { GooglePlaceSummary } from '../../shared/types/google-place'

export const businessScope = 'https://www.googleapis.com/auth/business.manage'
export function businessOAuthConfig() {
  for (const prefix of ['GOOGLE_BUSINESS', 'GOOGLE_GUIDE', 'GOOGLE_CLIMBER', 'GOOGLE_CALENDAR']) {
    const clientId = process.env[`${prefix}_CLIENT_ID`]?.trim()
    const clientSecret = process.env[`${prefix}_CLIENT_SECRET`]?.trim()
    if (!clientId && !clientSecret) continue
    if (!clientId || !clientSecret) throw createError({ statusCode: 503, message: `Renseigne ${prefix}_CLIENT_ID et ${prefix}_CLIENT_SECRET pour connecter les fiches Google.` })
    return { clientId, clientSecret, redirectUri: `${(process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '')}/api/guides/business-profile/callback` }
  }
  throw createError({ statusCode: 503, message: 'La connexion aux fiches Google doit être configurée par l’équipe Brigade du Kiff.' })
}
function tokenKey() {
  const secret = process.env.GOOGLE_BUSINESS_TOKEN_KEY || process.env.NUXT_SESSION_PASSWORD
  if (!secret || secret.length < 32) throw createError({ statusCode: 503, message: 'La protection des connexions aux fiches Google doit être configurée.' })
  return crypto.createHash('sha256').update(secret).digest()
}
export function encryptBusinessToken(token: string, guideId: number) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv)
  cipher.setAAD(Buffer.from(`guide-business:${guideId}`))
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(value => value.toString('base64url')).join('.')
}
export function decryptBusinessToken(value: string, guideId: number) {
  const key = tokenKey()
  try {
    const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64url'))
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, iv!)
    cipher.setAAD(Buffer.from(`guide-business:${guideId}`)); cipher.setAuthTag(tag!)
    return Buffer.concat([cipher.update(body!), cipher.final()]).toString('utf8')
  } catch {
    console.error('[guide-business] token_unreadable', { guideId })
    throw createError({ statusCode: 409, message: 'Reconnecte ta fiche établissement Google.', data: { code: 'RECONNECT_REQUIRED' } })
  }
}
async function googleRequest(guideId: number, url: string, init?: RequestInit): Promise<any> {
  let response: Response
  try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) }) }
  catch {
    console.error('[guide-business] transport_failed', { guideId })
    throw createError({ statusCode: 503, message: 'Google est temporairement indisponible. Réessaie dans un instant.' })
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const reconnect = response.status === 401 || data?.error === 'invalid_grant'
    const notReady = data?.error?.details?.some((detail: any) => ['SERVICE_DISABLED', 'ACCESS_NOT_CONFIGURED', 'CONSUMER_INVALID'].includes(detail.reason))
    console.error('[guide-business] request_failed', { guideId, status: response.status, code: reconnect ? 'RECONNECT_REQUIRED' : notReady ? 'API_NOT_READY' : 'GOOGLE_API_ERROR' })
    throw createError({ statusCode: reconnect ? 409 : 503, message: reconnect
      ? 'Reconnecte ta fiche établissement Google.'
      : notReady ? 'L’accès aux API Google Business Profile doit être activé pour le site. Contacte l’équipe Brigade du Kiff.'
        : response.status === 403 ? 'Google refuse l’accès. Vérifie que tu gères cette fiche validée et que le site est autorisé à utiliser les API Business Profile.'
          : 'Impossible de lire la fiche Google pour le moment. Réessaie dans un instant.', data: { code: reconnect ? 'RECONNECT_REQUIRED' : notReady ? 'API_NOT_READY' : 'GOOGLE_API_ERROR' } })
  }
  if (!data || typeof data !== 'object') throw createError({ statusCode: 503, message: 'Réponse Google indisponible. Réessaie dans un instant.' })
  return data
}
export function exchangeBusinessTokens(guideId: number, body: URLSearchParams) {
  return googleRequest(guideId, 'https://oauth2.googleapis.com/token', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
}
export async function guideBusinessClient(guideId: number) {
  const db = await prisma()
  const connection = await db.guideBusinessConnection.findUnique({ where: { guideId } })
  if (!connection) throw createError({ statusCode: 409, message: 'Connecte ta fiche établissement Google.' })
  let token: string
  if (connection.accessToken && connection.accessTokenExpiresAt && +connection.accessTokenExpiresAt > Date.now() + 60000) token = decryptBusinessToken(connection.accessToken, guideId)
  else {
    const config = businessOAuthConfig()
    if (config.clientId !== connection.oauthClientId) throw createError({ statusCode: 409, message: 'La configuration Google a changé. Reconnecte ta fiche établissement.' })
    const tokens = await exchangeBusinessTokens(guideId, new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: 'refresh_token', refresh_token: decryptBusinessToken(connection.refreshToken, guideId) }))
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) throw createError({ statusCode: 503, message: 'Reconnecte ta fiche établissement Google.' })
    token = tokens.access_token
    const result = await db.guideBusinessConnection.updateMany({ where: { guideId, refreshToken: connection.refreshToken }, data: { accessToken: encryptBusinessToken(token, guideId), accessTokenExpiresAt: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000) } })
    if (!result.count) throw createError({ statusCode: 409, message: 'La connexion a changé. Recharge ton profil.' })
  }
  // Seules des lectures sur ces trois API sont possibles, aucun chemin fourni par le navigateur.
  const request = (service: 'accounts' | 'locations' | 'reviews', path: string, query: Record<string, string> = {}) => {
    const bases = { accounts: 'https://mybusinessaccountmanagement.googleapis.com/v1/', locations: 'https://mybusinessbusinessinformation.googleapis.com/v1/', reviews: 'https://mybusiness.googleapis.com/v4/' }
    return googleRequest(guideId, `${bases[service]}${path}?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${token}` } })
  }
  return { connection, request }
}
type BusinessClient = Awaited<ReturnType<typeof guideBusinessClient>>
const webUrl = (value: unknown) => {
  try { const url = new URL(String(value)); return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null } catch { return null }
}
export type BusinessLocation = { accountName: string; accountLabel: string; locationName: string; title: string; placeId: string | null; mapsUrl: string | null; writeReviewUrl: string | null }
export async function listBusinessLocations(client: BusinessClient): Promise<BusinessLocation[]> {
  const paginate = async (service: 'accounts' | 'locations', path: string, field: string, query: Record<string, string>) => {
    const entries: any[] = []
    let pageToken = ''
    for (let page = 0; page < 20; page++) {
      const result = await client.request(service, path, { ...query, ...(pageToken ? { pageToken } : {}) })
      if (result[field] !== undefined && !Array.isArray(result[field])) throw createError({ statusCode: 503, message: 'La liste des établissements Google est indisponible.' })
      entries.push(...(result[field] || []))
      pageToken = result.nextPageToken || ''
      if (!pageToken) return entries
    }
    throw createError({ statusCode: 503, message: 'Ton compte Google contient trop d’établissements pour les charger ici. Contacte-nous.' })
  }
  const accounts = await paginate('accounts', 'accounts', 'accounts', { pageSize: '20' })
  const locations: BusinessLocation[] = []
  for (const account of accounts) {
    if (!/^accounts\/\d+$/.test(account.name)) continue
    const entries = await paginate('locations', `${account.name}/locations`, 'locations', { pageSize: '100', readMask: 'name,title,metadata' })
    for (const entry of entries) {
      if (!/^locations\/\d+$/.test(entry.name)) continue
      const placeId = typeof entry.metadata?.placeId === 'string' ? entry.metadata.placeId : null
      const links = googlePlaceLinks(placeId)
      locations.push({ accountName: account.name, accountLabel: account.accountName || account.name, locationName: entry.name, title: entry.title || entry.name, placeId, mapsUrl: webUrl(entry.metadata?.mapsUri) || links.url, writeReviewUrl: webUrl(entry.metadata?.newReviewUri) || links.writeReviewUrl })
    }
  }
  return locations
}
export function readBusinessReviews(client: BusinessClient, accountName: string, locationName: string) {
  if (!/^accounts\/\d+$/.test(accountName) || !/^locations\/\d+$/.test(locationName)) throw createError({ statusCode: 422, message: 'Fiche Google invalide.' })
  return client.request('reviews', `${accountName}/${locationName}/reviews`, { pageSize: '3', orderBy: 'updateTime desc' })
}
export function businessSummary(location: Pick<BusinessLocation, 'placeId' | 'mapsUrl' | 'writeReviewUrl'>, data?: any): GooglePlaceSummary {
  const links = googlePlaceLinks(location.placeId, location.mapsUrl)
  const stars: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }
  return {
    source: 'business-profile',
    url: location.mapsUrl || links.url,
    writeReviewUrl: location.writeReviewUrl || links.writeReviewUrl,
    reviewsUrl: location.mapsUrl || links.reviewsUrl,
    rating: typeof data?.averageRating === 'number' ? data.averageRating : null,
    reviewCount: typeof data?.totalReviewCount === 'number' ? data.totalReviewCount : null,
    reviews: (Array.isArray(data?.reviews) ? data.reviews : []).slice(0, 3).map((review: any) => ({
      authorName: review.reviewer?.displayName || null, authorPhotoUrl: webUrl(review.reviewer?.profilePhotoUrl), authorUrl: null,
      rating: stars[review.starRating] || null, relativeTime: null, publishedAt: review.updateTime || review.createTime || null, visitDate: null, url: null,
      text: typeof review.comment === 'string' ? review.comment : '',
    })),
  }
}

const summaryCache = new Map<number, { key: string; expiresAt: number; summary: GooglePlaceSummary }>()
export function clearBusinessSummary(guideId: number) { summaryCache.delete(guideId) }
export async function getGuideBusinessSummary(guideId: number): Promise<GooglePlaceSummary | null> {
  const db = await prisma()
  const connection = await db.guideBusinessConnection.findUnique({ where: { guideId } })
  if (!connection?.accountName || !connection.locationName) return null
  const key = `${connection.updatedAt.toISOString()}:${connection.locationName}`
  const cached = summaryCache.get(guideId)
  if (cached?.key === key && cached.expiresAt > Date.now()) return cached.summary
  let summary: GooglePlaceSummary
  let expiresAt = Date.now() + 5 * 60000
  try {
    const client = await guideBusinessClient(guideId)
    summary = businessSummary(connection, await readBusinessReviews(client, connection.accountName, connection.locationName))
  } catch {
    // Garder uniquement les liens en cas de panne, sans remplacer les derniers avis par une sélection Places.
    summary = businessSummary(connection)
    expiresAt = Date.now() + 30000
  }
  summaryCache.set(guideId, { key, expiresAt, summary })
  return summary
}
