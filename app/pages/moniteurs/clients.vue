<script setup lang="ts">
import { ChevronDownIcon, MagnifyingGlassIcon, UsersIcon } from '@heroicons/vue/24/outline'
import GuideShell from '~/components/moniteurs/GuideShell.vue'

definePageMeta({ middleware: 'guide-auth' })
useSeoMeta({
  title: 'Mes clients',
  description: 'Les profils et réservations des grimpeur·euse·s ayant réservé une sortie avec toi.',
  robots: 'noindex, nofollow',
})

const route = useRoute()
const router = useRouter()
const { clear, fetch } = useUserSession()
const [{ data: guideData }, { data, pending, error, refresh }] = await Promise.all([
  useFetch('/api/guides/me'),
  useFetch('/api/guides/clients'),
])
const guide = computed(() => guideData.value?.guide ?? null)
const clients = computed(() => data.value?.clients ?? [])
const search = ref('')
const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/\s+/g, '')
const filteredClients = computed(() => {
  const query = normalizeSearch(search.value.trim())
  if (!query) return clients.value
  return clients.value.filter(client => normalizeSearch([
    client.firstName, client.lastName, client.email, client.phoneNumber, client.department,
    ...client.bookings.map(booking => booking.session.aventure.titre),
  ].filter(Boolean).join(' ')).includes(query))
})

const profileLabels: Record<string, string> = {
  bloc: 'Bloc', sport: 'Falaise / couenne', multi: 'Grande voie', trad: 'Trad', via_ferrata: 'Via ferrata',
  lead: 'En tête', toprope: 'En moulinette', exterieur: 'En extérieur', salle: 'En salle',
  salle_privee: 'Salle privée', salle_asso: 'Salle associative',
  assur_moulinette: 'Assurage en moulinette', assur_tete: 'Assurage en tête',
  manip_haut_de_voie: 'Manip de haut de voie', rechappe: 'Réchappe',
  moins_1: 'Moins d’une fois par semaine', '1': '1 fois par semaine', '2_3': '2 à 3 fois par semaine', plus_3: 'Plus de 3 fois par semaine',
  sub_5a: 'Moins de 5a', '5a_5c': '5a à 5c', '6a_6c': '6a à 6c', '7_plus': '7a et plus', dont_know: 'Ne sait pas',
  devers: 'Dévers', vertical: 'Vertical', dalle: 'Dalle',
  jaune: 'Jaune', vert: 'Vert', bleu: 'Bleu', rouge: 'Rouge', noir: 'Noir', violet: 'Violet',
  reverso: 'Reverso', grigri: 'Grigri', smart_jul: 'Smart / Jul',
  assur_haut_voie: 'Assurage du haut de voie', rappel: 'Descente en rappel', leader_cordee: 'En tête de cordée',
  friends: 'Friends', cables: 'Câblés', piton: 'Pitons', lunule: 'Lunules',
  oui: 'Oui', non: 'Non', aventure: 'Aventure', confort: 'Confort',
}
const formatProfileValue = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(formatProfileValue).filter(entry => entry !== 'Non renseigné').join(', ') || 'Non renseigné'
  if (typeof value !== 'string' || !value.trim()) return 'Non renseigné'
  return profileLabels[value] ?? value
}
const profileFields = [
  { key: 'typesOfClimbing', label: 'Disciplines' },
  { key: 'gradeLevel', label: 'Niveau en voie' },
  { key: 'boulderingGrade', label: 'Niveau en bloc' },
  { key: 'frequency', label: 'Fréquence de grimpe' },
  { key: 'climbsMainly', label: 'Pratique en voie' },
  { key: 'environments', label: 'Environnements' },
  { key: 'preferredClimbingStyle', label: 'Style de grimpe préféré' },
  { key: 'autonomy', label: 'Autonomie en falaise' },
  { key: 'belayDevices', label: 'Appareils d’assurage maîtrisés' },
  { key: 'boulderingLocations', label: 'Lieux de pratique du bloc' },
  { key: 'multiAutonomy', label: 'Autonomie en grande voie' },
  { key: 'tradProtections', label: 'Protections maîtrisées en trad' },
  { key: 'tradMovingBelay', label: 'Assurage en mouvement en trad' },
  { key: 'tripStyles', label: 'Préférences de voyage / sortie' },
] as const
const bookingLabels: Record<string, string> = { EN_ATTENTE: 'En attente', CONFIRMEE: 'Confirmée', ANNULEE: 'Annulée' }
const formatDate = (value?: string | null) => {
  if (!value) return 'Non renseignée'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Non renseignée'
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(date)
}
const formatAmount = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}
const fullName = (client: { firstName?: string | null; lastName?: string | null }) => [client.firstName, client.lastName].filter(Boolean).join(' ').trim() || 'Grimpeur·euse'
const logout = async () => {
  await clear()
  await fetch()
  router.push('/moniteurs/login')
}
</script>

<template>
  <GuideShell :guide="guide" :current-path="route.path" @logout="logout">
    <header class="rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
      <div class="flex flex-wrap items-start justify-between gap-5">
        <div class="max-w-2xl">
          <p class="text-xs font-semibold uppercase tracking-[0.3em] text-amber-700">Mon activité</p>
          <h1 class="mt-3 text-3xl font-semibold">Mes clients</h1>
          <p class="mt-3 text-slate-600">Retrouve les grimpeur·euse·s qui ont réservé une sortie avec toi, leurs coordonnées et leur profil de grimpe.</p>
          <p class="mt-2 text-sm text-slate-500">L’historique inclut les réservations en attente, confirmées et annulées.</p>
        </div>
        <div v-if="!pending && !error" class="flex items-center gap-3 rounded-2xl bg-amber-50 px-5 py-4 text-amber-900 ring-1 ring-amber-200">
          <UsersIcon class="size-6" aria-hidden="true" />
          <div><p class="text-2xl font-bold">{{ clients.length }}</p><p class="text-sm">{{ clients.length === 1 ? 'client' : 'clients' }}</p></div>
        </div>
      </div>
    </header>

    <section aria-label="Liste de mes clients" :aria-busy="pending" class="space-y-5">
      <div v-if="pending" role="status" class="rounded-3xl bg-white p-8 text-slate-600 ring-1 ring-slate-200">Chargement de tes clients…</div>
      <div v-else-if="error" role="alert" class="rounded-3xl border border-red-200 bg-red-50 p-8 text-red-700">
        <p>Impossible de charger tes clients.</p>
        <button type="button" class="mt-4 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700" @click="refresh()">Réessayer</button>
      </div>
      <div v-else-if="!clients.length" class="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-slate-600">
        Tes clients apparaîtront ici dès qu’un·e grimpeur·euse réservera une sortie avec toi.
      </div>
      <template v-else>
        <div class="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <label for="client-search" class="block text-sm font-semibold text-slate-700">Rechercher un client</label>
          <div class="relative mt-2">
            <MagnifyingGlassIcon class="pointer-events-none absolute left-3 top-3 size-5 text-slate-400" aria-hidden="true" />
            <input id="client-search" v-model="search" type="search" placeholder="Nom, e-mail, téléphone, département ou sortie" class="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200" />
          </div>
          <p role="status" class="mt-2 text-xs text-slate-500">{{ filteredClients.length }} sur {{ clients.length }} client{{ clients.length > 1 ? 's' : '' }}</p>
        </div>

        <p v-if="!filteredClients.length" class="rounded-2xl bg-white p-8 text-slate-600 ring-1 ring-slate-200">Aucun client ne correspond à ta recherche.</p>
        <article v-for="client in filteredClients" :key="client.id" class="min-w-0 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-7">
          <div class="grid gap-5 xl:grid-cols-[1fr_1fr_1fr]">
            <div class="flex min-w-0 items-start gap-3">
              <img v-if="client.profileImageUrl" :src="client.profileImageUrl" alt="" loading="lazy" class="size-12 shrink-0 rounded-2xl object-cover" />
              <span v-else class="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sm font-bold text-sky-800" aria-hidden="true">{{ fullName(client).split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() }}</span>
              <div class="min-w-0">
                <h2 class="break-words text-lg font-bold text-slate-900">{{ fullName(client) }}</h2>
                <p class="mt-1 text-sm text-slate-600">{{ client.department || 'Département non renseigné' }}</p>
                <p class="mt-1 text-xs text-slate-500">Inscription le {{ formatDate(client.createdAt) }}</p>
              </div>
            </div>
            <div class="min-w-0 text-sm">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">Coordonnées</p>
              <a :href="`mailto:${client.email}`" class="mt-2 block break-all text-sky-700 underline decoration-sky-200 underline-offset-4 hover:text-sky-900">{{ client.email }}</a>
              <a v-if="client.phoneNumber" :href="`tel:${client.phoneNumber.replace(/[^+\d]/g, '')}`" class="mt-1 block w-fit text-sky-700 underline decoration-sky-200 underline-offset-4 hover:text-sky-900">{{ client.phoneNumber }}</a>
              <p v-else class="mt-1 text-slate-500">Téléphone non renseigné</p>
            </div>
            <div class="text-sm">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">Profil et réservations</p>
              <p class="mt-2 text-slate-700">Voie : {{ formatProfileValue(client.gradeLevel) }} · Bloc : {{ formatProfileValue(client.boulderingGrade) }}</p>
              <p class="mt-1 font-semibold text-amber-800">{{ client.bookings.length }} réservation{{ client.bookings.length > 1 ? 's' : '' }} avec toi</p>
              <p class="mt-1 text-xs text-slate-500">Dernière réservation le {{ formatDate(client.bookings[0]?.createdAt) }}</p>
            </div>
          </div>

          <details class="group mt-5 border-t border-slate-200 pt-4">
            <summary class="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-semibold text-sky-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 [&::-webkit-details-marker]:hidden">
              <span>Profil complet et historique<span class="sr-only"> de {{ fullName(client) }}</span></span>
              <ChevronDownIcon class="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div class="mt-6 space-y-7">
              <dl class="grid gap-5 rounded-2xl bg-slate-50 p-5 text-sm sm:grid-cols-2 xl:grid-cols-3">
                <div><dt class="font-semibold text-slate-500">Date de naissance</dt><dd class="mt-1 text-slate-900">{{ formatDate(client.birthDate) }}</dd></div>
                <div><dt class="font-semibold text-slate-500">Dernière mise à jour du compte</dt><dd class="mt-1 text-slate-900">{{ formatDate(client.updatedAt) }}</dd></div>
                <div v-for="field in profileFields" :key="field.key"><dt class="font-semibold text-slate-500">{{ field.label }}</dt><dd class="mt-1 break-words text-slate-900">{{ formatProfileValue(client[field.key]) }}</dd></div>
                <div class="sm:col-span-2 xl:col-span-3"><dt class="font-semibold text-slate-500">Objectifs de grimpe</dt><dd class="mt-1 whitespace-pre-wrap break-words text-slate-900">{{ client.climbingGoal || 'Non renseignés' }}</dd></div>
              </dl>

              <div>
                <h3 class="font-semibold text-slate-900">Réservations avec toi</h3>
                <div class="mt-3 overflow-x-auto rounded-2xl border border-slate-200">
                  <table class="min-w-full divide-y divide-slate-200 text-sm">
                    <caption class="sr-only">Historique des réservations de {{ fullName(client) }} auprès de toi</caption>
                    <thead class="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                      <tr><th scope="col" class="px-4 py-3">Sortie</th><th scope="col" class="px-4 py-3">Dates</th><th scope="col" class="px-4 py-3">Statut</th><th scope="col" class="px-4 py-3 text-right">Participants</th><th scope="col" class="px-4 py-3 text-right">Montant réservé</th></tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200">
                      <tr v-for="booking in client.bookings" :key="booking.id">
                        <td class="min-w-48 px-4 py-4">
                          <NuxtLink :to="`/moniteurs/aventures/${booking.session.aventure.slug}/bookings`" class="font-semibold text-sky-700 underline decoration-sky-200 underline-offset-4 hover:text-sky-900">{{ booking.session.aventure.titre }}</NuxtLink>
                          <p class="mt-1 text-xs text-slate-500">{{ booking.session.aventure.lieuLabel }}</p>
                          <p class="mt-1 text-xs text-slate-500">Réservé le {{ formatDate(booking.createdAt) }}</p>
                        </td>
                        <td class="whitespace-nowrap px-4 py-4 text-slate-600">{{ formatDate(booking.session.dateDebut) }}<br />au {{ formatDate(booking.session.dateFin) }}</td>
                        <td class="whitespace-nowrap px-4 py-4">
                          <span class="rounded-full px-2.5 py-1 text-xs font-semibold" :class="booking.statut === 'CONFIRMEE' ? 'bg-emerald-50 text-emerald-800' : booking.statut === 'ANNULEE' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-800'">{{ bookingLabels[booking.statut] || booking.statut }}</span>
                          <p v-if="booking.session.statut === 'ANNULE'" class="mt-2 text-xs text-red-700">Session annulée</p>
                        </td>
                        <td class="px-4 py-4 text-right text-slate-700">{{ booking.participants }}</td>
                        <td class="whitespace-nowrap px-4 py-4 text-right font-semibold text-slate-900">{{ formatAmount(booking.montant, booking.session.aventure.devise) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </details>
        </article>
      </template>
    </section>
  </GuideShell>
</template>
