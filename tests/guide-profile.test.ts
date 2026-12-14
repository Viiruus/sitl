import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

// TSX_TSCONFIG_PATH=.nuxt/tsconfig.server.json node --import tsx --test tests/guide-profile.test.ts
// Les vrais handlers et une base jetable, sans accès aux données du site.
const directory = mkdtempSync(join(tmpdir(), 'bdk-guide-profile-'))
let db: any, save: any, read: any, currentUser: any
const phoneNumber = '+33600000001'
const cardNumber = 'TEST-CARTE-PRO'

before(async () => {
  for (const key of ['VERCEL', 'VERCEL_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN']) delete process.env[key]
  const databasePath = join(directory, 'test.db')
  process.env.DATABASE_URL = `file:${databasePath}`
  const sqlite = new Database(databasePath)
  const migrations = new URL('../prisma/migrations/', import.meta.url)
  for (const name of readdirSync(migrations).sort()) {
    if (name !== 'migration_lock.toml') sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'))
  }
  sqlite.close()
  Object.assign(globalThis, {
    defineEventHandler: (handler: any) => handler,
    getUserSession: async () => ({ user: currentUser }),
    setUserSession: async (_event: any, session: any) => { currentUser = session.user },
    readBody: async (event: any) => event.body,
    createError: (options: any) => Object.assign(new Error(options.message || options.statusMessage), options),
  })
  db = await (await import('../server/utils/prisma')).prisma()
  save = (await import('../server/api/guides/profile.put')).default
  read = (await import('../server/api/guides/me.get')).default
  await db.user.create({ data: { id: 1, email: 'guide@example.test', role: 'GUIDE', firstName: 'Alex', lastName: 'Guide', onboarded: true, phoneNumber } })
})

beforeEach(async () => {
  await db.guideProfile.deleteMany()
  currentUser = { id: 1, role: 'GUIDE', onboarded: true }
})

after(async () => {
  await db?.$disconnect()
  rmSync(directory, { recursive: true, force: true })
})

test('la carte professionnelle reste renseignée après sauvegarde, rechargement et modification d’un autre champ', async () => {
  const saved = await save({ body: { phoneNumber, professionalCardNumber: `  ${cardNumber}  ` } })
  assert.equal(saved.guide.professionalCardNumber, cardNumber)
  assert.equal((await db.guideProfile.findUnique({ where: { userId: 1 } })).professionalCardNumber, cardNumber)

  const loaded = (await read({})).guide
  assert.equal(loaded.professionalCardNumber, cardNumber)

  // Le formulaire réutilise la valeur rechargée, ou une chaîne vide si elle manque.
  await save({ body: { phoneNumber, professionalCardNumber: loaded.professionalCardNumber || '', bio: 'Une nouvelle présentation.' } })
  const reloaded = (await read({})).guide
  assert.equal(reloaded.professionalCardNumber, cardNumber)
  assert.equal(reloaded.bio, 'Une nouvelle présentation.')
  assert.equal((await db.guideProfile.findUnique({ where: { userId: 1 } })).professionalCardNumber, cardNumber)
})

test('une carte absente ou volontairement effacée est renvoyée explicitement vide', async () => {
  assert.equal((await read({})).guide.professionalCardNumber, null)
  await save({ body: { phoneNumber, professionalCardNumber: cardNumber } })
  await save({ body: { phoneNumber, professionalCardNumber: '' } })
  assert.equal((await read({})).guide.professionalCardNumber, null)
  assert.equal((await db.guideProfile.findUnique({ where: { userId: 1 } })).professionalCardNumber, null)
})
