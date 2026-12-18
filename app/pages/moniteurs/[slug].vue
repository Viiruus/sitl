<template>
  <div class="relative isolate min-h-screen overflow-hidden bg-brand-950 text-white">
    <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[42rem] bg-gradient-to-b from-brand-900/40 to-transparent" aria-hidden="true" />

    <div class="relative z-10 flex min-h-screen flex-col pt-24 sm:pt-28">
      <AppHeader />

      <main class="mx-auto w-full max-w-[90rem] flex-1 px-4 sm:px-6 lg:px-8">
        <section id="presentation" class="scroll-mt-28 pb-5 pt-4 sm:pt-6" aria-labelledby="guide-name" data-guide-presentation>
          <div class="grid gap-6 rounded-3xl border border-white/15 bg-brand-900/30 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8">
              <div class="grid self-start items-stretch gap-5 sm:grid-cols-[12rem_minmax(0,1fr)]" data-guide-summary>
                <div class="relative h-52 w-48 overflow-hidden rounded-2xl bg-brand-900 sm:h-auto sm:min-h-64 sm:w-full">
                  <img
                    class="absolute inset-0 h-full w-full object-cover"
                    data-guide-portrait
                    :src="moniteurPortrait"
                    :srcset="moniteurPortraitSrcset"
                    :alt="moniteurName || moniteurLocalLabel"
                    decoding="async"
                    sizes="192px"
                    loading="eager"
                  />
                </div>
                <div class="flex min-w-0 flex-col items-start" data-guide-identity>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <p class="text-sm font-medium text-secondaryBrand-300">{{ moniteurRoleLabelCapitalized }} d’escalade</p>
                    <NuxtLink
                      v-if="moniteurProfessionalCardUrl"
                      :to="moniteurProfessionalCardUrl"
                      target="_blank"
                      rel="noopener"
                      class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-brand-100 transition hover:border-secondaryBrand-300/50 hover:text-secondaryBrand-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300"
                    ><span aria-hidden="true">📜</span> Diplômes et carte professionnelle</NuxtLink>
                  </div>
                  <h1 id="guide-name" class="mt-1 break-words text-2xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
                    {{ moniteurName || moniteurLocalLabel }}
                  </h1>
                  <p class="mt-2 text-sm text-brand-100/85 sm:text-base">
                    <span class="text-brand-200/70">Camp de base</span> · {{ locationLabel }}
                  </p>
                  <GuideFranceLocator
                    class="relative mt-2 h-28 w-32 sm:h-0 sm:min-h-20 sm:w-full sm:flex-1 [&>svg]:absolute [&>svg]:inset-y-0 [&>svg]:left-0 [&>svg]:h-full [&>svg]:w-auto"
                    :department="moniteur?.department"
                    :latitude="moniteur?.baseLatitude"
                    :longitude="moniteur?.baseLongitude"
                    :location-label="locationLabel"
                    data-guide-locator
                  />
                </div>
                <div v-if="serviceAreas.length || baseDepartmentLinks.length" class="text-sm leading-6 sm:col-span-2" data-guide-service-areas>
                  <div v-if="serviceAreas.length">
                    <p class="font-semibold text-white">Où grimper ensemble ?</p>
                    <p class="mt-1 text-brand-100/80">{{ serviceAreas.join(' · ') }}</p>
                  </div>
                  <div v-if="baseDepartmentLinks.length" class="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    <NuxtLink
                      v-for="department in baseDepartmentLinks"
                      :key="department.code"
                      :to="department.path"
                      class="rounded font-medium text-secondaryBrand-300 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300"
                    >{{ department.label }}</NuxtLink>
                  </div>
                </div>
              </div>

              <div class="min-w-0 border-t border-white/10 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                <div class="text-base leading-7 text-brand-100/85" data-guide-bio>
                  <h2 class="mb-2 text-lg font-semibold text-white">Fais connaissance avec {{ moniteurContactFirstName }}</h2>
                  <p id="guide-bio" class="whitespace-pre-line">{{ moniteurBioText }}</p>
                  <button
                    v-if="moniteurHasLongBio"
                    type="button"
                    :aria-expanded="showFullBio"
                    aria-controls="guide-bio"
                    class="mt-2 rounded text-sm font-semibold text-secondaryBrand-300 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300"
                    @click="showFullBio = !showFullBio"
                  >{{ showFullBio ? 'Voir moins' : 'Voir plus' }}</button>
                </div>
                <section class="mt-5 rounded-3xl border border-white/15 bg-white/5 p-5 sm:p-6" aria-labelledby="guide-contact-title" data-guide-contact>
                  <h2 id="guide-contact-title" class="text-lg font-semibold text-white">Accompagnement personnalisé</h2>
                  <p class="mt-2 text-sm leading-6 text-white/85">
                    Une sortie privée, un projet d’escalade ou un programme d’entraînement ? Échange avec {{ moniteurContactFirstName }} pour construire un accompagnement sur mesure, adapté à tes envies, à ton niveau et à tes objectifs.
                  </p>
                  <button
                    type="button"
                    class="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#22c95e] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#25D366]"
                    @click="handleGuideContactClick"
                  >
                    <img src="~/assets/images/logo-whatsapp.png" alt="" class="h-5 w-5 object-contain" aria-hidden="true" />
                    Contacter {{ moniteurContactFirstName }}
                  </button>
                </section>
              </div>
          </div>

          <GuideGoogleReviews v-if="moniteurGoogleBusiness" :business="moniteurGoogleBusiness" class="mt-5" />
        </section>

        <section id="stages" class="scroll-mt-28 pb-14 sm:pb-20" aria-labelledby="guide-outings-title">
          <div class="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
            <div>
              <h2 id="guide-outings-title" class="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Les sorties de {{ moniteurContactFirstName }}</h2>
              <p class="mt-2 text-base leading-7 text-brand-100/80">Rejoins un départ programmé ou choisis la date qui te convient.</p>
            </div>
            <button
              type="button"
              class="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-left text-sm font-medium text-brand-100 transition hover:border-secondaryBrand-300 hover:text-secondaryBrand-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300 disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="guideNotificationLoading"
              @click="handleGuideStageNotificationClick"
            >
              <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17H9m10-2.5c-1.3-1.1-2-2.5-2-4.2V8a5 5 0 0 0-10 0v2.3c0 1.7-.7 3.1-2 4.2l-.5.4A1 1 0 0 0 5.1 17h13.8a1 1 0 0 0 .6-2.1l-.5-.4ZM10 20a2 2 0 0 0 4 0" /></svg>
              {{ guideNotificationLoading ? 'Inscription…' : 'Être notifié des prochaines sorties de ' + moniteurContactFirstName }}
            </button>
          </div>
          <p v-if="guideNotificationSuccess" class="mt-4 text-base font-medium text-secondaryBrand-200" role="status">{{ guideNotificationSuccess }}</p>
          <p v-else-if="guideNotificationError" class="mt-4 text-base font-medium text-red-300" role="alert">{{ guideNotificationError }}</p>

          <div v-if="pending" class="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-label="Chargement des sorties">
            <div v-for="n in 3" :key="n" class="h-64 animate-pulse rounded-2xl bg-white/5" />
          </div>
          <div v-else-if="outingGroups.length" class="mt-7">
            <nav v-if="outingGroups.length > 1" aria-label="Types de sorties" class="mb-8 flex flex-wrap gap-3">
              <a v-for="group in outingGroups" :key="group.id" :href="`#${group.id}`" class="flex items-center gap-3 rounded-xl border border-secondaryBrand-300/30 bg-secondaryBrand-300/10 px-4 py-3 text-sm font-semibold text-secondaryBrand-200 transition hover:bg-secondaryBrand-300/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">
                {{ group.title }} <span class="font-normal">{{ group.entries.length }}</span>
              </a>
            </nav>
            <div class="space-y-10 sm:space-y-12">
              <section v-for="group in outingGroups" :id="group.id" :key="group.id" class="scroll-mt-28" :aria-labelledby="`${group.id}-title`">
                <header class="mb-5 flex flex-wrap items-center gap-3 border-b border-white/10 pb-4">
                  <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-secondaryBrand-300/10 text-secondaryBrand-300" aria-hidden="true">
                    <svg v-if="group.kind === 'departure'" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-12 5h6" /></svg>
                    <svg v-else class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                  </span>
                  <h3 :id="`${group.id}-title`" class="text-xl font-semibold tracking-tight text-secondaryBrand-300 sm:text-2xl">{{ group.title }}</h3>
                  <span class="ml-auto text-sm text-brand-100/70">{{ group.entries.length }} {{ group.entries.length > 1 ? 'sorties' : 'sortie' }}</span>
                </header>
                <div class="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  <StageCard
                    v-for="entry in group.entries"
                    :key="entry.key"
                    :stage="profileOutingCard(entry.outing, entry.session)"
                    :session="entry.session"
                    heading-level="h4"
                    :show-guide="false"
                    image-sizes="(min-width: 1440px) 440px, (min-width: 1280px) 31vw, (min-width: 768px) 46vw, 100vw"
                    class="h-full"
                    data-guide-outing
                  >
                    <template v-if="entry.sessionCount > 1" #action-label>Voir les départs</template>
                    <template #departure-status>
                      <p class="mb-3 h-8 line-clamp-2 text-xs leading-4 text-brand-100/80">
                        <span v-if="entry.sessionCount > 1">{{ entry.sessionCount }} départs programmés · </span>
                        {{ entry.session ? departureProgress(entry.session.placesReservees || 0, entry.outing.placesMin || 1) : `Départ confirmé à partir de ${entry.outing.placesMin || 1} participant${(entry.outing.placesMin || 1) > 1 ? 's' : ''}.` }}
                      </p>
                    </template>
                  </StageCard>
                </div>
              </section>
            </div>
          </div>
          <div v-else-if="!pending" class="mt-8 rounded-2xl border border-dashed border-white/20 p-6 text-base leading-7 text-brand-100/80 sm:p-8">
            Ce moniteur n’a pas encore publié de sortie. Reviens bientôt ou contacte-le pour imaginer un projet sur mesure.
          </div>
          <div v-if="error" class="mt-6 rounded-2xl border border-red-500/40 bg-red-500/10 p-6 text-base text-red-100">Impossible de charger les données du moniteur pour le moment.</div>
        </section>

        <section id="articles" class="scroll-mt-28 border-t border-white/15 pb-16 pt-9 sm:pb-24 sm:pt-12" aria-labelledby="guide-articles-title">
          <p class="text-sm font-medium text-secondaryBrand-300">Carnet vertical</p>
          <h2 id="guide-articles-title" class="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Les récits de {{ moniteurContactFirstName }}</h2>
          <p class="mt-3 text-base leading-7 text-brand-100/80">Conseils, histoires de cordées et aventures vécues sur le terrain.</p>
          <ul v-if="articles.length" role="list" class="mt-7 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <li v-for="article in articles" :key="article.id"><ArticleCard :article="article" image-sizes="(min-width: 1440px) 440px, (min-width: 1280px) 31vw, (min-width: 768px) 46vw, 100vw" /></li>
          </ul>
          <p v-else class="mt-6 rounded-2xl border border-dashed border-white/20 p-6 text-base leading-7 text-brand-100/80">{{ moniteurName || moniteurRoleReference }} n’a pas encore publié de récit.</p>
        </section>
      </main>

      <AppFooter />
    </div>

    <teleport to="body">
      <transition name="fade">
        <div
          v-if="contactModalOpen"
          class="fixed inset-0 z-50 flex items-center justify-center px-4 py-10"
        >
          <div class="absolute inset-0 bg-black/70 backdrop-blur-sm" @click="closeGuideContactModal" />

          <div class="relative w-full max-w-2xl rounded-3xl border border-brand-800 bg-brand-900/95 p-6 shadow-2xl backdrop-blur md:p-8">
            <button
              type="button"
              class="absolute right-4 top-4 rounded-full border border-white/10 bg-white/5 p-2 text-white hover:bg-white/10"
              @click="closeGuideContactModal"
            >
              <span class="sr-only">Fermer</span>
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6l-12 12" />
              </svg>
            </button>

            <div class="space-y-3">
              <p class="text-[11px] uppercase tracking-[0.3em] text-secondaryBrand-300">
                Contact {{ moniteurRoleLabel }}
              </p>
              <h2 class="text-2xl font-semibold text-white">
                Envoyer un message WhatsApp à {{ moniteurContactFirstName }}
              </h2>
              <p class="max-w-xl text-sm text-brand-100/75">
                Ton message sera transmis {{ moniteurRoleDative }} via le WhatsApp de Brigade du kiff, avec ton prénom, ton nom et ton numéro.
              </p>
            </div>

            <form class="mt-6 space-y-4" @submit.prevent="submitGuideContact">
              <div class="space-y-2">
                <label class="block text-sm text-brand-100/80">Ta demande</label>
                <textarea
                  v-model="contactMessage"
                  rows="6"
                  maxlength="2000"
                  class="w-full rounded-2xl border border-brand-800 bg-brand-950/70 px-4 py-3 text-sm text-white placeholder:text-brand-200/40 focus:border-secondaryBrand-400 focus:outline-none"
                  placeholder="Exemple : Bonjour, je cherche une sortie grande voie en mai pour progresser en tête. Est-ce que tu proposes quelque chose d’adapté ?"
                ></textarea>
                <div class="flex items-center justify-between text-xs text-brand-200/65">
                  <span>Minimum 10 caractères.</span>
                  <span>{{ contactMessage.length }}/2000</span>
                </div>
              </div>

              <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  class="inline-flex items-center justify-center gap-3 rounded-full bg-[#25D366] px-5 py-3 text-sm font-semibold text-brand-950 shadow-lg shadow-[#25D366]/30 transition hover:translate-y-[-1px] hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
                  :disabled="contactSending || contactMessage.trim().length < 10"
                >
                  <span v-if="contactSending" class="h-4 w-4 animate-spin rounded-full border-2 border-brand-900 border-t-transparent" />
                  <span>{{ contactSending ? 'Envoi en cours…' : 'Envoyer la demande' }}</span>
                </button>
                <button
                  type="button"
                  class="inline-flex items-center justify-center rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-white/80 transition hover:bg-white/5"
                  @click="closeGuideContactModal"
                >
                  Annuler
                </button>
              </div>

              <p v-if="contactSuccess" class="text-sm text-secondaryBrand-200">
                {{ contactSuccess }}
              </p>
              <p v-if="contactError" class="text-sm text-red-300">
                {{ contactError }}
              </p>
            </form>
          </div>
        </div>
      </transition>
    </teleport>
  </div>
</template>

<script setup lang="ts">
import { isFixedBundle } from '~~/shared/utils/outing-bundle'
import GuideGoogleReviews from '~/components/GuideGoogleReviews.vue'
import { buildStoredSrcset, normalizeStoredVariants, resolveStoredImageSrc } from '~/composables/useStoredImageVariants'
import { getGuideRoleDativeLabel, getGuideRoleLabel, getGuideRoleLabelWithArticle, getGuideRoleReferenceLabel } from '~~/shared/utils/guide-gender'
import { getPublicFutureSessionThresholdMs } from '~~/shared/utils/public-stage-sessions'
import { departureProgress } from '~~/shared/utils/outing-availability'
import { disciplineHubPath, guideServesDepartment } from '~~/shared/utils/seo-hubs'
import { escaladeDepartmentEntries } from '~~/shared/data/escalade-departments'
import { resolvePublicSiteUrl } from '~~/shared/utils/site-url'

const route = useRoute()
const router = useRouter()
const runtimeConfig = useRuntimeConfig()
const slug = computed(() => route.params.slug as string)
const { loggedIn, user, fetch: fetchUserSession } = useUserSession()
const { openModal } = useAuthModal()
const pendingGuideContactPathKey = 'bdk_pending_guide_contact_path'
const pendingGuideStageNotificationKey = 'bdk_pending_guide_stage_notification'

const { data, pending, error } = await useAsyncData(
  () => `public-guide-profile-${slug.value}`,
  () => $fetch(`/api/moniteurs/${slug.value}`),
)

if (error.value) {
  throw createError({
    statusCode: error.value.statusCode || 500,
    statusMessage: error.value.statusMessage || 'Impossible de charger le moniteur',
  })
}

if (data.value?.moniteur?.slug && slug.value.toLowerCase() !== data.value.moniteur.slug.toLowerCase()) {
  await navigateTo(`/moniteurs/${data.value.moniteur.slug}`, {
    redirectCode: 301,
    replace: true,
  })
}

const moniteur = computed(() => data.value?.moniteur ?? null)
const aventures = computed(() =>
  (data.value?.aventures ?? []).filter((aventure: any) => aventure?.estPublie === true),
)
const articles = computed<any[]>(() => data.value?.articles ?? [])
const outingGroups = computed(() => {
  const thresholdMs = getPublicFutureSessionThresholdMs()
  const departures = aventures.value.filter((outing: any) => !isFixedBundle(outing)).map((outing: any) => {
    const sessions = (outing.sessions || [])
      .filter((session: any) => ['OUVERT', 'COMPLET'].includes(session.statut) && +new Date(session.dateDebut) >= thresholdMs)
      .sort((a: any, b: any) => +new Date(a.dateDebut) - +new Date(b.dateDebut))
    return { key: `${outing.id}-departures`, outing, session: sessions[0], sessionCount: sessions.length }
  })
    .filter((entry: any) => entry.session)
    .sort((a: any, b: any) => +new Date(a.session.dateDebut) - +new Date(b.session.dateDebut))
  const onDemand = aventures.value.filter((outing: any) => outing.onDemandAvailable)
    .map((outing: any) => ({ key: `${outing.id}-on-demand`, outing, session: null, sessionCount: 0 }))
  return [
    { id: 'guide-departures', kind: 'departure', title: 'Les prochains départs', entries: departures },
    { id: 'guide-on-demand', kind: 'on-demand', title: 'À la demande · choisis ta date', entries: onDemand },
    { id: 'guide-bundles', kind: 'bundle', title: 'Les forfaits', entries: aventures.value.filter((outing: any) => outing.bundleRegistrationAvailable).map((outing: any) => ({ key: `${outing.id}-bundle`, outing, session: null, sessionCount: 0 })) },
  ].filter(group => group.entries.length)
})
const profileOutingCard = (outing: any, session: any) => {
  const capacity = Math.min(session?.placesTotales ?? outing.placesMax, outing.placesMax)
  return {
    ...outing,
    prixParPersonne: session?.prixSpecifique ?? outing.prixParPersonne,
    estComplet: Boolean(session && (session.statut === 'COMPLET' || capacity > 0 && session.placesReservees >= capacity)),
    onDemandAvailable: session ? false : outing.onDemandAvailable,
  }
}
const disciplineLabels: Record<string, string> = {
  GRANDE_VOIE: 'Grande voie',
  FALAISE: 'Falaise',
  BLOC: 'Bloc',
  TRAD: 'Terrain d\'aventure',
  VIA_FERRATA: 'Via ferrata',
}

const disciplineImageMap: Record<string, string> = {
  GRANDE_VOIE: '/images/escalade-grande-voie-calanques.jpg',
  FALAISE: '/images/falaise-escalade-beaufortain.jpg',
  BLOC: '/images/bloc-Pays-Basque-Mondarrain.jpg',
  TRAD: '/images/falaise-Calanques2.jpg',
  VIA_FERRATA: '/images/rappel-Calanques.jpg',
}

const fallbackImageForDiscipline = (value?: string | null) => {
  if (!value) return disciplineImageMap.GRANDE_VOIE
  return disciplineImageMap[value] ?? disciplineImageMap.GRANDE_VOIE
}

const formatDisciplineLabel = (value?: string | null) => {
  if (!value) return 'Discipline'
  return disciplineLabels[value] ?? value.replace(/_/g, ' ')
}

const disciplineChips = computed(() => {
  const disciplines = moniteur.value?.disciplines ?? []
  if (!disciplines.length && aventures.value.length) {
    return Array.from(new Set(aventures.value.map((a: any) => a.discipline).filter(Boolean))).map((value: string) => ({
      value,
      label: formatDisciplineLabel(value),
      href: disciplineHubPath(value),
    }))
  }
  return disciplines.map((value: string) => ({
    value,
    label: formatDisciplineLabel(value),
    href: disciplineHubPath(value),
  }))
})

const moniteurName = computed(() => {
  const fullName = moniteur.value?.fullName?.trim()
  if (fullName) return fullName
  const composed = [moniteur.value?.firstName, moniteur.value?.lastName].filter(Boolean).join(' ').trim()
  return composed || null
})
const moniteurGender = computed(() => moniteur.value?.gender || null)
const moniteurRoleLabel = computed(() => getGuideRoleLabel(moniteurGender.value))
const moniteurRoleLabelCapitalized = computed(() => getGuideRoleLabel(moniteurGender.value, { capitalized: true }))
const moniteurRoleWithArticle = computed(() => getGuideRoleLabelWithArticle(moniteurGender.value))
const moniteurRoleReference = computed(() => getGuideRoleReferenceLabel(moniteurGender.value))
const moniteurRoleDative = computed(() => getGuideRoleDativeLabel(moniteurGender.value))
const moniteurLocalLabel = computed(() => `${moniteurRoleLabelCapitalized.value} local${moniteurGender.value === 'female' ? 'e' : ''}`)
const locationLabel = computed(() => moniteur.value?.baseLocation || moniteur.value?.department || 'France')
const baseDepartmentLinks = computed(() => {
  const guide = moniteur.value
  if (!guide) return []
  return escaladeDepartmentEntries
    .filter(([code]) => guideServesDepartment({ baseLocation: guide.baseLocation, department: guide.department }, code))
    .map(([code, department]) => ({ code, label: `Escalade ${department.location}`, path: `/escalade/${department.slug}` }))
})
const serviceAreas = computed(() =>
  Array.isArray(moniteur.value?.serviceAreas)
    ? moniteur.value.serviceAreas.filter((value: unknown): value is string => typeof value === 'string' && value.trim().length > 0)
    : [],
)
const serviceAreasForSeo = computed(() => {
  const values = [...serviceAreas.value]
  const fallback = moniteur.value?.baseLocation || moniteur.value?.department
  if (typeof fallback === 'string' && fallback.trim().length > 0 && !values.includes(fallback.trim())) {
    values.unshift(fallback.trim())
  }
  return values
})
const showFullBio = ref(false)
watch(slug, () => {
  showFullBio.value = false
})
const moniteurBioValue = computed(() => moniteur.value?.bio?.trim() || '')
const moniteurBioFallback = computed(() => {
  const disciplines = disciplineChips.value.map((d) => d.label).join(' • ')
  if (disciplines) {
    return `${disciplines} — ${locationLabel.value}`
  }
  return `Escalade locale — ${locationLabel.value}`
})
const moniteurBioPreview = computed(() => {
  const bio = moniteurBioValue.value
  if (!bio) return moniteurBioFallback.value
  if (bio.length <= 220) return bio
  const firstParagraph = bio.split(/\n\s*\n/)[0]?.trim() || ''
  if (firstParagraph.length >= 100 && firstParagraph.length <= 220) return firstParagraph
  const preview = bio.replace(/\s+/g, ' ')
  return `${preview.slice(0, 220).replace(/\s+\S*$/, '').trimEnd()}…`
})
const moniteurBioFull = computed(() => moniteurBioValue.value || moniteurBioFallback.value)
const moniteurHasLongBio = computed(() => moniteurBioValue.value.length > 220)
const moniteurBioText = computed(() => (showFullBio.value ? moniteurBioFull.value : moniteurBioPreview.value))
const moniteurPortrait = computed(() => {
  const src = resolveStoredImageSrc(moniteur.value?.profileImageUrl, moniteur.value?.profileImageVariants)
  if (src) return src
  return heroBackground.value || '/images/escalade-grande-voie-calanques.jpg'
})
const moniteurPortraitSrcset = computed(() => buildStoredSrcset(moniteur.value?.profileImageVariants))
const heroBackground = computed(
  () => resolveStoredImageSrc(moniteur.value?.heroImageUrl, moniteur.value?.heroImageVariants) || fallbackImageForDiscipline(),
)
const moniteurContactFirstName = computed(() => moniteur.value?.firstName?.trim() || moniteurRoleWithArticle.value)
const moniteurProfessionalCardUrl = computed(() => {
  const card = (moniteur.value?.professionalCardNumber || moniteur.value?.guideProfile?.professionalCardNumber)?.trim()
  if (card) {
    return `https://recherche-educateur.sports.gouv.fr/CartePro/${encodeURIComponent(card)}`
  }

  return null
})
const moniteurGoogleBusinessUrl = computed(() => {
  return (
    moniteur.value?.googleBusinessUrl ||
    moniteur.value?.guideProfile?.googleBusinessUrl ||
    moniteur.value?.profile?.googleBusinessUrl ||
    null
  )
})
const moniteurGoogleBusiness = computed(() => moniteur.value?.googleBusiness?.source === 'business-profile' ? moniteur.value.googleBusiness : null)
const moniteurGoogleRating = computed(() =>
  typeof moniteurGoogleBusiness.value?.rating === 'number' ? moniteurGoogleBusiness.value.rating : null,
)
const moniteurGoogleReviewCount = computed(() =>
  typeof moniteurGoogleBusiness.value?.reviewCount === 'number' ? moniteurGoogleBusiness.value.reviewCount : null,
)
const moniteurGoogleReviews = computed(() =>
  Array.isArray(moniteurGoogleBusiness.value?.reviews) ? moniteurGoogleBusiness.value.reviews : [],
)
const moniteurInstagramUrl = computed(() => {
  return (
    moniteur.value?.instagramUrl ||
    moniteur.value?.guideProfile?.instagramUrl ||
    moniteur.value?.profile?.instagramUrl ||
    null
  )
})
const siteBaseUrl = computed(() => resolvePublicSiteUrl(runtimeConfig.public.publicUrl))
const homeUrl = computed(() => {
  try {
    return new URL('/', siteBaseUrl.value).toString()
  } catch {
    return '/'
  }
})
const laBrigadeUrl = computed(() => {
  try {
    return new URL('/la-brigade', siteBaseUrl.value).toString()
  } catch {
    return '/la-brigade'
  }
})
const canonicalGuideUrl = computed(() =>
  moniteur.value?.slug ? new URL(`/moniteurs/${moniteur.value.slug}`, siteBaseUrl.value).toString() : null,
)
const contactModalOpen = ref(false)
const contactMessage = ref('')
const contactSending = ref(false)
const contactError = ref<string | null>(null)
const contactSuccess = ref<string | null>(null)
const guideNotificationLoading = ref(false)
const guideNotificationError = ref<string | null>(null)
const guideNotificationSuccess = ref<string | null>(null)

const toStructuredDataImageUrl = (value?: string | null) => {
  const image = typeof value === 'string' ? value.trim() : ''
  const lowerImage = image.toLowerCase()
  if (!image || lowerImage.startsWith('data:') || lowerImage.startsWith('blob:')) return null

  try {
    const url = /^https?:\/\//i.test(image)
      ? new URL(image)
      : new URL(image, siteBaseUrl.value)

    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

const moniteurStructuredDataImage = computed(() => {
  const variants = normalizeStoredVariants(moniteur.value?.profileImageVariants)
    .map((variant) => toStructuredDataImageUrl(variant.url))
    .filter((url): url is string => Boolean(url))

  if (variants.length) {
    return variants[variants.length - 1]
  }

  return toStructuredDataImageUrl(moniteur.value?.profileImageUrl)
})

const breadcrumbStructuredData = computed(() => {
  if (!moniteur.value || !canonicalGuideUrl.value) return null

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Accueil',
        item: homeUrl.value,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'La Brigade',
        item: laBrigadeUrl.value,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: moniteurName.value || moniteur.value.fullName || 'Moniteur',
        item: canonicalGuideUrl.value,
      },
    ],
  }
})

const profilePageStructuredData = computed(() => {
  if (!moniteur.value || !canonicalGuideUrl.value) return null

  const sameAs = [moniteurInstagramUrl.value, moniteurGoogleBusinessUrl.value].filter(Boolean)

  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@id': `${canonicalGuideUrl.value}#person`,
      '@type': 'Person',
      name: moniteurName.value || moniteur.value.fullName || 'Moniteur',
      identifier: moniteur.value.id != null ? String(moniteur.value.id) : undefined,
      description: moniteur.value.bio || undefined,
      image: moniteurStructuredDataImage.value || undefined,
      sameAs: sameAs.length ? sameAs : undefined,
    },
  }
})

const localBusinessStructuredData = computed(() => {
  if (!moniteur.value || !canonicalGuideUrl.value) return null

  const sameAs = [moniteurInstagramUrl.value, moniteurGoogleBusinessUrl.value].filter(Boolean)
  const serviceTypes = disciplineChips.value.map((discipline) => discipline.label)
  const areaServed = serviceAreasForSeo.value.map((area) => ({
    '@type': 'AdministrativeArea',
    name: area,
  }))
  const review = moniteurGoogleReviews.value.slice(0, 3).map((item) => ({
    '@type': 'Review',
    reviewBody: item.text,
    author: {
      '@type': 'Person',
      name: item.authorName || 'Grimpeur',
    },
  }))

  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${canonicalGuideUrl.value}#localbusiness`,
    name: moniteurName.value || moniteur.value.fullName || moniteurLocalLabel.value,
    image: moniteurStructuredDataImage.value || undefined,
    description: moniteurBioFull.value || undefined,
    url: canonicalGuideUrl.value,
    telephone: moniteur.value?.phoneNumber || undefined,
    areaServed: areaServed.length ? areaServed : undefined,
    serviceType: serviceTypes.length ? serviceTypes : undefined,
    knowsAbout: serviceTypes.length ? serviceTypes : undefined,
    aggregateRating: moniteurGoogleRating.value != null
      ? {
          '@type': 'AggregateRating',
          ratingValue: moniteurGoogleRating.value,
          reviewCount: moniteurGoogleReviewCount.value ?? undefined,
          bestRating: 5,
          worstRating: 1,
        }
      : undefined,
    review: review.length ? review : undefined,
    sameAs: sameAs.length ? sameAs : undefined,
  }
})

const structuredDataScripts = computed(() =>
  [
    breadcrumbStructuredData.value
      ? {
          key: 'guide-breadcrumb-jsonld',
          type: 'application/ld+json',
          innerHTML: JSON.stringify(breadcrumbStructuredData.value),
        }
      : null,
    profilePageStructuredData.value
      ? {
          key: 'guide-profilepage-jsonld',
          type: 'application/ld+json',
          innerHTML: JSON.stringify(profilePageStructuredData.value),
        }
      : null,
    localBusinessStructuredData.value
      ? {
          key: 'guide-localbusiness-jsonld',
          type: 'application/ld+json',
          innerHTML: JSON.stringify(localBusinessStructuredData.value),
        }
      : null,
  ].filter(Boolean),
)

useHead(() => ({
  titleTemplate: '%s',
  link: canonicalGuideUrl.value
    ? [
        {
          rel: 'canonical',
          href: canonicalGuideUrl.value,
        },
      ]
    : [],
  script: structuredDataScripts.value,
}))

const seoTitle = computed(() => {
  const fullName = moniteurName.value
  return fullName
    ? `${fullName}, ${moniteurRoleLabel.value} d'escalade de la Brigade du kiff`
    : `${moniteurRoleLabelCapitalized.value} d'escalade de la Brigade du kiff`
})
const seoDescription = computed(
  () =>
    moniteur.value?.bio?.slice(0, 155) ||
    'Collectif de moniteurs diplômés proposant des sorties d’escalade outdoor.',
)

useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  ogImage: moniteurPortrait,
  robots: 'index, follow, max-image-preview:large',
})


const clearGuideContactQuery = async () => {
  if (route.query.contact !== '1') return
  const query = { ...route.query }
  delete query.contact
  await router.replace({ query })
}

const storePendingGuideContact = () => {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(pendingGuideContactPathKey, route.path)
}

const storePendingGuideStageNotification = () => {
  if (typeof window === 'undefined') return
  const query = { ...route.query }
  delete query.notifyGuideStages
  const targetPath = router.resolve({ path: route.path, query }).fullPath
  window.localStorage.setItem(
    pendingGuideStageNotificationKey,
    JSON.stringify({
      path: targetPath,
      guideId: moniteur.value?.id ?? null,
      createdAt: Date.now(),
    }),
  )
}

const clearNotifyGuideStagesQuery = async () => {
  if (route.query.notifyGuideStages !== '1') return
  const query = { ...route.query }
  delete query.notifyGuideStages
  await router.replace({ query })
}

const getGuideNotificationErrorMessage = (e: any, fallback: string) =>
  e?.data?.message || e?.data?.statusMessage || e?.statusMessage || e?.message || fallback

const subscribeToGuideStageNotifications = async (options: { fromPending?: boolean } = {}) => {
  guideNotificationError.value = null
  guideNotificationSuccess.value = null
  guideNotificationLoading.value = true

  try {
    const guideId = Number(moniteur.value?.id)
    if (!guideId || Number.isNaN(guideId)) {
      throw new Error('Moniteur introuvable.')
    }

    const response: any = await $fetch('/api/stage-notification-subscriptions', {
      method: 'POST',
      body: {
        kind: 'GUIDE_STAGE',
        guideId,
      },
    })

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(pendingGuideStageNotificationKey)
    }
    guideNotificationSuccess.value = response?.already
      ? `Tu es déjà inscrit·e aux notifications de ${moniteurContactFirstName.value}.`
      : `C’est noté, tu seras prévenu·e des prochaines sorties de ${moniteurContactFirstName.value}.`

    if (options.fromPending) {
      await clearNotifyGuideStagesQuery()
    }
  } catch (e: any) {
    guideNotificationError.value = getGuideNotificationErrorMessage(e, 'Impossible d’enregistrer cette alerte.')
  } finally {
    guideNotificationLoading.value = false
  }
}

const handleGuideStageNotificationClick = async () => {
  await fetchUserSession()

  if (!loggedIn.value) {
    storePendingGuideStageNotification()
    openModal()
    return
  }

  if (user.value?.role === 'GUIDE') {
    guideNotificationSuccess.value = null
    guideNotificationError.value = 'Connecte-toi avec un compte grimpeur pour recevoir ces notifications.'
    return
  }

  if (!user.value?.onboarded) {
    storePendingGuideStageNotification()
    await router.push('/onboarding')
    return
  }

  await subscribeToGuideStageNotifications()
}

const closeGuideContactModal = () => {
  contactModalOpen.value = false
  contactError.value = null
  contactSuccess.value = null
}

const handleGuideContactClick = async () => {
  await fetchUserSession()

  if (!loggedIn.value || user.value?.role === 'GUIDE') {
    storePendingGuideContact()
    openModal()
    return
  }

  contactError.value = null
  contactSuccess.value = null
  contactModalOpen.value = true
}

const submitGuideContact = async () => {
  contactError.value = null
  contactSuccess.value = null
  contactSending.value = true

  try {
    const response: any = await $fetch(`/api/moniteurs/${slug.value}/contact`, {
      method: 'POST',
      body: {
        message: contactMessage.value,
      },
    })
    contactSuccess.value = response?.message || `Ton message a bien été envoyé à ${moniteurContactFirstName.value}.`
    contactMessage.value = ''
  } catch (e: any) {
    contactError.value = e?.data?.message || 'Impossible d’envoyer ta demande pour le moment.'
  } finally {
    contactSending.value = false
  }
}

watch(
  [() => route.query.contact, loggedIn, () => user.value?.role],
  async ([contact, isLoggedIn, role]) => {
    if (contact !== '1') return
    if (!isLoggedIn || role === 'GUIDE') {
      storePendingGuideContact()
      openModal()
      await clearGuideContactQuery()
      return
    }

    contactError.value = null
    contactSuccess.value = null
    contactModalOpen.value = true
    await clearGuideContactQuery()
  },
  { immediate: true },
)

watch(
  [() => route.query.notifyGuideStages, loggedIn, () => user.value?.role, () => user.value?.onboarded, () => moniteur.value?.id],
  async ([notifyGuideStages, isLoggedIn, role, onboarded, guideId]) => {
    if (notifyGuideStages !== '1' || !guideId) return

    if (!isLoggedIn) {
      storePendingGuideStageNotification()
      openModal()
      return
    }

    if (role === 'GUIDE') {
      guideNotificationSuccess.value = null
      guideNotificationError.value = 'Connecte-toi avec un compte grimpeur pour recevoir ces notifications.'
      await clearNotifyGuideStagesQuery()
      return
    }

    if (!onboarded) {
      storePendingGuideStageNotification()
      await router.push('/onboarding')
      return
    }

    await subscribeToGuideStageNotifications({ fromPending: true })
  },
  { immediate: true },
)

onMounted(() => {
  fetchUserSession()
})

</script>
