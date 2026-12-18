import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { availabilitySchema, defaultAvailability, generateOutingSlots, zonedDateTime, overlaps, departureProgress, addLocalDays, localDate } from '../shared/utils/outing-availability'
import { outingCalendarMonthRange } from '../shared/utils/outing-calendar'
import { getAssociationMembershipOffer } from '../shared/constants/association-membership'

// SQLite jetable et Google simulé. Aucun message, événement ou changement sur le site réel.
const directory = mkdtempSync(join(tmpdir(), 'bdk-outings-'))
const originalFetch = globalThis.fetch
let db: any, calendar: any, booking: any, onDemand: any, cancel: any, remove: any, availability: any, catalog: any, guideProfile: any, saveDeparture: any, schedule: any, calendarCallback: any, guideRemoveBooking: any
let currentUser: any
let oauthTokens: any
let requests: { path: string; method: string; body: any }[]
let externalBusy: any[] = [], eventFails = false, googleFails = false
let calendarEvents: Map<string, Map<string, any>>
let day: string, start: string, end: string
const settings = { ...defaultAvailability, minNoticeHours: 24, horizonDays: 180, windows: Array.from({ length: 7 }, (_, i) => ({ weekday: i + 1, start: '08:00', end: '18:00' })) }
const event = (payload: any = {}, slug = 'falaise', params: any = {}) => ({ payload, context: { params: { slug, ...params } }, query: {} })
const status = (code: number) => (error: any) => error.statusCode === code
const oauthEvent = (query = {}) => ({ ...event(), cookieState: '1.test-state', query: { state: '1.test-state', code: 'test-code', ...query } })
const configureOAuth = () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  process.env.GOOGLE_CALENDAR_CLIENT_ID = 'test-client-id'
  process.env.GOOGLE_CALENDAR_CLIENT_SECRET = 'test-client-secret'
}
before(async () => {
  for (const key of ['VERCEL', 'VERCEL_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN']) delete process.env[key]
  process.env.DATABASE_URL = `file:${join(directory, 'test.db')}`
  process.env.NUXT_SESSION_PASSWORD = 'isolated-calendar-test-key-32-characters'
  const sqlite = new Database(join(directory, 'test.db'))
  const root = new URL('../prisma/migrations/', import.meta.url)
  for (const name of readdirSync(root).sort()) if (name !== 'migration_lock.toml') sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, root), 'utf8'))
  sqlite.close()
  Object.assign(globalThis, {
    defineEventHandler: (handler: any) => handler,
    getUserSession: async (event: any) => (event?.authUser || currentUser) ? { user: event?.authUser || currentUser } : null,
    readBody: async (event: any) => event.payload,
    setHeader: () => {}, getQuery: (event: any) => event.query || {},
    getCookie: (event: any) => event.cookieState,
    deleteCookie: () => {},
    sendRedirect: (_event: any, url: string) => url,
    useRuntimeConfig: () => ({ public: { publicUrl: 'http://localhost:3000' } }),
    createError: (options: any) => Object.assign(new Error(options.statusMessage), options),
  })
  db = await (await import('../server/utils/prisma')).prisma()
  calendar = await import('../server/utils/guide-calendar')
  booking = (await import('../server/api/bookings.post')).default
  onDemand = (await import('../server/api/aventures/[slug]/book-on-demand.post')).default
  availability = (await import('../server/api/aventures/[slug]/availability.get')).default
  cancel = (await import('../server/api/bookings/[id].delete')).default
  remove = (await import('../server/api/guides/aventures/[slug]/sessions/[sessionId].delete')).default
  catalog = (await import('../server/api/aventures.get')).default
  guideProfile = (await import('../server/api/moniteurs/[slug].get')).default
  saveDeparture = (await import('../server/utils/guide-departures')).saveGuideDeparture
  schedule = (await import('../server/utils/outing-offer')).assertOutingSchedule
  calendarCallback = (await import('../server/api/guides/calendar/callback.get')).default
  guideRemoveBooking = (await import('../server/api/guides/aventures/[slug]/bookings/[bookingId].delete')).default
  await db.user.createMany({ data: [
    { id: 1, email: 'guide@example.test', role: 'GUIDE', firstName: 'Alex', lastName: 'Guide', onboarded: true },
    { id: 5, email: 'other-guide@example.test', role: 'GUIDE', firstName: 'Autre', lastName: 'Guide', onboarded: true },
    ...[2, 3, 4].map(id => ({ id, email: `climber${id}@example.test`, role: 'CLIMBER', firstName: 'Sam', lastName: `Client${id}`, onboarded: true })),
  ] })
  await db.associationMembership.createMany({ data: [2,3,4].map(userId => ({ userId, membershipYear: getAssociationMembershipOffer().year, amountCents: 0, roleSnapshot: 'CLIMBER' })) })
})
beforeEach(async () => {
  await db.booking.deleteMany(); await db.aventureSession.deleteMany(); await db.aventure.deleteMany(); await db.guideCalendarConnection.deleteMany()
  requests = []; externalBusy = []; eventFails = false; googleFails = false
  calendarEvents = new Map()
  oauthTokens = { access_token: 'oauth-access', refresh_token: 'oauth-refresh', scope: calendar.calendarScopes.join(' '), expires_in: 3600 }
  day = addLocalDays(new Date().toISOString().slice(0, 10), 10)
  start = zonedDateTime(day, '08:00', 'Europe/Paris')!.toISOString()
  end = zonedDateTime(day, '18:00', 'Europe/Paris')!.toISOString()
  currentUser = { id: 2, role: 'CLIMBER', onboarded: true }
  await db.aventure.create({ data: { id: 1, slug: 'falaise', titre: 'Sortie falaise', guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMin: 2, placesMax: 2, prixParPersonne: 100, estPublie: true } })
  await db.guideCalendarConnection.create({ data: { guideId: 1, refreshToken: calendar.encryptCalendarToken('private-refresh'), accessToken: calendar.encryptCalendarToken('private-access'), accessTokenExpiresAt: new Date(Date.now() + 3600000), busyCalendarIds: ['primary'], availability: settings } })
  globalThis.fetch = async (url, input) => {
    const path = String(url); const method = input?.method || 'GET'
    if (path === 'https://oauth2.googleapis.com/token') {
      requests.push({ path, method, body: {} })
      return Response.json(oauthTokens)
    }
    const body = input?.body ? JSON.parse(String(input.body)) : undefined
    requests.push({ path, method, body })
    assert.ok(path.startsWith('https://www.googleapis.com/calendar/v3/'), 'aucun appel hors Google simulé')
    if (googleFails || (eventFails && method === 'POST' && path.includes('/events'))) return new Response('{}', { status: 503 })
    if (path.endsWith('/freeBusy')) return Response.json({ calendars: Object.fromEntries(body.items.map((item: any) => [item.id, { busy: [...externalBusy, ...[...(calendarEvents.get(item.id)?.values() || [])].filter(event => event.transparency !== 'transparent' && event.status !== 'cancelled').map(event => ({ start: event.start.dateTime, end: event.end.dateTime }))] }])) })
    const eventPath = /\/calendars\/([^/]+)\/events(?:\/([^?]+))?/.exec(path)
    if (eventPath) {
      const id = decodeURIComponent(eventPath[1]!)
      const events = calendarEvents.get(id) || new Map()
      calendarEvents.set(id, events)
      if (method === 'GET') return Response.json({ items: [...events.values(), ...externalBusy.map((busy, i) => ({ id: `personal-${i}`, start: { dateTime: busy.start }, end: { dateTime: busy.end } }))], timeZone: 'Europe/Paris' })
      if (method === 'POST') events.set(body.id, body)
      if (method === 'PATCH') events.set(eventPath[2]!, { ...events.get(eventPath[2]!), ...body, id: eventPath[2] })
      if (method === 'DELETE') { events.delete(eventPath[2]!); return new Response(null, { status: 204 }) }
    }
    return Response.json({ id: body?.id || 'mock-event' })
  }
})
after(async () => { globalThis.fetch = originalFetch; await db?.$disconnect(); rmSync(directory, { recursive: true, force: true }) })

test('réservation de groupe : prix et places correspondent au groupe, identité facultative visible seulement par son moniteur', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 4 } })
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 4, prixSpecifique: 125 } })
  const result = await booking(event({ sessionId: departure.id, participants: 3, groupMembers: [{}, { firstName: '  Léa  ', lastName: '  Martin ', level: ' Débutante, première sortie dehors ' }] }))
  assert.equal(result.booking.participants, 3)
  assert.equal(result.booking.montant, 375)
  assert.equal((await db.aventureSession.findUniqueOrThrow({ where: { id: departure.id } })).placesReservees, 3)
  const stored = await db.booking.findUniqueOrThrow({ where: { id: result.booking.id } })
  assert.deepEqual(stored.groupMembers, [{ firstName: '', lastName: '', level: '' }, { firstName: 'Léa', lastName: 'Martin', level: 'Débutante, première sortie dehors' }])
  const repeat = await booking(event({ sessionId: departure.id, participants: 1 }))
  assert.equal(repeat.already, true)
  assert.deepEqual(repeat.booking.groupMembers, stored.groupMembers)
  const guideApi = (await import('../server/api/guides/aventures/[slug]/bookings.get')).default
  currentUser = { id: 1, role: 'GUIDE' }
  const listing = await guideApi(event())
  assert.deepEqual(listing.bookings[0].groupMembers, [{ firstName: 'Léa', lastName: 'Martin', level: 'Débutante, première sortie dehors', participantNumber: 3 }])
  currentUser = { id: 5, role: 'GUIDE' }
  await assert.rejects(() => guideApi(event()), status(404))
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  await assert.rejects(() => guideApi(event()), status(403))
  const detailApi = (await import('../server/api/aventures/[slug].get')).default
  const detail = await detailApi(event())
  assert.equal(detail.aventure.sessions[0].prixSpecifique, 125)
  assert.equal(JSON.stringify(detail).includes('Débutante, première sortie dehors'), false)
  assert.equal(JSON.stringify(detail).includes('groupMembers'), false)
  assert.equal(await db.user.count(), 5, 'aucun compte créé pour les accompagnants')
})

test('les autres participants sont entièrement facultatifs, y compris si certains champs restent vides', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2 } })
  for (const members of [undefined, [{ firstName: '   ', lastName: '', level: '' }]]) {
    const result = await booking(event({ sessionId: departure.id, participants: 2, groupMembers: members }))
    assert.equal(result.booking.groupMembers, null)
    assert.equal(result.booking.montant, 200)
    await cancel(event({}, 'falaise', { id: String(result.booking.id) }))
    assert.equal((await db.aventureSession.findUniqueOrThrow({ where: { id: departure.id } })).placesReservees, 0)
  }
})

test('les données de groupe incohérentes sont refusées avant tout départ ou événement Google', async () => {
  const bundleApi = (await import('../server/api/aventures/[slug]/book-bundle.post')).default
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2 } })
  for (const group of [
    { participants: 1, groupMembers: [{ firstName: 'En trop' }] },
    { participants: 2, groupMembers: [{}, {}] },
    { participants: 2, groupMembers: [{ firstName: 'a'.repeat(81) }] },
    { participants: 2, groupMembers: [{ level: 'a'.repeat(301) }] },
    { participants: 2, groupMembers: [{ lastName: 123 }] },
    { participants: 2, groupMembers: 'invalid' },
  ]) {
    await assert.rejects(() => booking(event({ sessionId: departure.id, ...group })), status(422))
    await assert.rejects(() => onDemand(event({ start, ...group })), status(422))
    await assert.rejects(() => bundleApi(event(group)), status(422))
  }
  assert.equal(await db.booking.count(), 0)
  assert.equal(requests.length, 0)
})

test('à la demande : la création et les inscriptions au départ existant conservent les informations de chaque groupe', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 4 } })
  const first = await onDemand(event({ start, participants: 2, groupMembers: [{ firstName: 'Jo', level: '5c en tête' }] }))
  currentUser.id = 3
  const second = await onDemand(event({ start, participants: 2, groupMembers: [{ lastName: 'Durand' }] }))
  assert.equal(first.sessionId, second.sessionId)
  assert.equal(first.booking.montant, 200)
  assert.equal(second.booking.montant, 200)
  assert.equal(first.booking.groupMembers[0].firstName, 'Jo')
  assert.equal(second.booking.groupMembers[0].lastName, 'Durand')
  assert.equal((await db.aventureSession.findUniqueOrThrow({ where: { id: first.sessionId } })).placesReservees, 4)
  currentUser.id = 4
  await assert.rejects(() => booking(event({ sessionId: first.sessionId, participants: 1 })), status(409))
})

test('forfait : le groupe et ses informations sont inscrits sans choisir de première séance', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 4, offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 2, forfaitDebut: day, forfaitFin: addLocalDays(day, 30), prixParPersonne: 400 } })
  const api = (await import('../server/api/aventures/[slug]/book-bundle.post')).default
  const result = await api(event({ participants: 3, groupMembers: [{ firstName: 'Jo' }, { level: 'Débutant' }] }))
  assert.equal(result.booking.participants, 3)
  assert.equal(result.booking.montant, 1200)
  assert.equal(result.booking.groupMembers[1].level, 'Débutant')
  assert.equal((await db.aventureSession.findUniqueOrThrow({ where: { id: result.booking.sessionId } })).inscriptionForfait, true)
  assert.equal(requests.length, 0)
})

test('deux groupes concurrents ne peuvent pas dépasser les places disponibles', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 4 } })
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 4 } })
  const attempts = await Promise.allSettled([2, 3].map(id => booking({ ...event({ sessionId: departure.id, participants: 3, groupMembers: [{ firstName: `Groupe ${id}` }] }), authUser: { id, role: 'CLIMBER', onboarded: true } })))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((attempts.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.statusCode, 409)
  assert.equal((await db.aventureSession.findUniqueOrThrow({ where: { id: departure.id } })).placesReservees, 3)
  assert.equal(await db.booking.count(), 1)
})

test('profil public : sorties sans date et tous les départs publics, sans données privées de l’agenda', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', nombreSeances: 5, periodeJours: 90 } })
  await db.aventure.create({ data: { slug: 'sans-date', titre: 'Sortie sans date', guideId: 1, discipline: 'TRAD', lieuLabel: 'Presles', jours: 2, placesMax: 4, prixParPersonne: 300, estPublie: true } })
  await db.aventure.create({ data: { slug: 'non-publiee', titre: 'Privée', guideId: 1, discipline: 'TRAD', lieuLabel: 'Presles', jours: 2, placesMax: 4, prixParPersonne: 300, estPublie: false } })
  const sessionData = { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2 }
  const first = await db.aventureSession.create({ data: { ...sessionData, statut: 'OUVERT', placesReservees: 1, prixSpecifique: 120 } })
  const second = await db.aventureSession.create({ data: { ...sessionData, dateDebut: new Date(+new Date(start) + 86400000), dateFin: new Date(+new Date(end) + 86400000), statut: 'COMPLET', placesReservees: 2 } })
  await db.aventureSession.createMany({ data: [
    { ...sessionData, statut: 'BROUILLON' },
    { ...sessionData, statut: 'ANNULE' },
    { ...sessionData, statut: 'OUVERT', dateDebut: new Date(Date.now() - 86400000), dateFin: new Date(Date.now() - 3600000) },
  ] })
  const result = await guideProfile(event({}, 'alex-guide'))
  assert.equal(result.aventures.length, 2)
  const outing = result.aventures.find((outing: any) => outing.slug === 'falaise')
  assert.deepEqual(outing.sessions.map((session: any) => session.id), [first.id, second.id])
  assert.equal(outing.sessions[0].prixSpecifique, 120)
  assert.equal(outing.sessions[0].placesReservees, 1)
  assert.equal(outing.nextSession.dateDebut.toISOString(), start)
  assert.equal(outing.offreType, 'FORFAIT')
  assert.equal(outing.nombreSeances, 5)
  assert.equal(outing.periodeJours, 90)
  assert.equal(outing.placesMin, 2)
  assert.equal(outing.onDemandAvailable, true)
  const undated = result.aventures.find((outing: any) => outing.slug === 'sans-date')
  assert.equal(undated.onDemandAvailable, true)
  assert.deepEqual(undated.sessions, [])
  assert.equal(result.moniteur.stats.sessionsPlanifiees, 2)
  assert.equal(/refreshToken|accessToken|busyCalendarIds|availability/.test(JSON.stringify(result)), false)
  assert.equal(requests.length, 0)
})

test('profil public : les départs restent visibles sans plages réservables ou sans connexion Google', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, statut: 'OUVERT' } })
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, windows: [] } } })
  let result = await guideProfile(event({}, '1'))
  assert.equal(result.aventures[0].onDemandAvailable, false)
  assert.equal(result.aventures[0].sessions[0].id, departure.id)
  await db.guideCalendarConnection.deleteMany()
  result = await guideProfile(event({}, '1'))
  assert.equal(result.aventures[0].onDemandAvailable, false)
  assert.equal(result.aventures[0].sessions[0].id, departure.id)
})

test('catalogue et accueil : masquer les sorties sans départ et sans disponibilités, garder les départs programmés', async () => {
  const outing = (slug: string, extra = {}) => ({ slug, titre: slug, guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 2, prixParPersonne: 100, estPublie: true, ...extra })
  const scheduled = await db.aventure.create({ data: outing('scheduled') })
  const soldOut = await db.aventure.create({ data: outing('sold-out') })
  const cancelled = await db.aventure.create({ data: outing('cancelled') })
  const past = await db.aventure.create({ data: outing('past') })
  const draftSession = await db.aventure.create({ data: outing('draft-session') })
  await db.aventure.createMany({ data: [outing('unpublished', { estPublie: false }), outing('other-guide', { guideId: 5 })] })
  const session = { dateDebut: start, dateFin: end, placesTotales: 2 }
  await db.aventureSession.createMany({ data: [
    { ...session, aventureId: scheduled.id, statut: 'OUVERT' },
    { ...session, aventureId: soldOut.id, statut: 'COMPLET', placesReservees: 2, dateDebut: new Date(+new Date(start) + 86400000) },
    { ...session, aventureId: cancelled.id, statut: 'ANNULE' },
    { ...session, aventureId: draftSession.id, statut: 'BROUILLON' },
    { ...session, aventureId: past.id, statut: 'OUVERT', dateDebut: new Date(Date.now() - 86400000) },
  ] })
  let result = await catalog(event())
  assert.ok(result.aventures.some((a: any) => a.slug === 'falaise' && a.onDemandAvailable))
  assert.equal(result.aventures.some((a: any) => ['unpublished', 'other-guide'].includes(a.slug)), false)
  assert.equal(/"availability"|refreshToken|accessToken|busyCalendarIds/.test(JSON.stringify(result)), false)
  for (const availability of [defaultAvailability, { ...settings, timeZone: 'invalid' }, null]) {
    if (availability) await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability } })
    else await db.guideCalendarConnection.deleteMany()
    for (const query of [{}, { mode: 'home', limit: '12' }]) {
      result = await catalog({ ...event(), query })
      assert.deepEqual(result.aventures.map((a: any) => a.slug).sort(), ['scheduled', 'sold-out'])
      assert.ok(result.aventures.every((a: any) => a.onDemandAvailable === false))
    }
    assert.equal((await catalog({ ...event(), query: { mode: 'home', limit: '1' } })).aventures[0].slug, 'scheduled')
  }
  assert.equal(requests.length, 0)
})

test('première connexion Google Agenda : seules les sorties du moniteur repassent en non publié', async () => {
  configureOAuth()
  await db.guideCalendarConnection.deleteMany()
  await db.aventure.createMany({ data: [
    { slug: 'own-on-demand', titre: 'Sortie à la demande', guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 2, prixParPersonne: 100, estPublie: true },
    { slug: 'draft', titre: 'Brouillon', guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 2, prixParPersonne: 100, estPublie: false },
    { slug: 'other-guide', titre: 'Autre moniteur', guideId: 5, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 2, prixParPersonne: 100, estPublie: true },
  ] })
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1, statut: 'OUVERT' } })
  await db.booking.create({ data: { userId: 2, sessionId: departure.id, participants: 1, montant: 100 } })
  assert.equal(await calendarCallback(oauthEvent()), '/moniteurs/disponibilites?calendar=connected')
  assert.equal(await db.aventure.count({ where: { guideId: 1, estPublie: true } }), 0)
  assert.equal((await db.aventure.findUnique({ where: { slug: 'other-guide' } })).estPublie, true)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).statut, 'OUVERT')
  assert.equal(await db.booking.count(), 1)
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })
  assert.deepEqual(connection.availability, defaultAvailability)
  assert.notEqual(connection.refreshToken, oauthTokens.refresh_token)
})

test('reconnexion Google Agenda : les sorties repassent en non publié et les disponibilités sont conservées', async () => {
  configureOAuth()
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { calendarId: 'chosen-calendar', busyCalendarIds: ['busy-calendar'] } })
  assert.equal(await calendarCallback(oauthEvent()), '/moniteurs/disponibilites?calendar=connected')
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, false)
  const connection = await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })
  assert.deepEqual(connection.availability, settings)
  assert.equal(connection.calendarId, 'chosen-calendar')
  assert.deepEqual(connection.busyCalendarIds, ['busy-calendar'])
  assert.equal(connection.accessToken, null)
})

test('refus, mauvais état OAuth ou autorisations incomplètes : aucune dépublication', async () => {
  configureOAuth()
  const previous = await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })
  assert.equal(await calendarCallback(oauthEvent({ error: 'access_denied' })), '/moniteurs/disponibilites?calendar=refused')
  await assert.rejects(() => calendarCallback(oauthEvent({ state: 'bad-state' })), status(400))
  await assert.rejects(() => calendarCallback({ ...oauthEvent({ state: '5.test-state' }), cookieState: '5.test-state' }), status(403))
  oauthTokens.scope = ''
  await assert.rejects(() => calendarCallback(oauthEvent()), status(422))
  oauthTokens.scope = calendar.calendarScopes.join(' ')
  delete oauthTokens.refresh_token
  await assert.rejects(() => calendarCallback(oauthEvent()), status(422))
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, true)
  assert.equal((await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })).refreshToken, previous.refreshToken)
})

test('si la dépublication échoue, la transaction annule aussi la connexion Google Agenda', async () => {
  configureOAuth()
  await db.guideCalendarConnection.deleteMany()
  await db.$executeRawUnsafe("CREATE TRIGGER reject_test_unpublish BEFORE UPDATE OF estPublie ON Aventure WHEN NEW.guideId = 1 BEGIN SELECT RAISE(ABORT, 'simulated failure'); END")
  try {
    await assert.rejects(() => calendarCallback(oauthEvent()))
    assert.equal(await db.guideCalendarConnection.count(), 0)
    assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, true)
  } finally { await db.$executeRawUnsafe('DROP TRIGGER reject_test_unpublish') }
})

test('plages explicites, saison, préavis et changement d’heure', () => {
  assert.deepEqual(generateOutingSlots(defaultAvailability, 1, day, day), [])
  assert.equal(availabilitySchema.safeParse({ ...settings, windows: [{ weekday: 1, start: '18:00', end: '08:00' }] }).success, false)
  assert.equal(availabilitySchema.safeParse({ ...settings, windows: [{ weekday: 1, start: '08:00', end: '18:00', from: '2027-02-31' }] }).success, false)
  assert.equal(availabilitySchema.parse({ ...settings, windows: [{ weekday: 1, start: '08:00', end: '18:00', from: '' }] }).windows[0].from, null)
  assert.equal(zonedDateTime('2027-03-28', '02:30', 'Europe/Paris'), null)
  assert.equal(zonedDateTime('2027-03-28', '08:00', 'Europe/Paris')?.toISOString(), '2027-03-28T06:00:00.000Z')
  assert.equal(generateOutingSlots(settings, 0.5, day, day).length, 2)
  assert.equal(generateOutingSlots({ ...settings, minNoticeHours: 24 * 11 }, 1, day, day).length, 0)
  assert.equal(generateOutingSlots({ ...settings, windows: settings.windows.map(window => ({ ...window, until: addLocalDays(day, -1) })) }, 1, day, day).length, 0)
  assert.equal(overlaps(start, end, end, new Date(+new Date(end) + 3600000)), false)
  assert.equal(departureProgress(1, 3), 'Encore 2 inscrits pour confirmer le départ')
})

test('un créneau ouvre immédiatement un départ public, seconde inscription et autre date possibles', async () => {
  const result = await onDemand(event({ start }))
  assert.equal(result.booking.statut, 'CONFIRMEE'); assert.equal(result.booking.montant, 100)
  const session = await db.aventureSession.findUnique({ where: { id: result.sessionId } })
  assert.equal(session.creeALaDemande, true); assert.equal(session.placesReservees, 1); assert.equal(session.statut, 'OUVERT')
  const inserted = requests.find(request => request.method === 'POST' && request.path.includes('/events'))!
  assert.match(inserted.body.id, /^[0-9a-v]{5,1024}$/)
  assert.equal(inserted.body.start.dateTime, start); assert.equal(inserted.body.visibility, 'private')
  assert.equal(JSON.stringify(inserted.body).includes('climber2'), false)
  const publicResult = await catalog(event())
  assert.equal(publicResult.aventures[0].nextSession.id, result.sessionId)
  currentUser.id = 3
  const joined = await onDemand(event({ start }))
  assert.equal(joined.sessionId, result.sessionId)
  assert.equal(requests.filter(request => request.method === 'POST' && request.path.includes('/events')).length, 1)
  currentUser.id = 4
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal((await db.aventureSession.findUnique({ where: { id: result.sessionId } })).placesReservees, 2)
  const slots = await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, addLocalDays(day, 1))
  assert.equal(slots.some((slot: any) => slot.start === start), false)
  assert.equal(slots.length, 1)
})

test('double clic idempotent et réservation programmée sans validation du moniteur', async () => {
  const first = await onDemand(event({ start }))
  assert.equal((await onDemand(event({ start }))).already, true)
  assert.equal((await booking(event({ sessionId: first.sessionId }))).already, true)
  assert.equal(await db.booking.count(), 1)
  currentUser.id = 3
  const second = await booking(event({ sessionId: first.sessionId }))
  assert.equal(second.booking.statut, 'CONFIRMEE')
  currentUser.id = 4
  await assert.rejects(() => booking(event({ sessionId: first.sessionId })), status(409))
})

test('concurrence sur une place : aucune sur-réservation', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 1, placesMin: 1 } })
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 1, statut: 'OUVERT' } })
  const { reserveDeparture } = await import('../server/utils/outing-bookings')
  const attempts = await Promise.allSettled([2,3].map(id => db.$transaction((tx: any) => reserveDeparture(tx, departure.id, id))))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(await db.booking.count({ where: { sessionId: departure.id } }), 1)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 1)
})

test('agenda occupé ou indisponible : refus sans créer de départ', async () => {
  externalBusy = [{ start, end }]
  await assert.rejects(() => onDemand(event({ start })), status(409))
  externalBusy = []; googleFails = true
  await assert.rejects(() => onDemand(event({ start })), status(503))
  assert.equal(await db.aventureSession.count(), 0); assert.equal(await db.booking.count(), 0)
})

test('seuls les agendas cochés bloquent les disponibilités ; l’agenda de destination reste utilisé pour écrire les départs', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { jours: 2 } })
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { calendarId: 'personal', busyCalendarIds: ['work'] } })
  const original = globalThis.fetch
  const queried: string[][] = []
  globalThis.fetch = async (url, input) => {
    if (!String(url).endsWith('/freeBusy')) return original(url, input)
    const body = JSON.parse(String(input?.body))
    queried.push(body.items.map((item: any) => item.id))
    return Response.json({ calendars: Object.fromEntries(body.items.map((item: any) => [item.id, { busy: item.id === 'personal' ? [{ start, end }] : [] }])) })
  }
  const query = { ...event(), query: { from: day, to: day } }
  assert.equal((await availability(query)).slots[0]?.start, start)
  assert.deepEqual(queried[0], ['work'])

  // Le moniteur peut inclure son agenda personnel en le cochant explicitement.
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { busyCalendarIds: ['work', 'personal'] } })
  assert.deepEqual((await availability(query)).slots, [])
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(await db.aventureSession.count(), 0)

  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { busyCalendarIds: ['work'] } })
  const result = await onDemand(event({ start }))
  assert.ok(result.sessionId)
  assert.equal(requests.some(request => request.method === 'POST' && request.path.includes('/calendars/personal/events')), true)
  // Le départ n'a pas encore son minimum d'inscrits : le lendemain reste disponible.
  const nextDay = addLocalDays(day, 1)
  assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 2 }, nextDay, nextDay)).length, 1)
  currentUser.id = 3
  await booking(event({ sessionId: result.sessionId }))
  // Une fois confirmé, il bloque les dates même si son agenda de destination n'est pas coché.
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 2 }, nextDay, nextDay), [])
})

test('sans agenda sélectionné, le calcul échoue sans consulter un agenda non choisi', async () => {
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { busyCalendarIds: [] } })
  await assert.rejects(() => calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), status(503))
  assert.equal(requests.length, 0)
})

test('un départ ne bloque qu’au minimum d’inscrits ; annulation et suppression moniteur libèrent automatiquement les dates', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 4 } })
  const first = await onDemand(event({ start }))
  const query = { ...event(), query: { from: day, to: day } }
  const departure = await db.aventureSession.findUniqueOrThrow({ where: { id: first.sessionId } })
  assert.equal(calendarEvents.get('primary')!.get(departure.googleEventId).transparency, 'opaque')
  assert.equal((await availability(query)).slots.length, 1)
  assert.ok(requests.some(request => request.method === 'GET' && request.path.includes('/events?')))
  currentUser.id = 3
  const second = await booking(event({ sessionId: first.sessionId }))
  assert.deepEqual((await availability(query)).slots, [])
  // Le seuil dépend du minimum de la sortie, sans attendre qu'elle soit complète.
  await db.aventure.update({ where: { id: 1 }, data: { placesMin: 3 } })
  assert.equal((await availability(query)).slots.length, 1)
  await db.aventure.update({ where: { id: 1 }, data: { placesMin: 2 } })
  assert.deepEqual((await availability(query)).slots, [])
  await cancel(event({}, 'falaise', { id: String(second.booking.id) }))
  assert.equal((await availability(query)).slots.length, 1)
  currentUser.id = 4
  await booking(event({ sessionId: first.sessionId }))
  assert.deepEqual((await availability(query)).slots, [])
  currentUser = { id: 1, role: 'GUIDE' }
  await guideRemoveBooking(event({}, 'falaise', { bookingId: String(first.booking.id) }))
  assert.equal((await availability(query)).slots.length, 1)
  assert.ok(calendarEvents.get('primary')!.has(departure.googleEventId), 'aucune suppression de l’événement Google n’est nécessaire')
})

test('un rendez-vous personnel superposé à un départ non confirmé reste bloquant', async () => {
  await onDemand(event({ start }))
  const alternative = await db.aventure.create({ data: { slug: 'trad', titre: 'Trad', guideId: 1, discipline: 'TRAD', lieuLabel: 'Presles', jours: 1, placesMin: 1, placesMax: 4, prixParPersonne: 150, estPublie: true } })
  const query = { ...event({}, 'trad'), query: { from: day, to: day } }
  externalBusy = [{ start, end }]
  assert.deepEqual((await availability(query)).slots, [])
  currentUser.id = 3
  await assert.rejects(() => onDemand(event({ start }, 'trad')), status(409))
  assert.equal(await db.aventureSession.count({ where: { aventureId: alternative.id } }), 0)
  externalBusy = []
  assert.equal((await availability(query)).slots.length, 1)
  const booked = await onDemand(event({ start }, 'trad'))
  assert.notEqual(booked.sessionId, (await db.aventureSession.findFirst({ where: { aventureId: 1 } })).id)
  assert.deepEqual((await availability(query)).slots, [], 'la sortie avec un minimum de un inscrit est immédiatement confirmée')
})

test('un départ annulé ou brouillon ne bloque pas, même avec des inscrits ; un départ complet confirmé bloque', async () => {
  const data = { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 2 }
  await db.aventureSession.createMany({ data: [{ ...data, statut: 'ANNULE' }, { ...data, statut: 'BROUILLON' }] })
  assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day)).length, 1)
  await db.aventureSession.create({ data: { ...data, statut: 'COMPLET' } })
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
})

test('les alias primary et l’adresse du calendrier désignent le même événement non confirmé', async () => {
  const transport = globalThis.fetch
  const accountId = 'guide-calendar@example.test'
  globalThis.fetch = async (url, input) => {
    if (String(url).endsWith('/calendarList/primary')) return Response.json({ id: accountId })
    return transport(url, input)
  }
  for (const [stored, selected] of [['primary', accountId], [accountId, 'primary']]) {
    await db.aventureSession.deleteMany()
    calendarEvents.clear()
    await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1, googleCalendarId: stored, googleEventId: 'pending-event' } })
    const pending = { id: 'pending-event', transparency: 'opaque', start: { dateTime: start }, end: { dateTime: end } }
    calendarEvents.set(selected!, new Map([['pending-event', pending]]))
    await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { busyCalendarIds: [selected!] } })
    assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day)).length, 1)
    externalBusy = [{ start, end }]
    assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
    externalBusy = []
  }
})

test('la lecture des événements ignore seulement le départ attendu et suit les pages, les journées entières et le fuseau local', async () => {
  const first = await onDemand(event({ start }))
  const departure = await db.aventureSession.findUniqueOrThrow({ where: { id: first.sessionId } })
  const transport = globalThis.fetch
  let blocking: any = { id: 'holiday', start: { date: day }, end: { date: addLocalDays(day, 1) } }
  let pages = 0
  globalThis.fetch = async (url, input) => {
    const parsed = new URL(String(url))
    if (!parsed.pathname.endsWith('/events') || input?.method !== 'GET') return transport(url, input)
    pages++
    assert.equal(parsed.searchParams.get('singleEvents'), 'true')
    if (parsed.searchParams.get('pageToken')) return Response.json({ items: blocking ? [blocking] : [], timeZone: 'Europe/Paris' })
    return Response.json({ items: [
      { id: departure.googleEventId }, // Seul cet identifiant correspond au départ non confirmé.
      { id: 'transparent', transparency: 'transparent' },
      { id: 'cancelled', status: 'cancelled' },
      { id: 'declined', attendees: [{ self: true, responseStatus: 'declined' }] },
    ], nextPageToken: 'next-page', timeZone: 'Europe/Paris' })
  }
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
  assert.equal(pages, 2)
  blocking = { id: 'appointment', start: { dateTime: `${day}T08:30:00`, timeZone: 'Europe/Paris' }, end: { dateTime: `${day}T09:00:00`, timeZone: 'Europe/Paris' } }
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
  blocking = null
  assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day)).length, 1)
})

test('une lecture Google incomplète ou refusée ne laisse jamais un créneau disponible par défaut', async () => {
  await onDemand(event({ start }))
  const transport = globalThis.fetch
  let response: any
  let refused = false
  globalThis.fetch = async (url, input) => String(url).includes('/events?') && input?.method === 'GET'
    ? Response.json(response, { status: refused ? 403 : 200 }) : transport(url, input)
  for (response of [
    {}, { items: [], accessRole: 'freeBusyReader' },
    { items: [{ id: 'unknown', start: { dateTime: start } }] },
    { items: [], nextPageToken: 'repeated-page' },
  ]) await assert.rejects(() => calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), status(503))
  refused = true; response = { error: { code: 403 } }
  await assert.rejects(() => calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), status(503))
  assert.equal(await db.booking.count(), 1)
})

test('deux départs concurrents peuvent attendre des inscrits mais un seul peut être confirmé sur le même créneau', async () => {
  const first = await onDemand(event({ start }))
  const alternative = await db.aventure.create({ data: { slug: 'trad', titre: 'Trad', guideId: 1, discipline: 'TRAD', lieuLabel: 'Presles', jours: 1, placesMin: 2, placesMax: 4, prixParPersonne: 150, estPublie: true } })
  currentUser.id = 3
  const second = await onDemand(event({ start }, 'trad'))
  assert.notEqual(first.sessionId, second.sessionId)
  const results = await Promise.allSettled([
    booking({ ...event({ sessionId: first.sessionId }), authUser: { id: 3, role: 'CLIMBER', onboarded: true } }),
    booking({ ...event({ sessionId: second.sessionId }), authUser: { id: 4, role: 'CLIMBER', onboarded: true } }),
  ])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.statusCode, 409)
  const departures = await db.aventureSession.findMany({ where: { aventureId: { in: [1, alternative.id] } } })
  assert.equal(departures.filter((departure: any) => departure.placesReservees >= 2).length, 1)
  assert.equal(await db.booking.count(), 3)
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
})

test('deux nouvelles réservations simultanées ne peuvent pas confirmer deux sorties superposées', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMin: 1 } })
  await db.aventure.create({ data: { slug: 'trad', titre: 'Trad', guideId: 1, discipline: 'TRAD', lieuLabel: 'Presles', jours: 1, placesMin: 1, placesMax: 4, prixParPersonne: 150, estPublie: true } })
  const transport = globalThis.fetch
  let inserted = 0
  let release!: () => void
  const simultaneous = new Promise<void>(resolve => { release = resolve })
  globalThis.fetch = async (url, input) => {
    if (String(url).includes('/events') && input?.method === 'POST') {
      if (++inserted === 2) release()
      await simultaneous
    }
    return transport(url, input)
  }
  const results = await Promise.allSettled(['falaise', 'trad'].map((slug, index) => onDemand({
    ...event({ start }, slug), authUser: { id: index + 2, role: 'CLIMBER', onboarded: true },
  })))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.statusCode, 409)
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(await db.booking.count(), 1)
  assert.equal(calendarEvents.get('primary')!.size, 1, 'l’événement du départ refusé a été supprimé')
})

test('échec de création Google : transaction annulée et tentative de nettoyage', async () => {
  eventFails = true
  await assert.rejects(() => onDemand(event({ start })), status(503))
  assert.equal(await db.aventureSession.count(), 0); assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'DELETE'), true)
})

test('forfait : prix global, période définie, seule la première séance bloque l’agenda', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', nombreSeances: 5, periodeJours: 90, prixParPersonne: 600 } })
  const result = await onDemand(event({ start }))
  assert.equal(result.booking.montant, 600)
  currentUser.id = 3
  await booking(event({ sessionId: result.sessionId }))
  const departure = await db.aventureSession.findUnique({ where: { id: result.sessionId } })
  assert.equal(departure.premiereSeanceFin.toISOString(), end)
  assert.equal(+departure.dateFin - +departure.dateDebut, 89 * 86400000)
  assert.equal(requests.find(request => request.path.includes('/events') && request.method === 'POST')!.body.end.dateTime, end)
  assert.deepEqual(await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day), [])
  assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, addLocalDays(day, 1), addLocalDays(day, 1))).length, 1)
})

test('dernière annulation conserve le départ ; suppression explicite libère Google sans dépublier', async () => {
  const result = await onDemand(event({ start }))
  await cancel(event({}, 'falaise', { id: String(result.booking.id) }))
  await cancel(event({}, 'falaise', { id: String(result.booking.id) }))
  const kept = await db.aventureSession.findUnique({ where: { id: result.sessionId } })
  assert.equal(kept.statut, 'OUVERT'); assert.equal(kept.placesReservees, 0); assert.ok(kept.googleEventId)
  assert.equal(requests.some(request => request.method === 'DELETE'), false)
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await remove(event({}, 'falaise', { sessionId: String(result.sessionId) }))
  assert.equal((await db.aventureSession.findUnique({ where: { id: result.sessionId } })).statut, 'ANNULE')
  assert.equal(await db.booking.count(), 1)
  const outing = (await catalog(event())).aventures[0]
  assert.equal(outing.estPublie, true); assert.equal(outing.nextSession, null)
  assert.equal(requests.some(request => request.method === 'DELETE'), true)
})

test('suppression moniteur : les participants restants sont recalculés sans compter les réservations annulées', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 5 } })
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 5, placesReservees: 3, statut: 'OUVERT' } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 2, montant: 200, statut: 'CONFIRMEE' } })
  await db.booking.createMany({ data: [
    { sessionId: departure.id, userId: 3, participants: 1, montant: 100, statut: 'CONFIRMEE' },
    { sessionId: departure.id, userId: 4, participants: 2, montant: 200, statut: 'ANNULEE' },
  ] })
  currentUser = { id: 1, role: 'GUIDE' }
  const result = await guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) }))
  assert.equal(result.deleted, true)
  assert.equal(result.placesReservees, 1)
  assert.equal(await db.booking.findUnique({ where: { id: target.id } }), null)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 1)
  assert.equal(await db.booking.count(), 2)
  assert.equal(requests.length, 0)
})

test('suppression moniteur : un départ complet futur redevient réservable après libération des places', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 2, statut: 'COMPLET' } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 1, montant: 100, statut: 'CONFIRMEE' } })
  await db.booking.create({ data: { sessionId: departure.id, userId: 3, participants: 1, montant: 100, statut: 'CONFIRMEE' } })
  currentUser = { id: 1, role: 'GUIDE' }
  await guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) }))
  const updated = await db.aventureSession.findUnique({ where: { id: departure.id } })
  assert.equal(updated.statut, 'OUVERT'); assert.equal(updated.placesReservees, 1)
  currentUser = { id: 4, role: 'CLIMBER', onboarded: true }
  assert.equal((await booking(event({ sessionId: departure.id }))).booking.statut, 'CONFIRMEE')
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 2)
})

test('suppression moniteur : la dernière réservation disparaît mais le départ et son événement Google sont conservés', async () => {
  const result = await onDemand(event({ start }))
  const previousRequests = requests.length
  googleFails = true
  currentUser = { id: 1, role: 'GUIDE' }
  await guideRemoveBooking(event({}, 'falaise', { bookingId: String(result.booking.id) }))
  const kept = await db.aventureSession.findUnique({ where: { id: result.sessionId } })
  assert.equal(await db.booking.count(), 0)
  assert.equal(kept.statut, 'OUVERT'); assert.equal(kept.placesReservees, 0); assert.ok(kept.googleEventId)
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, true)
  assert.equal(requests.length, previousRequests)
})

test('suppression moniteur : authentification, propriété de la sortie et identifiant sont contrôlés', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1 } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 1, montant: 100 } })
  const request = event({}, 'falaise', { bookingId: String(target.id) })
  currentUser = null; await assert.rejects(() => guideRemoveBooking(request), status(401))
  currentUser = { id: 2, role: 'CLIMBER' }; await assert.rejects(() => guideRemoveBooking(request), status(403))
  currentUser = { id: 5, role: 'GUIDE', isAdmin: true }; await assert.rejects(() => guideRemoveBooking(request), status(404))
  currentUser = { id: 1, role: 'GUIDE' }
  await assert.rejects(() => guideRemoveBooking(event({}, 'other-outing', { bookingId: String(target.id) })), status(404))
  await assert.rejects(() => guideRemoveBooking(event({}, 'falaise', { bookingId: '999999' })), status(404))
  for (const id of ['0', '-1', '1.5', 'invalid', '9007199254740992']) {
    await assert.rejects(() => guideRemoveBooking(event({}, 'falaise', { bookingId: id })), status(400))
  }
  assert.equal(await db.booking.count(), 1)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 1)
})

test('suppression moniteur : retirer une réservation annulée ne libère pas deux fois les places et ne rouvre pas un départ supprimé', async () => {
  for (const statut of ['OUVERT', 'ANNULE', 'BROUILLON']) {
    const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1, statut } })
    const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 2, montant: 200, statut: 'ANNULEE' } })
    await db.booking.create({ data: { sessionId: departure.id, userId: 3, participants: 1, montant: 100 } })
    currentUser = { id: 1, role: 'GUIDE' }
    await guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) }))
    const updated = await db.aventureSession.findUnique({ where: { id: departure.id } })
    assert.equal(updated.placesReservees, 1); assert.equal(updated.statut, statut)
  }
})

test('suppression moniteur : deux suppressions simultanées d’une même réservation ne décomptent les places qu’une fois', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1 } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 1, montant: 100 } })
  currentUser = { id: 1, role: 'GUIDE' }
  const results = await Promise.allSettled([1, 2].map(() => guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) }))))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult
  assert.equal(rejected.reason.statusCode, 404)
  assert.equal(await db.booking.count(), 0)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 0)
})

test('suppression moniteur et nouvelle inscription simultanées conservent un décompte cohérent', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1 } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 1, montant: 100 } })
  currentUser = { id: 1, role: 'GUIDE' }
  const results = await Promise.all([
    guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) })),
    booking({ ...event({ sessionId: departure.id }), authUser: { id: 3, role: 'CLIMBER', onboarded: true } }),
  ])
  assert.equal(results[0].deleted, true)
  assert.equal(results[1].booking.userId, 3)
  assert.equal(await db.booking.count(), 1)
  assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 1)
})

test('suppression moniteur : un échec du recalcul conserve la réservation et les places initiales', async () => {
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, placesReservees: 1 } })
  const target = await db.booking.create({ data: { sessionId: departure.id, userId: 2, participants: 1, montant: 100 } })
  currentUser = { id: 1, role: 'GUIDE' }
  await db.$executeRawUnsafe("CREATE TRIGGER reject_test_booking_recount BEFORE UPDATE OF placesReservees ON AventureSession BEGIN SELECT RAISE(ABORT, 'simulated failure'); END")
  try {
    await assert.rejects(() => guideRemoveBooking(event({}, 'falaise', { bookingId: String(target.id) })))
    assert.ok(await db.booking.findUnique({ where: { id: target.id } }))
    assert.equal((await db.aventureSession.findUnique({ where: { id: departure.id } })).placesReservees, 1)
  } finally { await db.$executeRawUnsafe('DROP TRIGGER reject_test_booking_recount') }
})

test('une réservation active interdit la suppression ; déplacements synchronisés dans Google', async () => {
  const result = await onDemand(event({ start }))
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await assert.rejects(() => remove(event({}, 'falaise', { sessionId: String(result.sessionId) })), status(409))
  const moved = await saveDeparture(1, 'falaise', addLocalDays(day, 2), 'AM', result.sessionId)
  const patch = requests.find(request => request.method === 'PATCH')!
  assert.equal(patch.body.start.dateTime, moved.session.dateDebut.toISOString())
  assert.equal(moved.session.placesReservees, 1)
})

test('authentification, inscription complète, publication et créneau exact sont imposés', async () => {
  currentUser = null; await assert.rejects(() => onDemand(event({ start })), status(401))
  currentUser = { id: 1, role: 'GUIDE' }; await assert.rejects(() => onDemand(event({ start })), status(403))
  currentUser = { id: 2, role: 'CLIMBER' }
  await assert.rejects(() => onDemand(event({ start: new Date(+new Date(start) + 1800000).toISOString() })), status(409))
  await db.user.update({ where: { id: 2 }, data: { onboarded: false } })
  await assert.rejects(() => onDemand(event({ start })), status(428))
  await db.user.update({ where: { id: 2 }, data: { onboarded: true } })
  await db.aventure.update({ where: { id: 1 }, data: { estPublie: false } })
  await assert.rejects(() => onDemand(event({ start })), status(404))
})

test('sans départ futur, publication exige agenda connecté et plages explicites', async () => {
  await schedule(db, 1, [])
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: defaultAvailability } })
  const missingWindows = (error: any) => error.statusCode === 422 && error.message.includes('Ton Google Agenda est connecté, mais aucune plage réservable')
  await assert.rejects(() => schedule(db, 1, []), missingWindows)
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: {
    ...defaultAvailability,
    blockedWindows: [{ weekday: null, allDay: true, start: '08:00', end: '18:00', from: day, until: addLocalDays(day, 7) }],
  } } })
  await assert.rejects(() => schedule(db, 1, []), missingWindows)
  await schedule(db, 1, [{ dateDebut: new Date(start), statut: 'OUVERT' }])
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, timeZone: 'invalid' } } })
  await assert.rejects(() => schedule(db, 1, []), (error: any) => error.statusCode === 422 && error.message.startsWith('Vérifie puis enregistre'))
  await db.guideCalendarConnection.deleteMany()
  const response = await availability({ ...event(), query: { from: day, to: day } })
  assert.deepEqual(response.slots, []); assert.ok(response.unavailableReason)
  await assert.rejects(() => schedule(db, 1, []), (error: any) => error.statusCode === 422 && error.message.includes('connecte ton Google Agenda'))
})

test('la configuration moniteur ne révèle aucun token et exige un compte moniteur', async () => {
  const api = (await import('../server/api/guides/calendar/index.get')).default as any
  await assert.rejects(() => api(event()), status(403))
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const result = await api(event())
  const text = JSON.stringify(result)
  assert.equal(result.connected, true)
  assert.equal(text.includes('refreshToken'), false)
  assert.equal(text.includes('accessToken'), false)
  assert.equal(text.includes('private-refresh'), false)
  assert.notEqual((await db.guideCalendarConnection.findUnique({ where: { guideId: 1 } })).refreshToken, 'private-refresh')
})

test('les anciens départs SQLite confirmés bloquent exactement leur séance', async () => {
  await db.$executeRawUnsafe(`INSERT INTO AventureSession (aventureId,dateDebut,dateFin,statut,placesTotales,placesReservees,createdAt,updatedAt) VALUES (1,?,?, 'OUVERT',2,2,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`, start, end)
  assert.equal((await calendar.availableOutingSlots({ guideId: 1, jours: 1 }, day, day)).length, 0)
  await assert.rejects(() => saveDeparture(1, 'falaise', day, 'AM'), status(409))
})

test('le filtre de dates inclut les sorties à la demande disponibles et exclut les agendas occupés', async () => {
  const api = (await import('../server/api/aventures/availability-search.post')).default as any
  const query = event({ ids: [1], from: day, to: day })
  assert.deepEqual((await api(query)).availableIds, [1])
  externalBusy = [{ start, end }]
  assert.deepEqual((await api(query)).availableIds, [])
  googleFails = true
  const failed = await api(query)
  assert.deepEqual(failed.availableIds, []); assert.equal(failed.unavailableCount, 1)
})

test('réservation privée déterminée par une seule place et absence de départ après son début', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { placesMax: 1, placesMin: 1 } })
  const result = await onDemand(event({ start }))
  currentUser.id = 3
  await assert.rejects(() => onDemand(event({ start })), status(409))
  await db.aventureSession.update({ where: { id: result.sessionId }, data: { dateDebut: new Date(Date.now() - 60000) } })
  await assert.rejects(() => booking(event({ sessionId: result.sessionId })), status(409))
})


test('deux premières demandes simultanées rejoignent un seul départ et nettoient le doublon Google', async () => {
  const transport = globalThis.fetch
  let posts = 0
  let release!: () => void
  const bothInserted = new Promise<void>(resolve => { release = resolve })
  globalThis.fetch = async (url, input) => {
    if (String(url).includes('/events') && input?.method === 'POST') {
      posts++
      if (posts === 2) release()
      await bothInserted
    }
    return transport(url, input)
  }
  const results = await Promise.all([2,3].map(id => onDemand({ ...event({ start }), authUser: { id, role: 'CLIMBER', onboarded: true } })))
  assert.equal(results[0].sessionId, results[1].sessionId)
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(await db.booking.count(), 2)
  assert.equal(posts, 2)
  assert.equal(requests.filter(request => request.method === 'DELETE').length, 1)
})

test('échec de suppression Google : le départ est rétabli avec son événement et son historique', async () => {
  const result = await onDemand(event({ start }))
  await cancel(event({}, 'falaise', { id: String(result.booking.id) }))
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  googleFails = true
  await assert.rejects(() => remove(event({}, 'falaise', { sessionId: String(result.sessionId) })), status(503))
  const kept = await db.aventureSession.findUnique({ where: { id: result.sessionId } })
  assert.equal(kept.statut, 'OUVERT'); assert.ok(kept.googleEventId)
  assert.equal(await db.booking.count(), 1)
})

test('API Google désactivée : diagnostic explicite, sans demander une reconnexion ni révéler la réponse brute', async () => {
  const api = (await import('../server/api/guides/calendar/index.get')).default as any
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  for (const error of [
    { code: 403, errors: [{ reason: 'accessNotConfigured' }] },
    { code: 403, details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'SERVICE_DISABLED' }] },
  ]) {
    globalThis.fetch = async () => Response.json({ error: { ...error, message: 'Réponse brute interne à ne pas renvoyer' } }, { status: 403 })
    const client = await calendar.guideCalendarClient(1)
    await assert.rejects(() => client.request('users/me/calendarList'), (failure: any) => failure.statusCode === 503 && failure.data?.code === 'API_DISABLED')
    const response = await api(event())
    assert.equal(response.connected, true)
    assert.deepEqual(response.calendars, [])
    assert.match(response.connectionError, /Google Calendar API n’est pas activée/)
    assert.equal(response.connectionError.includes('Reconnecte'), false)
    assert.equal(JSON.stringify(response).includes('Réponse brute interne'), false)
    assert.equal(JSON.stringify(response).includes('accessToken'), false)
  }
})

test('une autre erreur Google ne doit pas être présentée comme une API désactivée', async () => {
  const api = (await import('../server/api/guides/calendar/index.get')).default as any
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  globalThis.fetch = async () => Response.json({ error: { code: 403, errors: [{ reason: 'insufficientPermissions' }] } }, { status: 403 })
  const response = await api(event())
  assert.equal(response.connectionError.includes('API n’est pas activée'), false)
})

test('une exclusion masque le créneau et interdit sa réservation, même si Google est libre', async () => {
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, blockedWindows: [{ weekday: null, allDay: true, start: '08:00', end: '18:00', from: day, until: day }] } } })
  const response = await availability({ ...event(), query: { from: day, to: day } })
  assert.deepEqual(response.slots, [])
  const search = (await import('../server/api/aventures/availability-search.post')).default as any
  assert.deepEqual((await search(event({ ids: [1], from: day, to: day }))).availableIds, [])
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'POST' && request.path.includes('/events')), false)
})

test('une plage d’après-midi ne peut être affichée, filtrée ou réservée pour une sortie de deux journées entières', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { jours: 2 } })
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7
  const windows = settings.windows.map(window => ({ ...window, start: window.weekday === weekday ? '13:00' : window.start }))
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, windows } } })
  const result = await availability({ ...event(), query: { from: day, to: day } })
  assert.deepEqual(result.slots, [])
  const search = (await import('../server/api/aventures/availability-search.post')).default as any
  assert.deepEqual((await search(event({ ids: [1], from: day, to: day }))).availableIds, [])
  const afternoonStart = zonedDateTime(day, '13:00', 'Europe/Paris')!.toISOString()
  await assert.rejects(() => onDemand(event({ start: afternoonStart })), status(409))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'POST' && request.path.includes('/events')), false)

  // Avec une journée entière disponible, le départ et son événement couvrent bien deux jours.
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: settings } })
  const booked = await onDemand(event({ start }))
  const expectedEnd = zonedDateTime(addLocalDays(day, 1), '18:00', 'Europe/Paris')!.toISOString()
  const departure = await db.aventureSession.findUnique({ where: { id: booked.sessionId } })
  assert.equal(departure.dateDebut.toISOString(), start)
  assert.equal(departure.dateFin.toISOString(), expectedEnd)
  assert.equal(requests.find(request => request.method === 'POST' && request.path.includes('/events'))!.body.end.dateTime, expectedEnd)
})

test('les exclusions sont enregistrées et restituées avec les disponibilités du moniteur', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const original = globalThis.fetch
  globalThis.fetch = async (url, input) => String(url).includes('/calendarList/')
    ? Response.json({ id: 'primary', accessRole: 'owner' })
    : original(url, input)
  const update = (await import('../server/api/guides/calendar/index.put')).default as any
  const read = (await import('../server/api/guides/calendar/index.get')).default as any
  const blockedWindows = [{ weekday: 6, allDay: false, start: '13:00', end: '18:00', from: day, until: null }]
  await update(event({ calendarId: 'primary', busyCalendarIds: ['primary'], availability: { ...settings, blockedWindows } }))
  assert.deepEqual((await read(event())).availability.blockedWindows, blockedWindows)
})

test('une période réservable est sauvegardée, autorise la publication et ne propose que ses dates libres', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const original = globalThis.fetch
  globalThis.fetch = async (url, input) => String(url).includes('/calendarList/')
    ? Response.json({ id: 'primary', accessRole: 'owner' })
    : original(url, input)
  const update = (await import('../server/api/guides/calendar/index.put')).default as any
  const read = (await import('../server/api/guides/calendar/index.get')).default as any
  const windows = [{ weekday: null, start: '08:00', end: '18:00', from: day, until: addLocalDays(day, 3) }]
  const blockedWindows = [{ weekday: null, allDay: true, start: '08:00', end: '18:00', from: addLocalDays(day, 1), until: addLocalDays(day, 1) }]
  await update(event({ calendarId: 'primary', busyCalendarIds: ['primary'], availability: { ...settings, windows, blockedWindows } }))
  assert.deepEqual((await read(event())).availability.windows, windows)
  await schedule(db, 1, [])
  externalBusy = [{ start: zonedDateTime(addLocalDays(day, 2), '08:00', 'Europe/Paris')!.toISOString(), end: zonedDateTime(addLocalDays(day, 2), '18:00', 'Europe/Paris')!.toISOString() }]
  const result = await availability({ ...event(), query: { from: addLocalDays(day, -1), to: addLocalDays(day, 4) } })
  assert.deepEqual(result.slots.map((slot: any) => localDate(new Date(slot.start), 'Europe/Paris')), [day, addLocalDays(day, 3)])
  currentUser = { id: 2, role: 'CLIMBER', onboarded: true }
  for (const offset of [-1, 1, 2, 4]) {
    await assert.rejects(() => onDemand(event({ start: zonedDateTime(addLocalDays(day, offset), '08:00', 'Europe/Paris')!.toISOString() })), status(409))
  }
  assert.equal(await db.aventureSession.count(), 0)
  const booked = await onDemand(event({ start: result.slots[1].start }))
  assert.equal((await db.aventureSession.findUnique({ where: { id: booked.sessionId } })).dateDebut.toISOString(), result.slots[1].start)
})

test('une exclusion ajoutée pendant la réservation empêche la création du départ et nettoie Google', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url, input) => {
    const response = await original(url, input)
    if (String(url).includes('/events') && input?.method === 'POST') {
      await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, blockedWindows: [{ weekday: null, allDay: true, from: day, until: day }] } } })
    }
    return response
  }
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'DELETE'), true)
})

test('le calendrier expose les bornes du moniteur sans lire Google ni révéler ses données de connexion', async () => {
  const result = await availability(event())
  assert.equal(result.horizonDays, 180)
  assert.equal(result.minNoticeHours, 24)
  assert.match(result.minDate, /^\d{4}-\d{2}-\d{2}$/)
  assert.match(result.maxDate, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(requests.length, 0)
  for (const key of ['accessToken', 'refreshToken', 'busyCalendarIds', 'windows', 'blockedWindows']) assert.equal(JSON.stringify(result).includes(key), false)
})

test('un mois au-delà de 31 jours reste consultable et un créneau à plus de trois mois peut être réservé', async () => {
  const today = localDate(new Date(), 'Europe/Paris')
  const future = addLocalDays(today, 100)
  const result = await availability({ ...event(), query: outingCalendarMonthRange(future.slice(0, 7)) })
  assert.ok(result.slots.length)
  assert.equal(result.slots.every((slot: any) => localDate(new Date(slot.start), 'Europe/Paris').startsWith(future.slice(0, 7))), true)
  const booking = await onDemand(event({ start: result.slots[0].start }))
  assert.equal(booking.booking.statut, 'CONFIRMEE')
  assert.equal((await db.aventureSession.findUnique({ where: { id: booking.sessionId } })).dateDebut.toISOString(), result.slots[0].start)
})

test('le calendrier ne propose rien au-delà de l’horizon réel et ne consulte pas Google inutilement', async () => {
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, horizonDays: 45 } } })
  const result = await availability({ ...event(), query: { from: addLocalDays(day, 90), to: addLocalDays(day, 100) } })
  assert.equal(result.horizonDays, 45)
  assert.deepEqual(result.slots, [])
  assert.equal(requests.length, 0)
})

test('les réponses du calendrier sont limitées au mois demandé et à la borne de réservation', async () => {
  const bounds = await availability(event())
  const result = await availability({ ...event(), query: outingCalendarMonthRange(bounds.maxDate.slice(0, 7)) })
  assert.ok(result.slots.length)
  assert.equal(result.slots.every((slot: any) => localDate(new Date(slot.start), 'Europe/Paris') <= bounds.maxDate), true)
  await assert.rejects(() => availability({ ...event(), query: { from: day } }))
  await assert.rejects(() => availability({ ...event(), query: { from: day, to: addLocalDays(day, 180) } }))
})

test('la saison d’une sortie est enregistrée, relue, modifiée et désactivée par son moniteur', async () => {
  currentUser = { id: 1, role: 'GUIDE' }
  const create = (await import('../server/api/guides/aventures.post')).default as any
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  const read = (await import('../server/api/guides/aventures/[slug].get')).default as any
  const payload = { titre: 'Sortie saisonnière', slug: 'seasonal', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 100, jours: 1, placesMin: 2, placesMax: 4, onDemandFrom: day, onDemandUntil: addLocalDays(day, 3) }
  await create(event(payload))
  assert.equal((await read(event({}, 'seasonal'))).aventure.onDemandFrom, day)
  await edit(event({ ...payload, onDemandUntil: addLocalDays(day, 7) }, 'seasonal'))
  assert.equal((await read(event({}, 'seasonal'))).aventure.onDemandUntil, addLocalDays(day, 7))
  const { onDemandFrom: _, onDemandUntil: __, ...legacyPayload } = payload
  await edit(event(legacyPayload, 'seasonal'))
  assert.equal((await read(event({}, 'seasonal'))).aventure.onDemandUntil, addLocalDays(day, 7))
  await assert.rejects(() => edit(event({ ...payload, onDemandUntil: addLocalDays(day, -1) }, 'seasonal')), status(422))
  await assert.rejects(() => edit(event({ ...legacyPayload, onDemandUntil: null }, 'seasonal')), status(422))
  currentUser = { id: 5, role: 'GUIDE' }
  await assert.rejects(() => edit(event(payload, 'seasonal')), status(404))
  currentUser = { id: 1, role: 'GUIDE' }
  await edit(event({ ...payload, onDemandFrom: null, onDemandUntil: null }, 'seasonal'))
  const result = (await read(event({}, 'seasonal'))).aventure
  assert.equal(result.onDemandFrom, null); assert.equal(result.onDemandUntil, null)
})

test('calendrier et recherche : la saison est croisée avec les plages, exclusions et événements Google', async () => {
  const onDemandFrom = addLocalDays(day, 3), onDemandUntil = addLocalDays(day, 7)
  await db.aventure.update({ where: { id: 1 }, data: { onDemandFrom, onDemandUntil } })
  await db.aventure.create({ data: { slug: 'other-season', titre: 'Autre saison', guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMax: 4, prixParPersonne: 100, estPublie: true, onDemandFrom: addLocalDays(day, 20), onDemandUntil: addLocalDays(day, 25) } })
  const bounds = await availability(event())
  assert.equal(bounds.minDate, onDemandFrom); assert.equal(bounds.maxDate, onDemandUntil)
  assert.equal(bounds.onDemandFrom, onDemandFrom); assert.equal(bounds.onDemandUntil, onDemandUntil)
  assert.equal(requests.length, 0)
  assert.deepEqual((await availability({ ...event(), query: { from: day, to: addLocalDays(day, 1) } })).slots, [])
  assert.equal(requests.length, 0)
  const blockedDay = addLocalDays(day, 5), busyDay = addLocalDays(day, 6)
  await db.guideCalendarConnection.update({ where: { guideId: 1 }, data: { availability: { ...settings, blockedWindows: [{ weekday: null, allDay: true, from: blockedDay, until: blockedDay }] } } })
  externalBusy = [{ start: zonedDateTime(busyDay, '00:00', 'Europe/Paris')!.toISOString(), end: zonedDateTime(addLocalDays(busyDay, 1), '00:00', 'Europe/Paris')!.toISOString() }]
  const result = await availability({ ...event(), query: { from: day, to: addLocalDays(day, 10) } })
  assert.deepEqual(result.slots.map((slot: any) => localDate(new Date(slot.start), 'Europe/Paris')), [onDemandFrom, addLocalDays(day, 4), onDemandUntil])
  const search = (await import('../server/api/aventures/availability-search.post')).default as any
  const ids = (await db.aventure.findMany({ select: { id: true } })).map((outing: any) => outing.id)
  assert.deepEqual((await search(event({ ids, from: onDemandFrom, to: onDemandUntil }))).availableIds, [1])
  const before = requests.length
  assert.deepEqual((await search(event({ ids, from: day, to: addLocalDays(day, 1) }))).availableIds, [])
  assert.equal(requests.length, before)
})

test('réservation directe : refus hors saison ou si la sortie déborde, acceptation d’un départ finissant le dernier jour', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { jours: 2, onDemandFrom: day, onDemandUntil: addLocalDays(day, 2) } })
  for (const date of [addLocalDays(day, -1), addLocalDays(day, 2)]) {
    await assert.rejects(() => onDemand(event({ start: zonedDateTime(date, '08:00', 'Europe/Paris')!.toISOString() })), status(409))
  }
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(requests.some(request => request.method === 'POST' && request.path.includes('/events')), false)
  const firstDay = addLocalDays(day, 1)
  const result = await onDemand(event({ start: zonedDateTime(firstDay, '08:00', 'Europe/Paris')!.toISOString() }))
  assert.equal((await db.aventureSession.findUnique({ where: { id: result.sessionId } })).dateFin.toISOString(), zonedDateTime(addLocalDays(day, 2), '18:00', 'Europe/Paris')!.toISOString())
  await db.aventure.update({ where: { id: 1 }, data: { onDemandFrom: addLocalDays(day, 20), onDemandUntil: addLocalDays(day, 25) } })
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  assert.equal((await onDemand(event({ start: zonedDateTime(firstDay, '08:00', 'Europe/Paris')!.toISOString() }))).sessionId, result.sessionId)
})

test('une saison hors horizon reste affichée mais ne crée aucun créneau ni appel Google', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { onDemandFrom: addLocalDays(day, 200), onDemandUntil: addLocalDays(day, 210) } })
  const bounds = await availability(event())
  assert.ok(bounds.minDate > bounds.maxDate)
  assert.equal(bounds.horizonDays, 180)
  assert.deepEqual((await availability({ ...event(), query: { from: addLocalDays(day, 200), to: addLocalDays(day, 210) } })).slots, [])
  assert.equal(requests.length, 0)
})

test('la saison d’un forfait porte sur la première séance et non sur sa période d’accompagnement', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', nombreSeances: 5, periodeJours: 90, jours: 1, onDemandFrom: day, onDemandUntil: day } })
  const result = await availability({ ...event(), query: { from: day, to: day } })
  assert.equal(result.slots.length, 1)
  const booked = await onDemand(event({ start: result.slots[0].start }))
  const departure = await db.aventureSession.findUnique({ where: { id: booked.sessionId } })
  assert.equal(localDate(departure.dateDebut, 'Europe/Paris'), day)
  assert.equal(localDate(departure.premiereSeanceFin, 'Europe/Paris'), day)
  assert.ok(localDate(departure.dateFin, 'Europe/Paris') > day)
  assert.equal(await db.booking.count(), 1)
})

test('si la saison change pendant la réservation, le départ est refusé et l’événement Google est nettoyé', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { onDemandFrom: day, onDemandUntil: addLocalDays(day, 3) } })
  const original = globalThis.fetch
  globalThis.fetch = async (url, input) => {
    const response = await original(url, input)
    if (input?.method === 'POST' && String(url).includes('/events?')) await db.aventure.update({ where: { id: 1 }, data: { onDemandFrom: addLocalDays(day, 10), onDemandUntil: addLocalDays(day, 15) } })
    return response
  }
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(await db.aventureSession.count(), 0); assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'DELETE' && request.path.includes('/events/')), true)
})


test('le choix à la demande est conservé après création, relecture et modification du brouillon', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const create = (await import('../server/api/guides/aventures.post')).default as any
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  const read = (await import('../server/api/guides/aventures/[slug].get')).default as any
  const list = (await import('../server/api/guides/aventures.get')).default as any
  const payload = { titre: 'Sortie avec départs', slug: 'scheduled-only', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 100, jours: 1, placesMin: 2, placesMax: 4 }
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).onDemandEnabled, true)
  await create(event({ ...payload, onDemandEnabled: false }))
  assert.equal((await read(event({}, payload.slug))).aventure.onDemandEnabled, false)
  await edit(event({ ...payload, titre: 'Autre titre' }, payload.slug))
  assert.equal((await read(event({}, payload.slug))).aventure.onDemandEnabled, false)
  assert.equal((await list(event())).aventures.find((outing: any) => outing.slug === payload.slug).onDemandEnabled, false)
  await edit(event({ ...payload, onDemandEnabled: true }, payload.slug))
  assert.equal((await read(event({}, payload.slug))).aventure.onDemandEnabled, true)
  await edit(event({ ...payload, offreType: 'FORFAIT', nombreSeances: 5, periodeJours: 90, onDemandEnabled: false }, payload.slug))
  assert.equal((await read(event({}, payload.slug))).aventure.onDemandEnabled, true, 'le forfait conserve son fonctionnement à la demande')
})

test('sans réservation à la demande : masquée sans départ, visible et réservable avec un départ programmé', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { onDemandEnabled: false } })
  const detail = (await import('../server/api/aventures/[slug].get')).default as any
  assert.equal((await guideProfile(event({}, '1'))).aventures[0].onDemandAvailable, false)
  assert.equal((await detail(event())).aventure.onDemandAvailable, false)
  for (const query of [{}, { mode: 'home', limit: '12' }]) {
    assert.deepEqual((await catalog({ ...event(), query })).aventures, [])
  }
  const departure = await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, statut: 'OUVERT' } })
  for (const query of [{}, { mode: 'home', limit: '12' }]) {
    const result = await catalog({ ...event(), query })
    assert.equal(result.aventures[0].slug, 'falaise')
    assert.equal(result.aventures[0].onDemandAvailable, false)
    assert.equal(new Date(result.aventures[0].sessions[0].dateDebut).toISOString(), start)
  }
  const profile = await guideProfile(event({}, '1'))
  assert.equal(profile.aventures[0].sessions[0].id, departure.id)
  assert.equal(profile.aventures[0].onDemandAvailable, false)
  assert.equal((await booking(event({ sessionId: departure.id }))).booking.sessionId, departure.id)
})

test('désactiver la demande bloque le calendrier, la recherche et les réservations directes sans appel Google', async () => {
  const opened = await onDemand(event({ start }))
  await db.aventure.update({ where: { id: 1 }, data: { onDemandEnabled: false } })
  requests = []
  const search = (await import('../server/api/aventures/availability-search.post')).default as any
  assert.deepEqual((await availability({ ...event(), query: { from: day, to: day } })).slots, [])
  assert.deepEqual((await search(event({ ids: [1], from: day, to: day }))).availableIds, [])
  const outing = await db.aventure.findUnique({ where: { id: 1 } })
  assert.deepEqual(await calendar.availableOutingSlots(outing, day, day), [])
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  await assert.rejects(() => onDemand(event({ start })), status(409))
  await assert.rejects(() => onDemand(event({ start: zonedDateTime(addLocalDays(day, 1), '08:00', 'Europe/Paris')!.toISOString() })), status(409))
  assert.equal(requests.length, 0)
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(await db.booking.count(), 1)
  assert.equal((await booking(event({ sessionId: opened.sessionId }))).booking.sessionId, opened.sessionId, 'le départ déjà ouvert reste accessible par la réservation classique')
})

test('la publication sans demande exige un départ futur même si Google Agenda est connecté', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const publicationFields = { sousTitre: 'Une belle sortie', niveauMinimum: '5a', descriptionCourte: 'Description', coverImageUrl: 'https://example.test/cover.jpg', equipementRequis: ['Chaussons'], inclus: 'Encadrement', nonInclus: 'Repas' }
  await db.aventure.update({ where: { id: 1 }, data: { estPublie: false, onDemandEnabled: false, ...publicationFields } })
  const publish = (await import('../server/api/guides/aventures/[slug]/status.put')).default as any
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  const missingDeparture = (error: any) => error.statusCode === 422 && error.message.includes('départ futur')
  await assert.rejects(() => publish(event({ estPublie: true })), missingDeparture)
  const payload = { ...publicationFields, titre: 'Sortie falaise', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 100, jours: 1, placesMin: 2, placesMax: 2, estPublie: true, onDemandEnabled: false }
  await assert.rejects(() => edit(event(payload)), missingDeparture)
  await db.aventureSession.createMany({ data: [
    { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, statut: 'BROUILLON' },
    { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, statut: 'ANNULE' },
  ] })
  await assert.rejects(() => publish(event({ estPublie: true })), status(422))
  await db.guideCalendarConnection.deleteMany()
  await db.aventureSession.create({ data: { aventureId: 1, dateDebut: start, dateFin: end, placesTotales: 2, statut: 'OUVERT' } })
  await edit(event(payload))
  await publish(event({ estPublie: true }))
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, true)
})

test('désactiver la demande pendant la création du départ refuse la réservation et nettoie l’événement Google', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url, input) => {
    const response = await original(url, input)
    if (input?.method === 'POST' && String(url).includes('/events?')) await db.aventure.update({ where: { id: 1 }, data: { onDemandEnabled: false } })
    return response
  }
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(await db.booking.count(), 0)
  assert.equal(requests.some(request => request.method === 'DELETE' && request.path.includes('/events/')), true)
})

test('forfaits : les trois formats et les dates fixes sont enregistrés, relus et affichés sans agenda', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await db.guideCalendarConnection.deleteMany()
  const create = (await import('../server/api/guides/aventures.post')).default as any
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  const read = (await import('../server/api/guides/aventures/[slug].get')).default as any
  for (const [formatSeance, jours] of [['DEMI_JOURNEE', 0.5], ['JOURNEE', 1], ['WEEK_END', 2]] as const) {
    const payload = { titre: 'Forfait escalade', slug: `bundle-${formatSeance.toLowerCase().replaceAll('_', '-')}`, discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 500, jours, placesMin: 2, placesMax: 4, offreType: 'FORFAIT', nombreSeances: 4, formatSeance, forfaitDebut: day, forfaitFin: addLocalDays(day, 40) }
    await create(event(payload))
    const saved = (await read(event({}, payload.slug))).aventure
    assert.equal(saved.formatSeance, formatSeance)
    assert.equal(saved.forfaitDebut, day); assert.equal(saved.forfaitFin, payload.forfaitFin)
    assert.equal(saved.jours, jours); assert.equal(saved.onDemandEnabled, false)
    await edit(event({ ...payload, nombreSeances: 3 }, payload.slug))
    assert.equal((await read(event({}, payload.slug))).aventure.nombreSeances, 3)
    await db.aventure.update({ where: { slug: payload.slug }, data: { estPublie: true } })
    for (const query of [{}, { mode: 'home', limit: '12' }]) {
      const outing = (await catalog({ ...event(), query })).aventures.find((outing: any) => outing.slug === payload.slug)
      assert.equal(outing.bundleRegistrationAvailable, true)
      assert.equal(outing.onDemandAvailable, false)
      assert.deepEqual(outing.sessions, [])
    }
  }
  assert.equal((await guideProfile(event({}, '1'))).aventures.filter((outing: any) => outing.bundleRegistrationAvailable).length, 3)
  assert.equal(requests.length, 0)
})

test('forfait : refus des périodes incomplètes, inversées, trop courtes ou sans assez de week-ends', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  const create = (await import('../server/api/guides/aventures.post')).default as any
  const payload = { titre: 'Forfait escalade', slug: 'fixed-bundle', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 500, jours: 1, placesMin: 2, placesMax: 4, offreType: 'FORFAIT', nombreSeances: 4, formatSeance: 'JOURNEE', forfaitDebut: day, forfaitFin: addLocalDays(day, 30) }
  for (const invalid of [
    { forfaitFin: null }, { forfaitFin: addLocalDays(day, -1) }, { forfaitFin: day },
    { jours: 2 }, { nombreSeances: 1 }, { forfaitDebut: '2027-02-30' },
    { formatSeance: 'WEEK_END', jours: 2, forfaitFin: addLocalDays(day, 7) },
  ]) await assert.rejects(() => create(event({ ...payload, ...invalid })))
  assert.equal(await db.aventure.count({ where: { slug: payload.slug } }), 0)
})

test('inscription au forfait complet sans premier créneau ni connexion ou appel Google', async () => {
  await db.guideCalendarConnection.deleteMany()
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 5, jours: 1, forfaitDebut: day, forfaitFin: addLocalDays(day, 30), onDemandEnabled: false, prixParPersonne: 500 } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  const detail = (await import('../server/api/aventures/[slug].get')).default as any
  const result = await register(event({ participants: 1 }))
  assert.equal(result.booking.montant, 500)
  const enrollment = await db.aventureSession.findUnique({ where: { id: result.booking.sessionId } })
  assert.equal(enrollment.inscriptionForfait, true)
  assert.equal(enrollment.googleEventId, null); assert.equal(enrollment.premiereSeanceFin, null)
  assert.equal(enrollment.creeALaDemande, false)
  const publicOuting = (await detail(event())).aventure
  assert.equal(publicOuting.bundleUserIsBooked, true)
  assert.equal(publicOuting.bundlePlacesReserved, 1)
  assert.deepEqual(publicOuting.sessions, [])
  assert.equal(publicOuting.nextSession, null)
  const profileOuting = (await guideProfile(event({}, '1'))).aventures[0]
  assert.equal(profileOuting.nextSession, null); assert.deepEqual(profileOuting.sessions, [])
  assert.equal((await register(event({}))).already, true)
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  await register(event({}))
  currentUser = { id: 4, role: 'CLIMBER', onboarded: true }
  await assert.rejects(() => register(event({})), status(409))
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(await db.booking.count(), 2)
  assert.equal((await detail(event())).aventure.estComplet, true)
  await assert.rejects(() => onDemand(event({ start })), status(409))
  assert.equal(requests.length, 0)
})

test('forfait en cours : inscription encore possible, puis refus après la date de fin', async () => {
  await db.guideCalendarConnection.deleteMany()
  const today = localDate(new Date(), 'Europe/Paris')
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', formatSeance: 'DEMI_JOURNEE', nombreSeances: 3, jours: 0.5, forfaitDebut: addLocalDays(today, -10), forfaitFin: addLocalDays(today, 30), onDemandEnabled: false } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  await register(event({}))
  const enrollment = await db.aventureSession.findFirst({ where: { inscriptionForfait: true } })
  assert.ok(+enrollment.dateDebut < Date.now())
  assert.equal((await catalog(event())).aventures[0].bundleRegistrationAvailable, true)
  await db.aventure.update({ where: { id: 1 }, data: { forfaitFin: addLocalDays(today, -1) } })
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  await assert.rejects(() => register(event({})), status(409))
  assert.deepEqual((await catalog(event())).aventures, [])
  assert.equal(requests.length, 0)
})

test('l’inscription au forfait ne bloque aucun créneau du moniteur ; l’annulation rend la place', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', formatSeance: 'WEEK_END', nombreSeances: 2, jours: 2, forfaitDebut: day, forfaitFin: addLocalDays(day, 30), onDemandEnabled: false } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  const booked = await register(event({ participants: 2 }))
  await db.aventure.create({ data: { id: 99, slug: 'regular-outing', titre: 'Sortie classique', guideId: 1, discipline: 'FALAISE', lieuLabel: 'Presles', jours: 1, placesMin: 1, placesMax: 4, prixParPersonne: 100, estPublie: true } })
  const slots = await availability({ ...event({}, 'regular-outing'), query: { from: day, to: day } })
  assert.equal(slots.slots.length, 1)
  assert.equal(requests.some(request => request.method === 'POST' && request.path.includes('/events')), false)
  await cancel({ ...event(), context: { params: { id: String(booked.booking.id) } } })
  assert.equal((await db.aventureSession.findFirst({ where: { inscriptionForfait: true } })).placesReservees, 0)
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  assert.equal((await register(event({ participants: 2 }))).already, false)
})

test('publier un forfait à période fixe sans Google Agenda, sans départ ni première séance', async () => {
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await db.guideCalendarConnection.deleteMany()
  const fields = { sousTitre: 'Forfait escalade', niveauMinimum: '5a', descriptionCourte: 'Description', coverImageUrl: 'https://example.test/cover.jpg', equipementRequis: ['Chaussons'], inclus: 'Encadrement', nonInclus: 'Repas' }
  const offer = { offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 4, forfaitDebut: day, forfaitFin: addLocalDays(day, 30), onDemandEnabled: false, periodeJours: null }
  await db.aventure.update({ where: { id: 1 }, data: { ...fields, ...offer, estPublie: false } })
  const publish = (await import('../server/api/guides/aventures/[slug]/status.put')).default as any
  await publish(event({ estPublie: true }))
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).estPublie, true)
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  await edit(event({ ...fields, ...offer, titre: 'Forfait édité', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 100, jours: 1, placesMin: 2, placesMax: 2 }))
  assert.equal((await db.aventure.findUnique({ where: { id: 1 } })).titre, 'Forfait édité')
  await assert.rejects(() => saveDeparture(1, 'falaise', day, 'AM'), status(422))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(requests.length, 0)
})

test('inscription au forfait : authentification, rôle et nombre de participants sont contrôlés', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 2, forfaitDebut: day, forfaitFin: addLocalDays(day, 30) } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  currentUser = null
  await assert.rejects(() => register(event({})), status(401))
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await assert.rejects(() => register(event({})), status(403))
  currentUser = { id: 2, role: 'CLIMBER', onboarded: true }
  for (const participants of [0, -1, 21, 1.5, '2']) await assert.rejects(() => register(event({ participants })))
  await assert.rejects(() => register(event({}, 'inexistant')), status(404))
  assert.equal(await db.aventureSession.count(), 0)
  assert.equal(requests.length, 0)
})

test('inscriptions concurrentes au forfait : un seul groupe et aucune inscription en double', async () => {
  await db.aventure.update({ where: { id: 1 }, data: { offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 2, forfaitDebut: day, forfaitFin: addLocalDays(day, 30) } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  const results = await Promise.all([register(event({})), register(event({}))])
  assert.equal(results.filter(result => result.already).length, 1)
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(await db.booking.count(), 1)
  assert.equal(requests.length, 0)
})

test('la période d’un forfait ne change pas avec des inscrits ; après annulation, le groupe est remis à jour', async () => {
  const fields = { sousTitre: 'Forfait escalade', niveauMinimum: '5a', descriptionCourte: 'Description', coverImageUrl: 'https://example.test/cover.jpg', equipementRequis: ['Chaussons'], inclus: 'Encadrement', nonInclus: 'Repas' }
  const offer = { offreType: 'FORFAIT', formatSeance: 'JOURNEE', nombreSeances: 2, jours: 1, forfaitDebut: day, forfaitFin: addLocalDays(day, 30), periodeJours: null }
  await db.aventure.update({ where: { id: 1 }, data: { ...offer, ...fields } })
  const register = (await import('../server/api/aventures/[slug]/book-bundle.post')).default as any
  const registered = await register(event({}))
  const edit = (await import('../server/api/guides/aventures/[slug].put')).default as any
  const changed = { ...fields, ...offer, forfaitDebut: addLocalDays(day, 5), forfaitFin: addLocalDays(day, 35), titre: 'Forfait escalade', discipline: 'FALAISE', lieuLabel: 'Presles', prixParPersonne: 100, placesMin: 2, placesMax: 2 }
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
  await assert.rejects(() => edit(event(changed)), status(409))
  await guideRemoveBooking(event({}, 'falaise', { bookingId: String(registered.booking.id) }))
  await edit(event(changed))
  const group = await db.aventureSession.findUnique({ where: { id: registered.booking.sessionId } })
  assert.equal(localDate(group.dateDebut, 'Europe/Paris'), changed.forfaitDebut)
  assert.equal(localDate(group.dateFin, 'Europe/Paris'), changed.forfaitFin)
  currentUser = { id: 3, role: 'CLIMBER', onboarded: true }
  await register(event({}))
  assert.equal(await db.aventureSession.count(), 1)
  assert.equal(requests.length, 0)
})
