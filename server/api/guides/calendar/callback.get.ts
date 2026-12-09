import { requireGuide } from '../../../utils/guide-article'
import { exchangeCodeForTokens } from '../../../utils/google-oauth'
import { calendarOAuthConfig, encryptCalendarToken, calendarScopes } from '../../../utils/guide-calendar'
import { prisma } from '../../../utils/prisma'
import { defaultAvailability } from '~~/shared/utils/outing-availability'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const query = getQuery(event)
  if (query.error) return sendRedirect(event, '/moniteurs/disponibilites?calendar=refused')
  const storedState = getCookie(event, 'google_calendar_state')
  if (!storedState || typeof query.state !== 'string' || query.state !== storedState) throw createError({ statusCode: 400, statusMessage: 'Connexion Google expirée. Reprends-la depuis ton espace moniteur.' })
  deleteCookie(event, 'google_calendar_state', { path: '/' })
  if (typeof query.state !== 'string' || query.state.split('.')[0] !== String(guideId)) throw createError({ statusCode: 403, statusMessage: 'La connexion doit être reprise depuis ton espace moniteur.' })
  if (typeof query.code !== 'string') throw createError({ statusCode: 400, statusMessage: 'Code Google manquant.' })
  const tokens = await exchangeCodeForTokens(calendarOAuthConfig(), query.code)
  const granted = new Set((tokens.scope || '').split(' '))
  if (!calendarScopes.every(scope => granted.has(scope))) throw createError({ statusCode: 422, statusMessage: 'Autorise tous les accès demandés pour vérifier les disponibilités et inscrire les départs.' })
  if (!tokens.refresh_token) throw createError({ statusCode: 422, statusMessage: 'Autorise l’accès durable à ton agenda puis reconnecte-le.' })
  const db = await prisma()
  const refreshToken = encryptCalendarToken(tokens.refresh_token)
  await db.$transaction(async tx => {
    await tx.guideCalendarConnection.upsert({
      where: { guideId },
      create: { guideId, refreshToken, busyCalendarIds: ['primary'], availability: defaultAvailability },
      update: { refreshToken, accessToken: null, accessTokenExpiresAt: null, connectedAt: new Date() },
    })
    await tx.aventure.updateMany({ where: { guideId, estPublie: true }, data: { estPublie: false } })
  })
  return sendRedirect(event, '/moniteurs/disponibilites?calendar=connected')
})
