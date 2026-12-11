import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { before, beforeEach, after, test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'

const directory = mkdtempSync(join(tmpdir(), 'bdk-business-'))
const originalFetch = globalThis.fetch, originalError = console.error
let db: any, business: any, connect: any, callback: any, read: any, save: any, disconnect: any, publicProfile: any
let user: any, cookies: Record<string, string>, requests: any[], logs: any[], tokens: any, fail: string, hook: (() => Promise<void>) | null
const location = (id: number) => ({ name: `locations/${id}`, title: `Fiche ${id}`, metadata: { placeId: `ChIJ${id}`, mapsUri: `https://www.google.com/maps?cid=${id}`, newReviewUri: `https://search.google.com/local/writereview?placeid=ChIJ${id}` } })
const event = (body: any = {}, query: any = {}) => ({ body, query, context: { params: { slug: 'alex-guide' } } })
const status = (code: number) => (error: any) => error.statusCode === code
before(async () => {
  const sqlite = new Database(join(directory, 'test.db'))
  for (const name of readdirSync('prisma/migrations').sort()) if (name !== 'migration_lock.toml') sqlite.exec(readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8'))
  sqlite.close()
  process.env.DATABASE_URL = `file:${join(directory, 'test.db')}`
  for (const key of ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN', 'VERCEL', 'VERCEL_ENV']) delete process.env[key]
  Object.assign(globalThis, {
    defineEventHandler: (handler: any) => handler,
    createError: (options: any) => Object.assign(new Error(options.message || options.statusMessage), options),
    getUserSession: async () => ({ user }), readBody: async (e: any) => e.body, getQuery: (e: any) => e.query,
    getCookie: (_e: any, name: string) => cookies[name], setCookie: (_e: any, name: string, value: string) => { cookies[name] = value }, deleteCookie: (_e: any, name: string) => { delete cookies[name] },
    sendRedirect: (_e: any, url: string) => url, setHeader: () => {},
    useRuntimeConfig: () => ({ googlePlacesApiKey: '', public: { publicUrl: 'http://localhost:3000' } }),
  })
  db = await (await import('../server/utils/prisma')).prisma()
  business = await import('../server/utils/guide-business')
  connect = (await import('../server/api/guides/business-profile/connect.get')).default
  callback = (await import('../server/api/guides/business-profile/callback.get')).default
  read = (await import('../server/api/guides/business-profile/index.get')).default
  save = (await import('../server/api/guides/business-profile/index.put')).default
  disconnect = (await import('../server/api/guides/business-profile/index.delete')).default
  publicProfile = (await import('../server/api/moniteurs/[slug].get')).default
  await db.user.createMany({ data: [{ id: 1, email: 'guide@example.test', role: 'GUIDE', firstName: 'Alex', lastName: 'Guide' }, { id: 2, email: 'other@example.test', role: 'GUIDE' }] })
  await db.guideProfile.create({ data: { userId: 1, isPublic: true, googleBusinessUrl: 'https://g.page/r/old/review' } })
  await db.guideCalendarConnection.create({ data: { guideId: 1, refreshToken: 'untouched-calendar', busyCalendarIds: [], availability: {} } })
  await db.aventure.create({ data: { guideId: 1, slug: 'test', titre: 'Test public', discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 4, prixParPersonne: 100, estPublie: true } })
})
beforeEach(async () => {
  await db.guideBusinessConnection.deleteMany()
  business.clearBusinessSummary(1); business.clearBusinessSummary(2)
  process.env.NUXT_SESSION_PASSWORD = 'business-test-password-longer-than-32-characters'
  process.env.GOOGLE_BUSINESS_CLIENT_ID = 'business-client'; process.env.GOOGLE_BUSINESS_CLIENT_SECRET = 'business-secret'
  process.env.PUBLIC_URL = 'http://localhost:3000'
  user = { id: 1, role: 'GUIDE' }; cookies = {}; requests = []; logs = []; fail = ''; hook = null
  tokens = { access_token: 'access-secret', refresh_token: 'refresh-secret', scope: business.businessScope, expires_in: 3600 }
  console.error = (...args) => { logs.push(args) }
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)); requests.push({ url, init })
    if (hook) { const call = hook; hook = null; await call() }
    if (url.hostname === 'oauth2.googleapis.com') return fail === 'refresh' ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json(tokens)
    assert.ok(['mybusinessaccountmanagement.googleapis.com', 'mybusinessbusinessinformation.googleapis.com', 'mybusiness.googleapis.com'].includes(url.hostname), 'aucun appel extérieur aux API Google simulées')
    assert.equal(init?.method || 'GET', 'GET', 'aucune écriture sur une fiche Google')
    assert.equal((init?.headers as any).Authorization, 'Bearer access-secret')
    if (fail === 'disabled') return Response.json({ error: { details: [{ reason: 'SERVICE_DISABLED' }] } }, { status: 403 })
    if (url.hostname === 'mybusinessaccountmanagement.googleapis.com') return Response.json(url.searchParams.has('pageToken') ? { accounts: [{ name: 'accounts/20', accountName: 'Autre groupe' }] } : { accounts: [{ name: 'accounts/10', accountName: 'Personnel' }], nextPageToken: 'accounts-next' })
    if (url.hostname === 'mybusinessbusinessinformation.googleapis.com') {
      assert.equal(url.searchParams.get('readMask'), 'name,title,metadata')
      return Response.json(url.pathname.includes('accounts/20') ? { locations: [location(200)] } : url.searchParams.has('pageToken') ? { locations: [location(101)] } : { locations: [location(100)], nextPageToken: 'locations-next' })
    }
    if (fail === 'reviews') return Response.json({ error: { status: 'PERMISSION_DENIED' } }, { status: 403 })
    assert.equal(url.searchParams.get('orderBy'), 'updateTime desc'); assert.equal(url.searchParams.get('pageSize'), '3')
    return Response.json({ averageRating: 4.7, totalReviewCount: 19, reviews: [
      { reviewId: 'recent-rating', starRating: 'FOUR', reviewer: { displayName: 'Sam' }, createTime: '2026-12-10T09:00:00Z', updateTime: '2026-12-10T09:00:00Z' },
      { reviewId: 'edited', starRating: 'FIVE', reviewer: { displayName: 'Lou' }, comment: 'Avis ancien récemment modifié.', createTime: '2025-01-01T10:00:00Z', updateTime: '2026-12-09T10:00:00Z' },
      { reviewId: 'third', starRating: 'THREE', reviewer: { displayName: 'Alex' }, comment: 'Troisième avis.', updateTime: '2026-12-08T10:00:00Z' },
    ] })
  }
})
after(async () => { globalThis.fetch = originalFetch; console.error = originalError; await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }) })
const authorize = async () => {
  const url = new URL(await connect(event()))
  return callback(event({}, { state: url.searchParams.get('state'), code: 'code-secret' }))
}
const associate = () => save(event({ accountName: 'accounts/20', locationName: 'locations/200' }))

test('seuls les moniteurs authentifiés accèdent à la connexion et à ses réglages', async () => {
  for (const role of [null, 'CLIMBER']) {
    user = role ? { id: 1, role } : null
    for (const handler of [connect, callback, read, save, disconnect]) await assert.rejects(() => handler(event()), status(role ? 403 : 401))
  }
  assert.equal(requests.length, 0)
})
test('OAuth demande uniquement Business Profile, avec un état lié au moniteur et PKCE', async () => {
  const url = new URL(await connect(event()))
  assert.equal(url.searchParams.get('scope'), business.businessScope)
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/guides/business-profile/callback')
  assert.match(cookies.google_business_state!, /^1\./)
  assert.equal(url.searchParams.get('code_challenge'), crypto.createHash('sha256').update(cookies.google_business_verifier!).digest('base64url'))
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('access_type'), 'offline')
})
test('configuration dédiée incomplète refusée ; réutilisation cohérente d’un client OAuth existant', () => {
  const keys = ['GOOGLE_BUSINESS_CLIENT_ID', 'GOOGLE_BUSINESS_CLIENT_SECRET', 'GOOGLE_GUIDE_CLIENT_ID', 'GOOGLE_GUIDE_CLIENT_SECRET', 'GOOGLE_CLIMBER_CLIENT_ID', 'GOOGLE_CLIMBER_CLIENT_SECRET', 'GOOGLE_CALENDAR_CLIENT_ID', 'GOOGLE_CALENDAR_CLIENT_SECRET']
  const initial = new Map(keys.map(key => [key, process.env[key]]))
  try {
    delete process.env.GOOGLE_BUSINESS_CLIENT_SECRET
    assert.throws(() => business.businessOAuthConfig(), status(503))
    keys.forEach(key => { delete process.env[key] })
    process.env.GOOGLE_CALENDAR_CLIENT_ID = 'calendar-id'; process.env.GOOGLE_CALENDAR_CLIENT_SECRET = 'calendar-secret'
    assert.equal(business.businessOAuthConfig().clientId, 'calendar-id')
    process.env.GOOGLE_GUIDE_CLIENT_ID = 'guide-id'; process.env.GOOGLE_GUIDE_CLIENT_SECRET = 'guide-secret'
    assert.equal(business.businessOAuthConfig().clientId, 'guide-id')
    assert.equal(business.businessOAuthConfig().clientSecret, 'guide-secret')
  } finally { for (const [key, value] of initial) { if (value === undefined) delete process.env[key]; else process.env[key] = value } }
})
test('état absent, altéré, rejoué ou lié à un autre moniteur : aucun jeton enregistré', async () => {
  await assert.rejects(() => callback(event({}, { state: '1.fake', code: 'x' })), status(400))
  await connect(event()); const state = cookies.google_business_state
  await assert.rejects(() => callback(event({}, { state: 'wrong', code: 'x' })), status(400))
  user = { id: 2, role: 'GUIDE' }
  await assert.rejects(() => callback(event({}, { state, code: 'x' })), status(400))
  user = { id: 1, role: 'GUIDE' }
  await callback(event({}, { state, code: 'x' }))
  await assert.rejects(() => callback(event({}, { state, code: 'x' })), status(400))
  assert.equal(requests.length, 1)
})
test('jetons chiffrés par moniteur, PKCE transmis, Agenda et publications conservés', async () => {
  assert.match(await authorize(), /business=connected/)
  const row = await db.guideBusinessConnection.findUnique({ where: { guideId: 1 } })
  assert.notEqual(row.refreshToken, 'refresh-secret')
  assert.equal(business.decryptBusinessToken(row.refreshToken, 1), 'refresh-secret')
  assert.throws(() => business.decryptBusinessToken(row.refreshToken, 2), status(409))
  assert.ok(requests[0].init.body.get('code_verifier'))
  assert.equal((await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })).refreshToken, 'untouched-calendar')
  assert.equal((await db.aventure.findUnique({ where: { slug: 'test' } })).estPublie, true)
})
test('refus Google ou permissions manquantes : la connexion existante est conservée', async () => {
  await authorize(); await associate()
  const previous = await db.guideBusinessConnection.findUnique({ where: { guideId: 1 } })
  await connect(event()); assert.match(await callback(event({}, { state: cookies.google_business_state, error: 'access_denied' })), /business=refused/)
  tokens.scope = 'openid'; assert.match(await authorize(), /business=permissions/)
  assert.deepEqual(await db.guideBusinessConnection.findUnique({ where: { guideId: 1 } }), previous)
})
test('pagination des comptes et fiches, sélection vérifiée sur Google et aucune donnée privée renvoyée', async () => {
  await authorize()
  const listed = await read(event())
  assert.equal(listed.locations.length, 3)
  await associate()
  const selected = await read(event())
  assert.equal(selected.selected.locationName, 'locations/200')
  assert.equal(selected.selected.locationTitle, 'Fiche 200')
  assert.equal(selected.connectionError, null)
  for (const forbidden of ['refresh-secret', 'access-secret', 'refreshToken', 'accessToken', 'oauthClientId']) assert.equal(JSON.stringify(selected).includes(forbidden), false)
  assert.ok(requests.some(r => r.url.pathname === '/v4/accounts/20/locations/200/reviews'))
})
test('les identifiants forgés et les fiches non gérées sont refusés sans modifier la sélection', async () => {
  await authorize()
  await assert.rejects(() => save(event({ accountName: 'accounts/20', locationName: 'locations/../100' })), status(422))
  await assert.rejects(() => save(event({ accountName: 'accounts/10', locationName: 'locations/200' })), status(403))
  assert.equal((await db.guideBusinessConnection.findUnique({ where: { guideId: 1 } })).locationName, null)
  user = { id: 2, role: 'GUIDE' }
  await assert.rejects(() => associate(), status(409))
})
test('les trois derniers avis incluent ceux sans commentaire, avec un total global et les liens officiels', async () => {
  await authorize(); await associate(); requests = []
  const result = await business.getGuideBusinessSummary(1)
  assert.equal(result.source, 'business-profile'); assert.equal(result.rating, 4.7); assert.equal(result.reviewCount, 19)
  assert.equal(result.reviews.length, 3); assert.equal(result.reviews[0].text, ''); assert.equal(result.reviews[0].rating, 4)
  assert.equal(result.reviews[1].publishedAt, '2026-12-09T10:00:00Z')
  assert.equal(result.url, 'https://www.google.com/maps?cid=200'); assert.equal(new URL(result.writeReviewUrl).searchParams.get('placeid'), 'ChIJ200')
  await business.getGuideBusinessSummary(1); assert.equal(requests.length, 1)
  const publicData = await publicProfile(event())
  assert.equal(publicData.moniteur.googleBusiness.source, 'business-profile')
  assert.equal(publicData.moniteur.googleBusinessUrl, result.url)
  assert.equal(JSON.stringify(publicData).includes('refreshToken'), false)
  assert.equal(JSON.stringify(publicData).includes('accounts/20'), false)
})
test('panne ou fiche non validée : erreur dans l’espace moniteur et liens seuls sur le profil public', async () => {
  await authorize(); await associate(); fail = 'reviews'; business.clearBusinessSummary(1)
  assert.ok((await read(event())).connectionError)
  await assert.rejects(() => save(event({ accountName: 'accounts/10', locationName: 'locations/100' })), status(503))
  assert.equal((await db.guideBusinessConnection.findUnique({ where: { guideId: 1 } })).locationName, 'locations/200')
  const result = await business.getGuideBusinessSummary(1)
  assert.equal(result.source, 'business-profile'); assert.equal(result.rating, null); assert.deepEqual(result.reviews, []); assert.ok(result.writeReviewUrl)
})
test('rafraîchissement du jeton et accès révoqué : pas de secret dans les réponses ou logs', async () => {
  await authorize()
  await db.guideBusinessConnection.update({ where: { guideId: 1 }, data: { accessTokenExpiresAt: new Date(0) } })
  await read(event()); assert.equal(requests.filter(r => r.url.hostname === 'oauth2.googleapis.com').length, 2)
  await db.guideBusinessConnection.update({ where: { guideId: 1 }, data: { accessTokenExpiresAt: new Date(0) } }); fail = 'refresh'
  assert.match((await read(event())).connectionError, /Reconnecte/)
  assert.equal(JSON.stringify(logs).includes('secret'), false)
})
test('reconnexion efface le choix précédent ; déconnexion limitée au moniteur, sans révoquer Agenda', async () => {
  await authorize(); await associate(); await authorize()
  assert.equal((await read(event())).selected, null)
  user = { id: 2, role: 'GUIDE' }; await authorize(); user = { id: 1, role: 'GUIDE' }
  requests = []; await disconnect(event())
  assert.equal(requests.length, 0)
  assert.equal(await db.guideBusinessConnection.count(), 1)
  assert.equal((await read(event())).connected, false)
  assert.equal(await business.getGuideBusinessSummary(1), null)
  assert.equal(await db.guideCalendarConnection.count(), 1)
})
test('une déconnexion pendant le renouvellement des jetons ne recrée aucune connexion', async () => {
  await authorize()
  await db.guideBusinessConnection.update({ where: { guideId: 1 }, data: { accessTokenExpiresAt: new Date(0) } })
  hook = async () => { await db.guideBusinessConnection.deleteMany({ where: { guideId: 1 } }) }
  await assert.rejects(() => business.guideBusinessClient(1), status(409))
  assert.equal(await db.guideBusinessConnection.count(), 0)
})
