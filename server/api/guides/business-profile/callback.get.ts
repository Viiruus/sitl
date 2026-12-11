import { requireGuide } from '../../../utils/guide-article'
import { businessOAuthConfig, businessScope, encryptBusinessToken, exchangeBusinessTokens, clearBusinessSummary } from '../../../utils/guide-business'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const query = getQuery(event)
  const state = getCookie(event, 'google_business_state')
  const verifier = getCookie(event, 'google_business_verifier')
  if (!state || query.state !== state || state.split('.')[0] !== String(guideId) || !verifier) throw createError({ statusCode: 400, message: 'Connexion Google expirée. Reprends-la depuis ton profil moniteur.' })
  deleteCookie(event, 'google_business_state', { path: '/api/guides/business-profile' })
  deleteCookie(event, 'google_business_verifier', { path: '/api/guides/business-profile' })
  if (query.error) return sendRedirect(event, '/moniteurs/profil?business=refused#google-business')
  if (typeof query.code !== 'string') throw createError({ statusCode: 400, message: 'Code Google manquant.' })
  const config = businessOAuthConfig()
  let tokens: any
  try { tokens = await exchangeBusinessTokens(guideId, new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: 'authorization_code', code: query.code, code_verifier: verifier })) }
  catch { return sendRedirect(event, '/moniteurs/profil?business=error#google-business') }
  if (!String(tokens.scope || '').split(' ').includes(businessScope) || !tokens.refresh_token || !tokens.access_token) return sendRedirect(event, '/moniteurs/profil?business=permissions#google-business')
  const db = await prisma()
  const credentials = { oauthClientId: config.clientId, refreshToken: encryptBusinessToken(tokens.refresh_token, guideId), accessToken: encryptBusinessToken(tokens.access_token, guideId), accessTokenExpiresAt: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000) }
  // Une reconnexion peut utiliser un autre compte Google : demander à nouveau le choix de la fiche.
  await db.guideBusinessConnection.upsert({ where: { guideId }, create: { guideId, ...credentials }, update: { ...credentials, accountName: null, locationName: null, locationTitle: null, placeId: null, mapsUrl: null, writeReviewUrl: null, connectedAt: new Date() } })
  clearBusinessSummary(guideId)
  return sendRedirect(event, '/moniteurs/profil?business=connected#google-business')
})
