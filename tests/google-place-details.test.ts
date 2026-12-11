import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { extractGooglePlaceId, fetchGooglePlaceSummary, googlePlaceLinks } from '../server/utils/google-place-details'

let requests: { url: string; options: any }[] = []
beforeEach(() => {
  requests = []
  Object.assign(globalThis, { $fetch: async (url: string, options: any) => { requests.push({ url, options }); return {} } })
})

test('les liens vers une fiche et l’ajout d’avis fonctionnent aussi sans clé Places', async () => {
  const review = 'https://g.page/r/exemple/review'
  const result = await fetchGooglePlaceSummary({ fallbackUrl: review })
  assert.equal(result?.url, 'https://g.page/r/exemple')
  assert.equal(result?.writeReviewUrl, review)
  assert.equal(result?.reviewsUrl, result?.url)
  assert.equal(result?.rating, null)
  assert.deepEqual(result?.reviews, [])
  const byId = await fetchGooglePlaceSummary({ placeId: 'ChIJexemple' })
  assert.equal(new URL(byId!.url!).searchParams.get('query_place_id'), 'ChIJexemple')
  assert.equal(new URL(byId!.writeReviewUrl!).searchParams.get('placeid'), 'ChIJexemple')
  assert.equal(requests.length, 0)
})

test('l’identifiant est extrait des liens Maps et d’ajout d’avis ; les URL non web sont écartées', async () => {
  for (const url of ['https://www.google.com/maps/search/?query_place_id=ChIJexample', 'https://maps.google.com/?q=place_id:ChIJexample', 'https://search.google.com/local/writereview?placeid=ChIJexample']) assert.equal(extractGooglePlaceId(url), 'ChIJexample')
  assert.equal(extractGooglePlaceId('https://g.page/r/example/review'), null)
  assert.deepEqual(googlePlaceLinks(null, 'javascript:alert(1)'), { url: null, reviewsUrl: null, writeReviewUrl: null })
  assert.equal(await fetchGooglePlaceSummary({ fallbackUrl: 'mailto:guide@example.test' }), null)
})

test('les avis conservent les textes, auteurs, sources et dates Google dans l’ordre fourni', async () => {
  const reviews = [
    { rating: 4, text: { text: 'Expérience fidèle à mes attentes.' }, authorAttribution: { displayName: 'Camille', uri: 'https://www.google.com/maps/contrib/1', photoUri: 'https://example.test/avatar.png' }, googleMapsUri: 'https://www.google.com/maps/reviews/1', relativePublishTimeDescription: 'il y a deux mois', publishTime: '2026-10-10T12:00:00Z', visitDate: { year: 2026, month: 10 } },
    { rating: 5, originalText: { text: 'Un super moment en falaise.' }, authorAttribution: { displayName: 'Alex' }, publishTime: '2026-12-01T12:00:00Z', visitDate: { year: 2026, month: 13 } },
    { rating: 5, text: { text: '   ' } },
    { rating: 3, text: { text: 'Une belle découverte.' }, authorAttribution: { uri: 'javascript:alert(1)' } },
    { rating: 5, text: { text: 'Quatrième commentaire.' } },
  ]
  const payload = { rating: 4.8, userRatingCount: 48, googleMapsUri: 'https://www.google.com/maps?cid=1', googleMapsLinks: { placeUri: 'https://www.google.com/maps?cid=2', writeAReviewUri: 'https://search.google.com/local/writereview?placeid=ChIJsuccess', reviewsUri: 'https://www.google.com/maps?cid=2&reviews=1' }, reviews }
  Object.assign(globalThis, { $fetch: async (url: string, options: any) => { requests.push({ url, options }); return payload } })
  const result = await fetchGooglePlaceSummary({ apiKey: 'test-key', placeId: 'ChIJsuccess', fallbackUrl: 'https://g.page/r/example/review' })
  assert.equal(result?.rating, 4.8); assert.equal(result?.reviewCount, 48)
  assert.equal(result?.url, payload.googleMapsLinks.placeUri)
  assert.equal(result?.writeReviewUrl, payload.googleMapsLinks.writeAReviewUri)
  assert.equal(result?.reviewsUrl, payload.googleMapsLinks.reviewsUri)
  assert.deepEqual(result?.reviews.map(review => review.text), ['Expérience fidèle à mes attentes.', 'Un super moment en falaise.', 'Une belle découverte.'])
  assert.equal(result?.reviews[0]?.authorUrl, reviews[0].authorAttribution.uri)
  assert.equal(result?.reviews[0]?.authorPhotoUrl, reviews[0].authorAttribution.photoUri)
  assert.equal(result?.reviews[0]?.url, reviews[0].googleMapsUri)
  assert.equal(result?.reviews[0]?.visitDate, '2026-10')
  assert.equal(result?.reviews[1]?.visitDate, null)
  assert.equal(result?.reviews[2]?.authorUrl, null)
  assert.equal(requests[0]?.options.query.languageCode, 'fr')
  assert.equal(requests[0]?.options.timeout, 5000)
  assert.match(requests[0]?.options.headers['X-Goog-FieldMask'], /googleMapsLinks/)
  await fetchGooglePlaceSummary({ apiKey: 'test-key', placeId: 'ChIJsuccess', fallbackUrl: 'https://g.page/r/example/review' })
  assert.equal(requests.length, 1)
})

test('une panne Google conserve les liens sans inventer de note et sans exposer la clé dans les logs', async () => {
  Object.assign(globalThis, { $fetch: async () => { throw Object.assign(new Error('request with secret-key'), { statusCode: 403 }) } })
  const logs: unknown[][] = []
  const original = console.error
  console.error = (...args) => { logs.push(args) }
  try {
    const result = await fetchGooglePlaceSummary({ apiKey: 'secret-key', placeId: 'ChIJfailure' })
    assert.ok(result?.url); assert.ok(result?.writeReviewUrl)
    assert.equal(result?.rating, null); assert.equal(result?.reviewCount, null)
    assert.deepEqual(result?.reviews, [])
    assert.equal(logs.length, 1)
    assert.equal(JSON.stringify(logs).includes('secret-key'), false)
    assert.equal((logs[0]?.[1] as any).statusCode, 403)
  } finally { console.error = original }
})
