import type { GooglePlaceReview, GooglePlaceSummary } from '../../shared/types/google-place'

const googlePlaceCache = new Map<string, { expiresAt: number; value: GooglePlaceSummary | null }>()
const GOOGLE_PLACE_CACHE_TTL_MS = 1000 * 60 * 30

const asNonEmptyString = (value: unknown) => typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
const publicUrl = (value: unknown) => {
  try {
    const url = new URL(asNonEmptyString(value) || '')
    return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null
  } catch { return null }
}

export const googlePlaceLinks = (placeId?: string | null, fallbackUrl?: string | null) => {
  const id = asNonEmptyString(placeId)
  const fallback = publicUrl(fallbackUrl)
  const placeUrl = id ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(id)}&query_place_id=${encodeURIComponent(id)}` : fallback
  let url = placeUrl
  let writeReviewUrl = id ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(id)}` : null
  if (fallback) {
    const parsed = new URL(fallback)
    if (parsed.hostname === 'g.page' && /\/review\/?$/.test(parsed.pathname)) {
      writeReviewUrl ||= fallback
      parsed.pathname = parsed.pathname.replace(/\/review\/?$/, '')
      url = id ? placeUrl : parsed.toString()
    }
  }
  return { url, writeReviewUrl, reviewsUrl: url }
}

export const extractGooglePlaceId = (input?: string | null) => {
  const value = asNonEmptyString(input)
  if (!value) return null

  try {
    const url = new URL(value)
    const queryPlaceId = asNonEmptyString(url.searchParams.get('query_place_id')) || asNonEmptyString(url.searchParams.get('placeid'))
    if (queryPlaceId) return queryPlaceId

    const q = asNonEmptyString(url.searchParams.get('q'))
    if (q?.startsWith('place_id:')) {
      return q.slice('place_id:'.length).trim() || null
    }
  } catch {
    // Fall through and try raw patterns below.
  }

  const placeIdMatch = value.match(/place_id:([A-Za-z0-9_-]+)/i) || value.match(/query_place_id=([A-Za-z0-9_-]+)/i)
  return placeIdMatch?.[1] || null
}

export const fetchGooglePlaceSummary = async ({
  apiKey,
  placeId,
  fallbackUrl,
}: {
  apiKey?: string | null
  placeId?: string | null
  fallbackUrl?: string | null
}): Promise<GooglePlaceSummary | null> => {
  const normalizedPlaceId = asNonEmptyString(placeId)
  const normalizedApiKey = asNonEmptyString(apiKey)
  const normalizedFallbackUrl = publicUrl(fallbackUrl)
  const links = googlePlaceLinks(normalizedPlaceId, normalizedFallbackUrl)
  const fallback: GooglePlaceSummary | null = links.url ? { ...links, rating: null, reviewCount: null, reviews: [] } : null

  if (!normalizedPlaceId || !normalizedApiKey) {
    return fallback
  }

  const cacheKey = `${normalizedPlaceId}:${normalizedFallbackUrl || ''}`
  const cached = googlePlaceCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value
  }

  try {
    const response = await $fetch<any>(`https://places.googleapis.com/v1/places/${encodeURIComponent(normalizedPlaceId)}`, {
      headers: {
        'X-Goog-Api-Key': normalizedApiKey,
        'X-Goog-FieldMask': 'id,googleMapsUri,googleMapsLinks,rating,userRatingCount,reviews',
      },
      query: { languageCode: 'fr' },
      timeout: 5000,
    })

    const reviews = Array.isArray(response?.reviews)
      ? response.reviews
          .map((review: any) => {
            const text = asNonEmptyString(review?.text?.text) || asNonEmptyString(review?.originalText?.text)
            if (!text) return null
            return {
              authorName: asNonEmptyString(review?.authorAttribution?.displayName),
              authorUrl: publicUrl(review?.authorAttribution?.uri),
              authorPhotoUrl: publicUrl(review?.authorAttribution?.photoUri),
              rating: typeof review?.rating === 'number' ? review.rating : null,
              relativeTime: asNonEmptyString(review?.relativePublishTimeDescription),
              publishedAt: asNonEmptyString(review?.publishTime),
              visitDate: Number.isInteger(review?.visitDate?.year) && review.visitDate.year > 0 && review.visitDate.year <= 9999 && Number.isInteger(review?.visitDate?.month) && review.visitDate.month >= 1 && review.visitDate.month <= 12
                ? `${String(review.visitDate.year).padStart(4, '0')}-${String(review.visitDate.month).padStart(2, '0')}` : null,
              url: publicUrl(review?.googleMapsUri),
              text,
            }
          })
          .filter(Boolean)
          .slice(0, 3) as GooglePlaceReview[]
      : []

    const value: GooglePlaceSummary = {
      url: publicUrl(response?.googleMapsLinks?.placeUri) || publicUrl(response?.googleMapsUri) || links.url,
      writeReviewUrl: publicUrl(response?.googleMapsLinks?.writeAReviewUri) || links.writeReviewUrl,
      reviewsUrl: publicUrl(response?.googleMapsLinks?.reviewsUri) || publicUrl(response?.googleMapsUri) || links.reviewsUrl,
      rating: typeof response?.rating === 'number' ? response.rating : null,
      reviewCount: typeof response?.userRatingCount === 'number' ? response.userRatingCount : null,
      reviews,
    }

    googlePlaceCache.set(cacheKey, {
      expiresAt: Date.now() + GOOGLE_PLACE_CACHE_TTL_MS,
      value,
    })

    return value
  } catch (error) {
    console.error('Failed to fetch Google Place summary', {
      placeId: normalizedPlaceId,
      statusCode: (error as { statusCode?: number })?.statusCode,
    })

    const value = fallback

    googlePlaceCache.set(cacheKey, {
      expiresAt: Date.now() + GOOGLE_PLACE_CACHE_TTL_MS,
      value,
    })

    return value
  }
}
