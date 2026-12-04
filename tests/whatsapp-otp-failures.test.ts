import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { after, before, beforeEach, test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

// TSX_TSCONFIG_PATH=.nuxt/tsconfig.server.json node --import tsx --test tests/whatsapp-otp-failures.test.ts
// Base jetable et transport simulé : aucun OTP réel n'est envoyé.
const directory = mkdtempSync(join(tmpdir(), 'bdk-otp-failures-'))
let db: any
let guide: typeof import('../server/utils/whatsapp-guide-otp')
let climber: typeof import('../server/utils/whatsapp-climber-otp')
let sender: typeof import('../server/utils/whatsapp-otp')
let webhook: (event: any) => Promise<any>
const originalFetch = globalThis.fetch
const originalError = console.error
const originalInfo = console.info
let errorLogs: any[][] = []
let infoLogs: any[][] = []
let payloads: any[] = []

const billingError = {
  code: 131042, title: 'Business eligibility payment issue',
  message: 'Payment method error', error_data: { details: 'Credit card has expired.' },
}
const statusPayload = (id: string, status = 'failed') => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ value: { statuses: [{ id, status, timestamp: String(Math.floor(Date.now() / 1000)), ...(status === 'failed' ? { errors: [billingError] } : {}) }] } }] }],
})

before(async () => {
  for (const key of ['VERCEL', 'VERCEL_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'LIBSQL_URL', 'LIBSQL_AUTH_TOKEN']) delete process.env[key]
  const databasePath = join(directory, 'test.db')
  process.env.DATABASE_URL = `file:${databasePath}`
  const sqlite = new Database(databasePath)
  const migrationRoot = new URL('../prisma/migrations/', import.meta.url)
  for (const name of readdirSync(migrationRoot).sort()) {
    if (name === 'migration_lock.toml') continue
    sqlite.exec(readFileSync(new URL(`${name}/migration.sql`, migrationRoot), 'utf8'))
  }
  sqlite.close()
  Object.assign(globalThis, {
    defineEventHandler: (handler: any) => handler,
    readRawBody: async (event: any) => JSON.stringify(event.payload),
    getHeader: (event: any) => event.signature ?? `sha256=${crypto.createHmac('sha256', 'test-app-secret').update(JSON.stringify(event.payload)).digest('hex')}`,
    createError: (options: any) => Object.assign(new Error(options.statusMessage), options),
  })
  // Initialiser Prisma sur la base jetable avant de simuler le mode Vercel.
  db = await (await import('../server/utils/prisma')).prisma()
  guide = await import('../server/utils/whatsapp-guide-otp')
  climber = await import('../server/utils/whatsapp-climber-otp')
  sender = await import('../server/utils/whatsapp-otp')
  webhook = (await import('../server/api/meta/whatsapp/webhook.post')).default as any
  await db.user.createMany({ data: [
    { email: 'guide@example.test', role: 'GUIDE', phoneNumber: '+33600000001' },
    { email: 'climber@example.test', role: 'CLIMBER', phoneNumber: '+33600000002' },
  ] })
})

beforeEach(async () => {
  await db.whatsAppOtpChallenge.deleteMany()
  process.env.VERCEL_ENV = 'production'
  process.env.WHATSAPP_CLOUD_TOKEN = 'test-secret-token'
  process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-phone-id'
  process.env.WHATSAPP_APP_SECRET = 'test-app-secret'
  delete process.env.WHATSAPP_OTP_TEMPLATE_BUTTON_SUB_TYPE
  errorLogs = []
  infoLogs = []
  payloads = []
  console.error = (...args) => { errorLogs.push(args) }
  console.info = (...args) => { infoLogs.push(args) }
  globalThis.fetch = async (_url, input) => {
    payloads.push(JSON.parse(String(input?.body)))
    assert.ok(input?.signal, 'Un délai maximum doit borner la requête Meta.')
    return new Response(JSON.stringify({ messages: [{ id: `wamid.test-${payloads.length}` }] }), { status: 200 })
  }
})

after(async () => {
  globalThis.fetch = originalFetch
  console.error = originalError
  console.info = originalInfo
  await db?.$disconnect()
  rmSync(directory, { recursive: true, force: true })
})

test('paiement expiré après HTTP 200 : Error Vercel et SEND_FAILED pour moniteur et grimpeur', async () => {
  for (const [request, phoneNumber] of [
    [guide.requestGuideWhatsappOtp, '+33600000001'],
    [climber.requestClimberWhatsappOtp, '+33600000002'],
  ] as const) {
    const result = await request({ phoneNumber })
    assert.equal('devCode' in result, false)
    const accepted = await db.whatsAppOtpChallenge.findUnique({ where: { publicToken: result.token } })
    assert.equal(accepted.messageStatus, 'accepted')
    assert.equal(accepted.status, 'PENDING')
    assert.deepEqual(await webhook({ payload: statusPayload(accepted.messageId) }), { ok: true })
    const failed = await db.whatsAppOtpChallenge.findUnique({ where: { id: accepted.id } })
    assert.equal(failed.status, 'SEND_FAILED')
    assert.equal(failed.messageStatus, 'failed')
    assert.match(failed.failureReason, /131042/)
    assert.match(failed.failureReason, /Credit card has expired/)
  }
  const failures = errorLogs.filter(([label]) => label === '[meta-whatsapp-webhook] delivery_failed')
  assert.equal(failures.length, 2)
  assert.equal(failures[0][1].errors[0].code, 131042)
  assert.ok(!infoLogs.some(([label]) => /delivery_failed|raw_payload/.test(label)))
  for (const payload of payloads) {
    assert.ok(!JSON.stringify([...errorLogs, ...infoLogs]).includes(payload.template.components[0].parameters[0].text), 'Les logs ne doivent pas contenir le code OTP.')
  }
})

test('un refus asynchrone inconnu est aussi remonté en Error, avant toute correspondance en base', async () => {
  await webhook({ payload: statusPayload('wamid.unmatched') })
  assert.equal(errorLogs[0][0], '[meta-whatsapp-webhook] delivery_failed')
  assert.equal(errorLogs[0][1].messageId, 'wamid.unmatched')
})

test('les erreurs globales et celles des messages entrants sont remontées en Error', async () => {
  await webhook({ payload: { object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
    errors: [billingError], messages: [{ id: 'wamid.incoming', errors: [{ code: 131051, message: 'Unsupported message type' }] }],
  } }] }] } })
  assert.deepEqual(errorLogs.map(([label]) => label), ['[meta-whatsapp-webhook] provider_error', '[meta-whatsapp-webhook] message_error'])
})

test('un refus de paiement HTTP est journalisé en Error et ne déclenche pas de second envoi', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return new Response(JSON.stringify({ error: billingError }), { status: 400 })
  }
  await assert.rejects(() => guide.requestGuideWhatsappOtp({ phoneNumber: '+33600000001' }), (error: any) => error.statusCode === 502)
  assert.equal(calls, 1)
  assert.ok(errorLogs.some(([label]) => label === '[whatsapp-guide-otp] send_failed'))
  const failed = await db.whatsAppOtpChallenge.findFirst()
  assert.equal(failed.status, 'SEND_FAILED')
  assert.match(failed.failureReason, /131042/)
  assert.ok(!JSON.stringify(errorLogs).includes('test-secret-token'))
})

test('une panne réseau ne laisse pas de challenge PENDING dans les deux parcours', async () => {
  globalThis.fetch = async () => { throw new Error('network unavailable') }
  await assert.rejects(() => guide.requestGuideWhatsappOtp({ phoneNumber: '+33600000001' }), (error: any) => error.statusCode === 502)
  await assert.rejects(() => climber.requestClimberWhatsappOtp({ phoneNumber: '+33600000002' }), (error: any) => error.statusCode === 502)
  assert.ok((await db.whatsAppOtpChallenge.findMany()).every((challenge: any) => challenge.status === 'SEND_FAILED'))
  assert.equal(errorLogs.filter(([label]) => label === '[whatsapp-otp] transport_failed').length, 2)
  assert.ok(errorLogs.some(([label]) => label === '[whatsapp-climber-otp] send_failed'))
})

test('la configuration manquante et les réponses HTTP 200 invalides ne passent pas silencieusement', async () => {
  delete process.env.WHATSAPP_CLOUD_TOKEN
  const missing = await sender.sendOtpViaWhatsapp('+33600000001', '123456')
  assert.equal(missing.ok, false)
  assert.equal(errorLogs[0][0], '[whatsapp-otp] not_configured')
  process.env.WHATSAPP_CLOUD_TOKEN = 'test-secret-token'
  globalThis.fetch = async () => new Response('{}', { status: 200 })
  const malformed = await sender.sendOtpViaWhatsapp('+33600000001', '123456')
  assert.equal(malformed.ok, false)
  assert.ok(errorLogs.some(([label]) => label === '[whatsapp-otp] invalid_provider_response'))
})

test('la correction des paramètres du bouton OTP reste possible', async () => {
  let calls = 0
  globalThis.fetch = async (_url, input) => {
    calls++
    if (calls === 1) return new Response(JSON.stringify({ error: { code: 132000, message: 'Missing button parameter' } }), { status: 400 })
    const payload = JSON.parse(String(input?.body))
    assert.equal(payload.template.components[1].sub_type, 'url')
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.button-corrected' }] }), { status: 200 })
  }
  assert.equal((await sender.sendOtpViaWhatsapp('+33600000001', '123456')).ok, true)
  assert.equal(calls, 2)
})

test('une livraison réussie ne crée pas de faux log Error', async () => {
  const result = await guide.requestGuideWhatsappOtp({ phoneNumber: '+33600000001' })
  const challenge = await db.whatsAppOtpChallenge.findUnique({ where: { publicToken: result.token } })
  await webhook({ payload: statusPayload(challenge.messageId, 'delivered') })
  assert.equal((await db.whatsAppOtpChallenge.findUnique({ where: { id: challenge.id } })).messageStatus, 'delivered')
  assert.deepEqual(errorLogs, [])
})

test('un webhook non authentifié ne peut pas produire une fausse alerte de paiement', async () => {
  await assert.rejects(() => webhook({ payload: statusPayload('wamid.fake'), signature: 'sha256=00' }), (error: any) => error.statusCode === 401)
  assert.ok(!errorLogs.some(([label]) => label === '[meta-whatsapp-webhook] delivery_failed'))
})
