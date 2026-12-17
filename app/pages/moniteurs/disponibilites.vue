<script setup lang="ts">
import GuideShell from '~/components/moniteurs/GuideShell.vue'
import { InformationCircleIcon } from '@heroicons/vue/24/outline'
import { availabilitySchema, defaultAvailability, OUTING_HALF_DAY_HOURS, OUTING_FULL_DAY_HOURS } from '~~/shared/utils/outing-availability'
definePageMeta({ middleware: 'guide-auth' })
useSeoMeta({ title: 'Mes disponibilités', robots: 'noindex, nofollow' })
const route = useRoute()
const router = useRouter()
const { clear, fetch } = useUserSession()
const [{ data: guideData }, { data, error, refresh }] = await Promise.all([useFetch('/api/guides/me'), useFetch('/api/guides/calendar')])
const guide = computed(() => guideData.value?.guide ?? null)
const form = reactive({ calendarId: 'primary', busyCalendarIds: ['primary'] as string[], availability: structuredClone(defaultAvailability) })
type WindowMode = 'recurring' | 'period'
const windowModes = ref<WindowMode[]>([])
const blockedWindowModes = ref<WindowMode[]>([])
const availabilityLoaded = ref(false)
watch(data, value => {
  if (!value) return
  const primary = value.calendars?.find((calendar: any) => calendar.primary)?.id || 'primary'
  form.calendarId = value.calendarId === 'primary' ? primary : value.calendarId
  form.busyCalendarIds = Array.isArray(value.busyCalendarIds) ? value.busyCalendarIds.map(id => id === 'primary' ? primary : String(id)) : [primary]
  if (!availabilityLoaded.value) {
    const parsed = availabilitySchema.safeParse(value.availability)
    form.availability = parsed.success ? parsed.data : structuredClone(defaultAvailability)
    windowModes.value = form.availability.windows.map(window => window.weekday === null ? 'period' : 'recurring')
    blockedWindowModes.value = form.availability.blockedWindows.map(window => window.weekday === null && window.from && window.until ? 'period' : 'recurring')
    availabilityLoaded.value = true
  }
}, { immediate: true })
const weekdays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const calendars = computed(() => data.value?.calendars || [])
const saving = ref(false)
const openHelp = ref<'notice' | 'horizon' | null>(null)
const message = ref('')
const saveError = ref('')
const addWindow = (mode: WindowMode) => {
  form.availability.windows.push({ weekday: mode === 'period' ? null : 6, start: '08:00', end: '18:00', from: null, until: null })
  windowModes.value.push(mode)
}
const changeWindowMode = (index: number) => {
  form.availability.windows[index]!.weekday = windowModes.value[index] === 'period' ? null : 6
}
const removeWindow = (index: number) => {
  form.availability.windows.splice(index, 1)
  windowModes.value.splice(index, 1)
}
const addBlockedWindow = (mode: WindowMode) => {
  form.availability.blockedWindows.push({ weekday: mode === 'period' ? null : 6, allDay: true, start: '08:00', end: '18:00', from: null, until: null })
  blockedWindowModes.value.push(mode)
}
const changeBlockedWindowMode = (index: number) => {
  const window = form.availability.blockedWindows[index]!
  if (blockedWindowModes.value[index] === 'period') { window.weekday = null; window.allDay = true }
  else window.weekday = 6
}
const removeBlockedWindow = (index: number) => {
  form.availability.blockedWindows.splice(index, 1)
  blockedWindowModes.value.splice(index, 1)
}
const save = async () => {
  message.value = ''; saveError.value = ''
  const parsed = availabilitySchema.safeParse(form.availability)
  if (!parsed.success) { saveError.value = parsed.error.issues[0]?.message || 'Vérifie tes plages.'; return }
  saving.value = true
  try {
    await $fetch('/api/guides/calendar', { method: 'PUT', body: { ...form, availability: parsed.data } })
    message.value = 'Tes disponibilités sont enregistrées.'
    await refresh()
  } catch (error: any) { saveError.value = error?.data?.message || 'Impossible d’enregistrer tes disponibilités.' }
  finally { saving.value = false }
}
const logout = async () => { await clear(); await fetch(); router.push('/moniteurs/login') }
</script>

<template>
  <GuideShell :guide="guide" :current-path="route.path" @logout="logout">
    <header class="rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
      <p class="text-xs font-semibold uppercase tracking-[0.3em] text-amber-700">Mon activité</p>
      <h1 class="mt-3 text-3xl font-semibold">Mes disponibilités</h1>
      <p class="mt-3 max-w-3xl text-slate-600">Choisis quand tu souhaites encadrer. Les créneaux proposés aux grimpeurs respectent tes plages et les périodes occupées de tes agendas.</p>
    </header>
    <section class="rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
      <h2 class="text-xl font-semibold">Google Agenda</h2>
      <p class="mt-2 text-sm text-slate-600">La connexion est nécessaire pour réserver une sortie à la demande. Une réservation ouvre un départ et l’inscrit dans ton agenda. Sur le site, ce créneau bloque de nouvelles sorties seulement quand le minimum d’inscrits est atteint. D’autres grimpeurs peuvent toujours rejoindre ce départ, dans la limite des places disponibles.</p>
      <p v-if="error" role="alert" class="mt-4 text-red-700">Impossible de charger ta connexion. <button class="underline" @click="refresh()">Réessayer</button></p>
      <p v-if="data?.connectionError || route.query.calendar === 'refused'" role="alert" class="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{{ data?.connectionError || 'La connexion à Google Agenda n’a pas été autorisée.' }}</p>
      <button v-if="data?.connectionError" type="button" class="mt-3 text-sm font-semibold text-sky-800 underline" @click="refresh()">Réessayer l’accès aux agendas</button>
      <a href="/api/guides/calendar/connect" class="mt-5 inline-flex rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400">{{ data?.connected ? 'Reconnecter Google Agenda' : 'Connecter Google Agenda' }}</a>
      <p class="mt-3 text-sm text-slate-600">Chaque connexion ou reconnexion à Google Agenda repasse tes sorties en « non publié ». Vérifie tes disponibilités, puis republie les sorties souhaitées depuis Mes sorties. Les sessions et inscriptions sont conservées.</p>
      <p v-if="route.query.calendar === 'connected'" role="status" class="mt-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Google Agenda est connecté. Tes sorties sont maintenant en « non publié » : vérifie tes disponibilités avant de les republier.</p>
      <p v-if="data?.connected && !data.connectionError" class="mt-3 text-sm font-semibold text-emerald-700">Agenda connecté</p>
    </section>
    <form v-if="data?.connected" class="space-y-6" @submit.prevent="save" @click="openHelp = null" @keydown.esc="openHelp = null">
      <section class="space-y-5 rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h2 class="text-xl font-semibold">Mes agendas</h2>
        <label class="block text-sm font-semibold">Agenda où inscrire les départs
          <select v-model="form.calendarId" class="mt-2 block w-full rounded-xl border border-slate-300 p-3">
            <option v-if="!calendars.length" :value="form.calendarId">Mon agenda</option>
            <option v-for="calendar in calendars.filter((entry: any) => entry.canWrite)" :key="calendar.id" :value="calendar.id">{{ calendar.label }}</option>
          </select>
        </label>
        <fieldset><legend class="text-sm font-semibold">Agendas à consulter pour éviter les conflits</legend>
          <p class="mt-2 text-sm text-slate-600">Seuls les agendas cochés sont consultés. Coche aussi l’agenda où sont inscrits les départs pour tenir compte de ses autres événements. Les événements des départs non confirmés sont ignorés pour les disponibilités du site.</p>
          <label v-for="calendar in calendars" :key="calendar.id" class="mt-3 flex items-center gap-3 text-sm"><input v-model="form.busyCalendarIds" type="checkbox" :value="calendar.id" /> {{ calendar.label }}</label>
        </fieldset>
      </section>
      <section class="space-y-5 rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h2 class="text-xl font-semibold">Mes plages réservables</h2>
        <p class="text-sm text-slate-600">Un agenda vide n’ouvre pas automatiquement une réservation. Ajoute tes jours, horaires et, si nécessaire, tes dates de saison. Une journée entière nécessite une plage d’au moins {{ OUTING_FULL_DAY_HOURS }} heures, une demi-journée {{ OUTING_HALF_DAY_HOURS }} heures. Pour une sortie de plusieurs jours, chaque journée doit respecter cette durée ; une plage d’après-midi seule ne suffit pas pour une journée entière.</p>
        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <div class="relative flex items-center gap-2" @mouseenter="openHelp = 'notice'" @mouseleave="openHelp = null">
              <label for="availability-notice" class="text-sm font-semibold">Préavis minimum (heures)</label>
              <button type="button" aria-label="Comprendre le préavis minimum" aria-describedby="availability-notice-help" :aria-expanded="openHelp === 'notice'" class="rounded-full p-1 text-slate-500 hover:text-sky-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700" @focus="openHelp = 'notice'" @blur="openHelp = null" @click.stop="openHelp = 'notice'">
                <InformationCircleIcon class="size-5" aria-hidden="true" />
              </button>
              <div v-show="openHelp === 'notice'" class="absolute left-0 top-full z-20 w-full max-w-sm pt-2">
                <p id="availability-notice-help" role="tooltip" class="rounded-xl bg-slate-900 p-4 text-sm leading-relaxed text-white shadow-lg">Délai minimum entre la réservation et le début de la sortie. Avec 72 heures, un grimpeur doit réserver au moins 3 jours avant le départ.</p>
              </div>
            </div>
            <input id="availability-notice" v-model.number="form.availability.minNoticeHours" aria-describedby="availability-notice-help" type="number" min="0" max="2160" required class="mt-2 block w-full rounded-xl border border-slate-300 p-3" />
          </div>
          <div>
            <div class="relative flex items-center gap-2" @mouseenter="openHelp = 'horizon'" @mouseleave="openHelp = null">
              <label for="availability-horizon" class="text-sm font-semibold">Réservations jusqu’à (jours)</label>
              <button type="button" aria-label="Comprendre la période ouverte aux réservations" aria-describedby="availability-horizon-help" :aria-expanded="openHelp === 'horizon'" class="rounded-full p-1 text-slate-500 hover:text-sky-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700" @focus="openHelp = 'horizon'" @blur="openHelp = null" @click.stop="openHelp = 'horizon'">
                <InformationCircleIcon class="size-5" aria-hidden="true" />
              </button>
              <div v-show="openHelp === 'horizon'" class="absolute left-0 top-full z-20 w-full max-w-sm pt-2">
                <p id="availability-horizon-help" role="tooltip" class="rounded-xl bg-slate-900 p-4 text-sm leading-relaxed text-white shadow-lg">Jusqu’à combien de jours à l’avance les grimpeurs peuvent réserver. Avec 180 jours, tes créneaux sont proposés sur les 180 prochains jours, selon tes plages réservables et les disponibilités de ton agenda.</p>
              </div>
            </div>
            <input id="availability-horizon" v-model.number="form.availability.horizonDays" aria-describedby="availability-horizon-help" type="number" min="1" max="365" required class="mt-2 block w-full rounded-xl border border-slate-300 p-3" />
          </div>
        </div>
        <fieldset v-for="(window, index) in form.availability.windows" :key="index" data-bookable-window class="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
          <legend class="px-2 text-sm font-bold">Plage {{ index + 1 }}</legend>
          <label class="text-sm">Type de plage<select v-model="windowModes[index]" class="mt-1 block w-full rounded-xl border border-slate-300 p-2" @change="changeWindowMode(index)"><option value="recurring">Plage récurrente</option><option value="period">Période de plusieurs jours</option></select></label>
          <label v-if="window.weekday !== null" class="text-sm">Jour<select v-model.number="window.weekday" class="mt-1 block w-full rounded-xl border border-slate-300 p-2"><option v-for="(day, i) in weekdays" :key="day" :value="i + 1">{{ day }}</option></select></label>
          <label class="text-sm">De<input v-model="window.start" type="time" required class="mt-1 block w-full rounded-xl border border-slate-300 p-2" /></label>
          <label class="text-sm">À<input v-model="window.end" type="time" required class="mt-1 block w-full rounded-xl border border-slate-300 p-2" /></label>
          <label class="text-sm">{{ window.weekday === null ? 'Date de début' : 'À partir du (facultatif)' }}<input v-model="window.from" type="date" :required="window.weekday === null" class="mt-1 block w-full rounded-xl border border-slate-300 p-2" /></label>
          <label class="text-sm">{{ window.weekday === null ? 'Date de fin incluse' : 'Jusqu’au (facultatif)' }}<input v-model="window.until" type="date" :min="window.from || undefined" :required="window.weekday === null" class="mt-1 block w-full rounded-xl border border-slate-300 p-2" /></label>
          <p v-if="window.weekday === null" class="text-sm text-slate-600 sm:col-span-3">Tous les jours de cette période sont ouverts aux horaires indiqués, week-ends compris. La date de fin est incluse. Les exclusions et les événements de Google Agenda restent prioritaires.</p>
          <button type="button" class="self-end rounded-xl border border-red-200 p-2 text-sm font-semibold text-red-700 hover:bg-red-50" @click="removeWindow(index)">Retirer cette plage</button>
        </fieldset>
        <div class="flex flex-wrap gap-3">
          <button type="button" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50" @click="addWindow('recurring')">Ajouter une plage</button>
          <button type="button" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50" @click="addWindow('period')">Ajouter une période réservable</button>
        </div>
        <p v-if="!form.availability.windows.length" class="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Ajoute puis enregistre au moins une plage réservable pour publier une sortie sans prochain départ. Les plages non réservables retirent des créneaux, mais n’ouvrent aucune disponibilité à elles seules.</p>
      </section>
      <section class="space-y-5 rounded-3xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h2 class="text-xl font-semibold">Mes plages non réservables</h2>
        <p class="text-sm text-slate-600">Ajoute une plage récurrente ou une période d’absence, par exemple pour tes vacances. Ces exclusions sont prioritaires sur tes plages réservables et empêchent l’ouverture de nouveaux départs à la demande.</p>
        <fieldset v-for="(window, index) in form.availability.blockedWindows" :key="index" class="grid gap-4 rounded-2xl border border-red-100 bg-red-50/40 p-4 sm:grid-cols-3">
          <legend class="px-2 text-sm font-bold">Plage non réservable {{ index + 1 }}</legend>
          <label class="text-sm">Type de blocage<select v-model="blockedWindowModes[index]" class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2" @change="changeBlockedWindowMode(index)"><option value="recurring">Plage récurrente</option><option value="period">Période d’absence / vacances</option></select></label>
          <label v-if="blockedWindowModes[index] !== 'period'" class="text-sm">Jour<select v-model.number="window.weekday" class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2"><option :value="null">Tous les jours</option><option v-for="(day, i) in weekdays" :key="day" :value="i + 1">{{ day }}</option></select></label>
          <label class="flex items-center gap-3 self-center text-sm"><input v-model="window.allDay" type="checkbox" class="rounded border-slate-300" /> Journée entière</label>
          <template v-if="!window.allDay">
            <label class="text-sm">De<input v-model="window.start" type="time" required class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2" /></label>
            <label class="text-sm">À<input v-model="window.end" type="time" required class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2" /></label>
          </template>
          <label class="text-sm">{{ blockedWindowModes[index] === 'period' ? 'Date de début' : 'À partir du (facultatif)' }}<input v-model="window.from" type="date" :required="blockedWindowModes[index] === 'period'" class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2" /></label>
          <label class="text-sm">{{ blockedWindowModes[index] === 'period' ? 'Date de fin incluse' : 'Jusqu’au inclus (facultatif)' }}<input v-model="window.until" type="date" :min="window.from || undefined" :required="blockedWindowModes[index] === 'period'" class="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2" /></label>
          <p v-if="blockedWindowModes[index] === 'period'" class="text-sm text-slate-600 sm:col-span-3">Tous les jours entre ces deux dates sont bloqués, week-ends compris. La date de fin est incluse.{{ !window.allDay ? ' Seuls les horaires indiqués sont bloqués chaque jour.' : '' }} Les départs déjà ouverts restent disponibles.</p>
          <button type="button" class="self-end rounded-xl border border-red-200 p-2 text-sm font-semibold text-red-700 hover:bg-red-50" @click="removeBlockedWindow(index)">Retirer cette exclusion</button>
        </fieldset>
        <div class="flex flex-wrap gap-3">
          <button type="button" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50" @click="addBlockedWindow('recurring')">Ajouter une plage non réservable</button>
          <button type="button" class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50" @click="addBlockedWindow('period')">Ajouter une période d’absence / vacances</button>
        </div>
        <p v-if="!form.availability.blockedWindows.length" class="text-sm text-slate-500">Aucune exclusion définie.</p>
      </section>
      <p v-if="saveError" role="alert" class="rounded-xl bg-red-50 p-4 text-sm text-red-700">{{ saveError }}</p>
      <p v-if="message" role="status" class="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{{ message }}</p>
      <button type="submit" :disabled="saving || Boolean(data?.connectionError)" class="rounded-xl bg-amber-400 px-6 py-3 font-semibold text-slate-950 disabled:opacity-50">{{ saving ? 'Enregistrement…' : 'Enregistrer mes disponibilités' }}</button>
    </form>
  </GuideShell>
</template>
