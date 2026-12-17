import { isFixedBundle, bundleRegistrationOpen, bundleReservedPlaces } from '~~/shared/utils/outing-bundle'
import { prisma } from "../../utils/prisma"
import { sanitizePublicImageUrl, sanitizePublicImageVariants } from "../../utils/public-image"
import { extractGooglePlaceId, fetchGooglePlaceSummary } from "../../utils/google-place-details"
import { getGuideBusinessSummary } from "../../utils/guide-business"
import { buildGuideSlug } from "~~/shared/utils/guide-slug"
import { getPublicFutureSessionThreshold, isPublicFutureSession } from "~~/shared/utils/public-stage-sessions"
import { articleMarkdownExcerpt } from "~~/shared/utils/article-content"
import { hasBookableWindows } from "~~/shared/utils/outing-availability"

const normalizeStringList = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    : []

const findNextSession = (sessions: any[]) => {
  const thresholdMs = getPublicFutureSessionThreshold().getTime()

  const future = (sessions ?? [])
    .filter((s: any) => s?.dateDebut && !s.inscriptionForfait)
    .map((s: any) => ({ ...s, _ts: new Date(s.dateDebut).getTime() }))
    .filter((s: any) => !Number.isNaN(s._ts) && s._ts >= thresholdMs)
    .sort((a: any, b: any) => a._ts - b._ts)

  if (!future.length) return null
  const best = { ...future[0] }
  delete best._ts
  return best
}

const isStageSoldOut = (sessions: any[], placesMax?: number | null) => {
  const futureSessions = (sessions ?? []).filter((session: any) => isPublicFutureSession(session))
  const capacity = Number(placesMax ?? 0)
  if (!capacity || !futureSessions.length) return false
  return futureSessions.every((session: any) => Number(session?.placesReservees ?? 0) >= capacity)
}

const mapAventureForGuide = (a: any, onDemandAvailable: boolean) => {
  const coverImageUrl = sanitizePublicImageUrl(a.coverImageUrl, { allowInline: true })
  const coverImageVariants = sanitizePublicImageVariants(a.coverImageVariants, { allowInline: true })
  const nextSession = findNextSession(a.sessions ?? [])
  return {
    id: a.id,
    slug: a.slug,
    estPublie: a.estPublie,
    titre: a.titre,
    sousTitre: a.sousTitre,
    discipline: a.discipline,
    offreType: a.offreType,
    nombreSeances: a.nombreSeances,
    formatSeance: a.formatSeance,
    forfaitDebut: a.forfaitDebut,
    forfaitFin: a.forfaitFin,
    periodeJours: a.periodeJours,
    placesMin: a.placesMin,
    placesMax: a.placesMax,
    bundleRegistrationAvailable: bundleRegistrationOpen(a),
    onDemandAvailable: !isFixedBundle(a) && a.onDemandEnabled !== false && onDemandAvailable,
    lieuLabel: a.lieuLabel,
    jours: a.jours,
    prixParPersonne: a.prixParPersonne,
    coverImageUrl,
    coverImageVariants,
    estComplet: isFixedBundle(a) ? bundleReservedPlaces(a.sessions) >= a.placesMax : isStageSoldOut(a.sessions ?? [], a.placesMax),
    sessions: (a.sessions ?? []).filter((session: any) => !session.inscriptionForfait).map((session: any) => ({
      id: session.id,
      dateDebut: session.dateDebut,
      dateFin: session.dateFin,
      placesTotales: session.placesTotales,
      placesReservees: session.placesReservees,
      prixSpecifique: session.prixSpecifique,
      statut: session.statut,
    })),
    nextSession: nextSession
      ? {
          dateDebut: nextSession.dateDebut,
          dateFin: nextSession.dateFin,
        }
      : null,
  }
}

export default defineEventHandler(async (event) => {
  const runtimeConfig = useRuntimeConfig(event)
  const slug = event.context.params?.slug
  const normalizedSlug = typeof slug === "string" ? slug.toLowerCase() : null

  if (!normalizedSlug) {
    throw createError({
      statusCode: 400,
      statusMessage: "Slug manquant",
    })
  }

  const db = await prisma()

  let guide = null
  const numericId = Number(normalizedSlug)
  if (!Number.isNaN(numericId)) {
    guide = await db.user.findUnique({
      where: { id: numericId },
      include: { guideProfile: true, calendarConnection: { select: { availability: true } } },
    })
  }

  if (!guide) {
    const candidateGuides = await db.user.findMany({
      where: {
        role: "GUIDE",
      },
      include: { guideProfile: true, calendarConnection: { select: { availability: true } } },
    })
    guide =
      candidateGuides.find(
        (candidate) => buildGuideSlug(candidate.firstName, candidate.lastName, candidate.id) === normalizedSlug,
      ) || null
  }

  if (!guide || guide.role !== "GUIDE") {
    throw createError({
      statusCode: 404,
      statusMessage: "Moniteur introuvable",
    })
  }

  const [aventures, articles] = await Promise.all([
    db.aventure.findMany({
      where: { guideId: guide.id, estPublie: true },
      include: {
        sessions: {
          where: { OR: [{ inscriptionForfait: false, dateDebut: { gte: getPublicFutureSessionThreshold() } }, { inscriptionForfait: true, dateFin: { gte: getPublicFutureSessionThreshold() } }], statut: { in: ['OUVERT', 'COMPLET'] } },
          orderBy: { dateDebut: 'asc' },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.article.findMany({
      where: { authorId: guide.id, isPublished: true, publishedAt: { not: null } },
      select: {
        id: true,
        slug: true,
        title: true,
        coverImageUrl: true,
        coverImageVariants: true,
        content: true,
        publishedAt: true,
      },
      orderBy: { publishedAt: "desc" },
    }),
  ])

  const allSessions = aventures.flatMap((a) => (a.sessions || []).filter(session => !session.inscriptionForfait))
  const onDemandAvailable = hasBookableWindows(guide.calendarConnection?.availability)
  const nextSessionDate = findNextSession(allSessions)?.dateDebut ?? null
  const firstAventureWithCover = aventures.find((a) => sanitizePublicImageUrl(a.coverImageUrl, { allowInline: true }))
  const profileImageUrl = sanitizePublicImageUrl(guide.guideProfile?.profileImageUrl, { allowInline: true })
  const profileImageVariants = sanitizePublicImageVariants(guide.guideProfile?.profileImageVariants, { allowInline: true })
  const firstAventureCoverUrl = sanitizePublicImageUrl(firstAventureWithCover?.coverImageUrl, { allowInline: true })
  const firstAventureCoverVariants = sanitizePublicImageVariants(firstAventureWithCover?.coverImageVariants, { allowInline: true })

  const uniqueDisciplines = Array.from(
    new Set(
      aventures
        .map((a) => a.discipline)
        .filter((value): value is string => typeof value === "string" && value.length > 0),
    ),
  )
  const manualBusinessUrl = guide.guideProfile?.googleBusinessUrl || null
  const googlePlaceId = guide.guideProfile?.googlePlaceId || extractGooglePlaceId(manualBusinessUrl)
  const googleBusiness = await getGuideBusinessSummary(guide.id) || await fetchGooglePlaceSummary({
    apiKey: runtimeConfig.googlePlacesApiKey,
    placeId: googlePlaceId,
    fallbackUrl: manualBusinessUrl,
  })
  const googleBusinessUrl = googleBusiness?.url || manualBusinessUrl

  const moniteur = {
    id: guide.id,
    slug: buildGuideSlug(guide.firstName, guide.lastName, guide.id),
    firstName: guide.firstName,
    lastName: guide.lastName,
    fullName: [guide.firstName, guide.lastName].filter(Boolean).join(" ") || null,
    gender: guide.guideProfile?.gender || null,
    department: guide.department,
    bio: guide.guideProfile?.bio || null,
    baseLocation: guide.guideProfile?.baseLocation || null,
    baseLatitude: guide.guideProfile?.baseLatitude ?? null,
    baseLongitude: guide.guideProfile?.baseLongitude ?? null,
    serviceAreas: normalizeStringList(guide.guideProfile?.serviceAreas),
    instagramUrl: guide.guideProfile?.instagramUrl || null,
    googleBusinessUrl,
    googleBusiness,
    professionalCardNumber: guide.guideProfile?.professionalCardNumber || null,
    profileImageUrl,
    profileImageVariants,
    heroImageUrl:
      profileImageUrl ||
      firstAventureCoverUrl ||
      "/images/escalade-grande-voie-calanques.jpg",
    heroImageVariants:
      profileImageVariants ||
      firstAventureCoverVariants ||
      null,
    stats: {
      aventuresPubliees: aventures.length,
      sessionsPlanifiees: allSessions.length,
      prochaineDate: nextSessionDate,
    },
    disciplines: uniqueDisciplines,
  }

  return {
    moniteur,
    aventures: aventures.map(aventure => mapAventureForGuide(aventure, onDemandAvailable)),
    articles: articles.map(article => ({
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: articleMarkdownExcerpt(article.content),
      coverImageUrl: sanitizePublicImageUrl(article.coverImageUrl, { allowInline: true }),
      coverImageVariants: sanitizePublicImageVariants(article.coverImageVariants, { allowInline: true }),
      publishedAt: article.publishedAt,
      author: {
        name: moniteur.fullName || "La Brigade du kiff",
        profileImageUrl,
        profileImageVariants,
      },
    })),
  }
})
