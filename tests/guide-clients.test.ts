import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

// TSX_TSCONFIG_PATH=.nuxt/tsconfig.server.json node --import tsx --test tests/guide-clients.test.ts
// Base jetable : aucun accès à la base du site.
const directory = mkdtempSync(join(tmpdir(), 'bdk-guide-clients-'))
let db: any
let api: (event: any) => Promise<any>
let user: any = null

before(async () => {
  for (const key of ['VERCEL', 'VERCEL_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN']) delete process.env[key]
  const databasePath = join(directory, 'test.db')
  process.env.DATABASE_URL = `file:${databasePath}`
  const sqlite = new Database(databasePath)
  sqlite.exec(`
    CREATE TABLE User (
      id INTEGER PRIMARY KEY, email TEXT, role TEXT, onboarded BOOLEAN,
      firstName TEXT, lastName TEXT, birthDate TEXT, department TEXT, phoneNumber TEXT, profileImageUrl TEXT,
      typesOfClimbing JSON, climbsMainly TEXT, environments JSON, autonomy JSON, frequency TEXT,
      gradeLevel TEXT, preferredClimbingStyle TEXT, climbingGoal TEXT, boulderingLocations JSON,
      boulderingGrade TEXT, belayDevices JSON, multiAutonomy JSON, tradProtections JSON,
      tradMovingBelay TEXT, tripStyles JSON, createdAt DATETIME, updatedAt DATETIME,
      passwordHash TEXT, googleId TEXT, whatsappOptIn BOOLEAN, acquisitionSource TEXT
    );
    INSERT INTO User (id, email, role, onboarded, firstName, lastName, createdAt, updatedAt) VALUES
      (1, 'guide@example.com', 'GUIDE', 1, 'Alex', 'Martin', '2026-01-01T12:00:00Z', '2026-01-01T12:00:00Z'),
      (2, 'other-guide@example.com', 'GUIDE', 1, 'Camille', 'Durand', '2026-01-01T12:00:00Z', '2026-01-01T12:00:00Z'),
      (3, 'lea@example.com', 'CLIMBER', 1, 'Léa', 'Petit', '2026-02-01T12:00:00Z', '2026-10-01T12:00:00Z'),
      (4, 'other-client@example.com', 'CLIMBER', 1, 'Autre', 'Client', '2026-02-01T12:00:00Z', '2026-10-01T12:00:00Z'),
      (5, 'cancelled@example.com', 'CLIMBER', 1, 'Sam', 'Annulation', '2026-02-01T12:00:00Z', '2026-10-01T12:00:00Z'),
      (6, 'incomplete@example.com', 'CLIMBER', 0, NULL, NULL, '2026-02-01T12:00:00Z', '2026-10-01T12:00:00Z'),
      (7, 'unbooked@example.com', 'CLIMBER', 1, 'Sans', 'Réservation', '2026-02-01T12:00:00Z', '2026-10-01T12:00:00Z');
    UPDATE User SET
      phoneNumber = '+33600000003', birthDate = '1993-04-20', department = '38 - Isère',
      profileImageUrl = '/avatar.webp', typesOfClimbing = '["sport","multi"]', climbsMainly = 'lead',
      environments = '["exterieur"]', autonomy = '["assur_tete"]', frequency = '2_3', gradeLevel = '6a_6c',
      preferredClimbingStyle = 'dalle', climbingGoal = 'Progresser en grande voie',
      boulderingLocations = '["salle"]', boulderingGrade = 'bleu', belayDevices = '["grigri"]',
      multiAutonomy = '["rappel"]', tradProtections = '["friends"]', tradMovingBelay = 'non', tripStyles = '["aventure"]',
      passwordHash = 'private-hash', googleId = 'private-oauth-id', whatsappOptIn = 1, acquisitionSource = 'private-source'
      WHERE id = 3;
    CREATE TABLE Aventure (id INTEGER PRIMARY KEY, guideId INTEGER, titre TEXT, slug TEXT, lieuLabel TEXT, devise TEXT);
    INSERT INTO Aventure VALUES
      (1, 1, 'Stage falaise', 'stage-falaise', 'Presles', 'EUR'),
      (2, 2, 'Autre stage', 'autre-stage', 'Céüse', 'EUR'),
      (3, 1, 'Grande voie', 'grande-voie', 'Verdon', 'EUR');
    CREATE TABLE AventureSession (id INTEGER PRIMARY KEY, aventureId INTEGER, dateDebut DATETIME, dateFin DATETIME, statut TEXT);
    INSERT INTO AventureSession VALUES
      (1, 1, '2027-06-01T08:00:00Z', '2027-06-02T17:00:00Z', 'OUVERT'),
      (2, 2, '2027-07-01T08:00:00Z', '2027-07-02T17:00:00Z', 'OUVERT'),
      (3, 3, '2026-09-01T08:00:00Z', '2026-09-02T17:00:00Z', 'ANNULE');
    CREATE TABLE Booking (id INTEGER PRIMARY KEY, sessionId INTEGER, userId INTEGER, statut TEXT, participants INTEGER, montant INTEGER, createdAt DATETIME);
    INSERT INTO Booking VALUES
      (1, 1, 3, 'CONFIRMEE', 2, 400, '2026-09-01T12:00:00Z'),
      (2, 3, 3, 'ANNULEE', 1, 250, '2026-10-01T12:00:00Z'),
      (3, 1, 3, 'EN_ATTENTE', 1, 200, '2026-11-01T12:00:00Z'),
      (4, 2, 3, 'CONFIRMEE', 1, 300, '2026-11-02T12:00:00Z'),
      (5, 2, 4, 'EN_ATTENTE', 1, 300, '2026-11-02T12:00:00Z'),
      (6, 1, 5, 'ANNULEE', 1, 200, '2026-11-03T12:00:00Z'),
      (7, 1, 6, 'CONFIRMEE', 1, 200, '2026-11-04T12:00:00Z');
  `)
  sqlite.close()
  Object.assign(globalThis, {
    defineEventHandler: (handler: any) => handler,
    getUserSession: async () => user ? { user } : null,
    setResponseHeader: () => {},
    createError: (options: any) => Object.assign(new Error(options.statusMessage), options),
  })
  db = await (await import('../server/utils/prisma')).prisma()
  api = (await import('../server/api/guides/clients.get')).default as any
})

after(async () => {
  await db?.$disconnect()
  rmSync(directory, { recursive: true, force: true })
})

test('la liste exige une session moniteur avec inscription terminée', async () => {
  user = null
  await assert.rejects(() => api({}), (error: any) => error.statusCode === 401)
  user = { id: 3, role: 'CLIMBER', onboarded: true }
  await assert.rejects(() => api({}), (error: any) => error.statusCode === 403)
  user = { id: 1, role: 'GUIDE', onboarded: false }
  await assert.rejects(() => api({}), (error: any) => error.statusCode === 403)
})

test('chaque client apparaît une seule fois, avec uniquement ses réservations auprès du moniteur connecté', async () => {
  user = { id: 1, role: 'GUIDE', onboarded: true }
  const { clients } = await api({})
  assert.deepEqual(clients.map((client: any) => client.id).sort(), [3, 5, 6])
  const lea = clients.find((client: any) => client.id === 3)
  assert.deepEqual(lea.bookings.map((booking: any) => booking.id), [3, 2, 1])
  assert.deepEqual(lea.bookings.map((booking: any) => booking.statut), ['EN_ATTENTE', 'ANNULEE', 'CONFIRMEE'])
  assert.equal(lea.bookings[2].participants, 2)
  assert.equal(lea.bookings[2].montant, 400)
  assert.equal(lea.bookings[2].session.aventure.slug, 'stage-falaise')
  assert.equal(lea.bookings[1].session.statut, 'ANNULE')
  // Les anciens clients et les profils incomplets restent consultables.
  assert.equal(clients.find((client: any) => client.id === 5).bookings[0].statut, 'ANNULEE')
  assert.equal(clients.find((client: any) => client.id === 6).firstName, null)
})

test('le profil inclut les coordonnées et la pratique sans exposer les données techniques du compte', async () => {
  user = { id: 1, role: 'GUIDE', onboarded: true }
  const lea = (await api({})).clients.find((client: any) => client.id === 3)
  assert.equal(lea.email, 'lea@example.com')
  assert.equal(lea.phoneNumber, '+33600000003')
  assert.equal(lea.birthDate, '1993-04-20')
  assert.equal(lea.department, '38 - Isère')
  assert.deepEqual(lea.typesOfClimbing, ['sport', 'multi'])
  assert.equal(lea.gradeLevel, '6a_6c')
  assert.deepEqual(lea.multiAutonomy, ['rappel'])
  assert.deepEqual(lea.belayDevices, ['grigri'])
  assert.equal(lea.climbingGoal, 'Progresser en grande voie')
  assert.deepEqual(lea.tripStyles, ['aventure'])
  for (const key of ['passwordHash', 'googleId', 'whatsappOptIn', 'acquisitionSource', 'role']) {
    assert.equal(Object.hasOwn(lea, key), false)
  }
})

test('un autre moniteur voit ses propres clients et un moniteur sans réservation reçoit une liste vide', async () => {
  user = { id: 2, role: 'GUIDE', onboarded: true }
  const { clients } = await api({})
  assert.deepEqual(clients.map((client: any) => client.id).sort(), [3, 4])
  assert.deepEqual(clients.find((client: any) => client.id === 3).bookings.map((booking: any) => booking.id), [4])
  user = { id: 99, role: 'GUIDE', onboarded: true }
  assert.deepEqual((await api({})).clients, [])
})
