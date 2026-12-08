import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { calendarOAuthConfig, calendarScopes } from '../server/utils/guide-calendar'

const keys = ['GOOGLE_CALENDAR', 'GOOGLE_GUIDE', 'GOOGLE_CLIMBER'].flatMap(prefix => [`${prefix}_CLIENT_ID`, `${prefix}_CLIENT_SECRET`]).concat('PUBLIC_URL')
const initial = new Map(keys.map(key => [key, process.env[key]]))
let stateCookie: { name: string; value: string; options: any } | null

Object.assign(globalThis, {
  createError: (options: any) => Object.assign(new Error(options.statusMessage), options),
  defineEventHandler: (handler: any) => handler,
  getUserSession: async () => ({ user: { id: 1, role: 'GUIDE' } }),
  setCookie: (_event: any, name: string, value: string, options: any) => { stateCookie = { name, value, options } },
  sendRedirect: (_event: any, url: string) => url,
})

beforeEach(() => {
  keys.forEach(key => { delete process.env[key] })
  stateCookie = null
})
after(() => {
  for (const [key, value] of initial) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

const configure = (prefix: string) => {
  process.env[`${prefix}_CLIENT_ID`] = `${prefix}-id`
  process.env[`${prefix}_CLIENT_SECRET`] = `${prefix}-secret`
}

test('réutilise le client Google grimpeur lorsque les identifiants Agenda et moniteur sont vides', () => {
  configure('GOOGLE_CLIMBER')
  process.env.GOOGLE_GUIDE_CLIENT_ID = ''
  process.env.GOOGLE_GUIDE_CLIENT_SECRET = '  '
  assert.deepEqual(calendarOAuthConfig(), {
    clientId: 'GOOGLE_CLIMBER-id', clientSecret: 'GOOGLE_CLIMBER-secret',
    redirectUri: 'http://localhost:3000/api/guides/calendar/callback',
  })
})

test('priorité au client Agenda dédié, puis au client moniteur', () => {
  configure('GOOGLE_CLIMBER'); configure('GOOGLE_GUIDE')
  assert.equal(calendarOAuthConfig().clientId, 'GOOGLE_GUIDE-id')
  configure('GOOGLE_CALENDAR')
  assert.equal(calendarOAuthConfig().clientId, 'GOOGLE_CALENDAR-id')
})

test('ne mélange jamais des identifiants de clients OAuth différents', () => {
  configure('GOOGLE_CLIMBER')
  process.env.GOOGLE_CALENDAR_CLIENT_ID = 'dedicated-id-without-secret'
  assert.throws(calendarOAuthConfig, (error: any) => error.statusCode === 503 && error.message.includes('GOOGLE_CALENDAR_CLIENT_SECRET'))
  delete process.env.GOOGLE_CALENDAR_CLIENT_ID
  process.env.GOOGLE_GUIDE_CLIENT_SECRET = 'guide-secret-without-id'
  assert.throws(calendarOAuthConfig, (error: any) => error.statusCode === 503 && error.message.includes('GOOGLE_GUIDE_CLIENT_ID'))
})

test('sans configuration, indique les variables à renseigner sans exposer de secret', () => {
  assert.throws(calendarOAuthConfig, (error: any) => error.statusCode === 503 && error.message.includes('GOOGLE_CALENDAR_CLIENT_ID'))
})

test('conserve le callback du site configuré, y compris avec un slash final', () => {
  configure('GOOGLE_CALENDAR')
  process.env.PUBLIC_URL = 'https://www.brigadedukiff.com/'
  assert.equal(calendarOAuthConfig().redirectUri, 'https://www.brigadedukiff.com/api/guides/calendar/callback')
})

test('la connexion utilise le client existant pour rediriger vers le consentement Google Agenda', async () => {
  configure('GOOGLE_CLIMBER')
  const connect = (await import('../server/api/guides/calendar/connect.get')).default as any
  const url = new URL(await connect({}))
  assert.equal(url.origin, 'https://accounts.google.com')
  assert.equal(url.searchParams.get('client_id'), 'GOOGLE_CLIMBER-id')
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/guides/calendar/callback')
  assert.deepEqual(url.searchParams.get('scope')?.split(' '), calendarScopes)
  assert.equal(url.searchParams.get('access_type'), 'offline')
  assert.equal(url.searchParams.get('state'), stateCookie?.value)
  assert.equal(stateCookie?.name, 'google_calendar_state')
  assert.equal(stateCookie?.options.httpOnly, true)
  assert.equal(url.toString().includes('GOOGLE_CLIMBER-secret'), false)
})
