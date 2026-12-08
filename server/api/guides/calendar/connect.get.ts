import crypto from 'node:crypto'
import { requireGuide } from '../../../utils/guide-article'
import { buildGoogleAuthUrl } from '../../../utils/google-oauth'
import { calendarOAuthConfig, calendarScopes } from '../../../utils/guide-calendar'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const config = calendarOAuthConfig()
  const state = `${guideId}.${crypto.randomUUID()}`
  setCookie(event, 'google_calendar_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 })
  return sendRedirect(event, buildGoogleAuthUrl({ ...config, scope: calendarScopes.join(' ') }, state))
})
