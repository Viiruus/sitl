import crypto from 'node:crypto'
import { requireGuide } from '../../../utils/guide-article'
import { buildGoogleAuthUrl } from '../../../utils/google-oauth'
import { businessOAuthConfig, businessScope } from '../../../utils/guide-business'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  const config = businessOAuthConfig()
  const state = `${guideId}.${crypto.randomUUID()}`
  const verifier = crypto.randomBytes(32).toString('base64url')
  const options = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/api/guides/business-profile', maxAge: 600 }
  setHeader(event, 'Cache-Control', 'private, no-store')
  setCookie(event, 'google_business_state', state, options)
  setCookie(event, 'google_business_verifier', verifier, options)
  const url = new URL(buildGoogleAuthUrl({ ...config, scope: businessScope }, state))
  url.searchParams.set('code_challenge', crypto.createHash('sha256').update(verifier).digest('base64url'))
  url.searchParams.set('code_challenge_method', 'S256')
  return sendRedirect(event, url.toString())
})
