import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { getAssociationMembershipOffer } from '../shared/constants/association-membership'
import { recordAssociationMembership } from '../server/utils/association-membership'

// TSX_TSCONFIG_PATH=.nuxt/tsconfig.server.json node --import tsx --test tests/association-membership.test.ts
const directory = mkdtempSync(join(tmpdir(), 'bdk-membership-'))
let db: any

before(async () => {
  for (const key of ['VERCEL', 'VERCEL_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN']) delete process.env[key]
  const databasePath = join(directory, 'test.db')
  process.env.DATABASE_URL = `file:${databasePath}`
  const sqlite = new Database(databasePath)
  sqlite.exec(`
    CREATE TABLE AssociationMembership (
      id INTEGER PRIMARY KEY AUTOINCREMENT, userId INTEGER NOT NULL,
      membershipYear INTEGER NOT NULL, amountCents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'EUR', roleSnapshot TEXT NOT NULL,
      source TEXT, acceptedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL,
      UNIQUE(userId, membershipYear)
    );
  `)
  sqlite.close()
  db = await (await import('../server/utils/prisma')).prisma()
})

after(async () => {
  await db?.$disconnect()
  rmSync(directory, { recursive: true, force: true })
})

test('le parcours moniteur annonce 50 € et le parcours grimpeur reste gratuit, avec le règlement V2', () => {
  const date = new Date('2026-12-07T12:00:00Z')
  const guide = getAssociationMembershipOffer(date, 'GUIDE')
  const climber = getAssociationMembershipOffer(date)
  assert.equal(guide.amountCents, 5000)
  assert.equal(guide.amountLabel, '50€')
  assert.equal(climber.amountCents, 0)
  assert.equal(climber.amountLabel, '0€')
  assert.equal(guide.year, 2026)
  assert.equal(guide.currency, 'EUR')
  assert.equal(guide.internalRulesUrl, '/legal/reglement-interieur-bdk.pdf?v=2')
  assert.equal(climber.internalRulesUrl, guide.internalRulesUrl)
})

test('l’adhésion moniteur enregistre 5000 centimes en base et celle du grimpeur 0', async () => {
  await recordAssociationMembership(db, { userId: 1, role: 'GUIDE', source: 'guide-onboarding', accepted: true })
  await recordAssociationMembership(db, { userId: 2, role: 'CLIMBER', source: 'onboarding', accepted: true })
  const memberships = await db.associationMembership.findMany({ orderBy: { userId: 'asc' } })
  assert.equal(memberships[0].amountCents, 5000)
  assert.equal(memberships[0].roleSnapshot, 'GUIDE')
  assert.equal(memberships[1].amountCents, 0)
  assert.equal(memberships[1].roleSnapshot, 'CLIMBER')
})

test('un consentement absent ne crée ni ne modifie une adhésion existante', async () => {
  const year = new Date().getFullYear()
  await db.associationMembership.create({ data: { userId: 3, membershipYear: year, amountCents: 0, currency: 'EUR', roleSnapshot: 'GUIDE', source: 'previous-consent' } })
  assert.equal(await recordAssociationMembership(db, { userId: 3, role: 'GUIDE', source: 'guide-onboarding', accepted: false }), null)
  assert.equal(await recordAssociationMembership(db, { userId: 4, role: 'GUIDE', source: 'guide-onboarding', accepted: undefined }), null)
  assert.equal(await db.associationMembership.count({ where: { userId: 4 } }), 0)
  const membership = await db.associationMembership.findUnique({ where: { userId_membershipYear: { userId: 3, membershipYear: year } } })
  assert.equal(membership.amountCents, 0)
  assert.equal(membership.source, 'previous-consent')
})

test('une nouvelle acceptation du moniteur utilise le montant courant sans créer de doublon annuel', async () => {
  const year = new Date().getFullYear()
  await db.associationMembership.create({ data: { userId: 5, membershipYear: year, amountCents: 0, currency: 'EUR', roleSnapshot: 'GUIDE', source: 'previous-consent' } })
  await recordAssociationMembership(db, { userId: 5, role: 'GUIDE', source: 'guide-onboarding', accepted: true })
  const memberships = await db.associationMembership.findMany({ where: { userId: 5 } })
  assert.equal(memberships.length, 1)
  assert.equal(memberships[0].amountCents, 5000)
  assert.equal(memberships[0].source, 'guide-onboarding')
})
