<script setup lang="ts">
import { bookingGroupSchema, type BookingGroupMember } from '~~/shared/utils/booking-group'
import { localDate, type OutingSlot } from '~~/shared/utils/outing-availability'
import { outingCalendarMonths, outingCalendarMonthRange, outingCalendarDateLabel } from '~~/shared/utils/outing-calendar'

type AvailabilityResponse = {
  slots: OutingSlot[]
  timeZone: string
  minDate: string | null
  maxDate: string | null
  horizonDays: number | null
  minNoticeHours: number | null
  unavailableReason: string | null
  onDemandFrom?: string | null
  onDemandUntil?: string | null
}
const props = defineProps<{ outing: any }>()
const emit = defineEmits<{ booked: [] }>()
const { loggedIn, user } = useUserSession()
const { openModal } = useAuthModal()
const router = useRouter()
const month = ref('')
const monthSlots = ref<OutingSlot[]>([])
const selectedDay = ref('')
const selected = ref('')
const participants = ref(1)
const groupMembers = ref<BookingGroupMember[]>([])
const loading = ref(true)
const initialized = ref(false)
const reserving = ref(false)
const error = ref('')
const success = ref('')
const limits = ref<AvailabilityResponse | null>(null)
const timeZone = computed(() => limits.value?.timeZone || 'Europe/Paris')
const months = computed(() => outingCalendarMonths(limits.value?.minDate || '', limits.value?.maxDate || ''))
const cache = new Map<string, { response: AvailabilityResponse; fetchedAt: number }>()
let requestId = 0
let controller: AbortController | null = null

const slotsByDay = computed(() => {
  const days: Record<string, OutingSlot[]> = {}
  for (const slot of monthSlots.value) {
    const day = localDate(new Date(slot.start), timeZone.value)
    if (!day.startsWith(month.value) || !limits.value?.minDate || !limits.value?.maxDate || day < limits.value.minDate || day > limits.value.maxDate) continue
    ;(days[day] ||= []).push(slot)
  }
  return days
})
const availableDays = computed(() => Object.fromEntries(Object.entries(slotsByDay.value).map(([day, slots]) => [day, slots.length])))
const daySlots = computed(() => slotsByDay.value[selectedDay.value] || [])
const label = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: timeZone.value, weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
const dateLabel = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00Z`))
const lastDateLabel = computed(() => limits.value?.maxDate ? dateLabel(limits.value.maxDate) : '')
const clearSelection = () => { selected.value = ''; selectedDay.value = '' }

const loadMonth = async (value: string, force = false) => {
  if (!months.value.includes(value)) return
  const version = ++requestId
  controller?.abort()
  controller = new AbortController()
  month.value = value
  monthSlots.value = []
  clearSelection()
  error.value = ''
  loading.value = true
  try {
    const stored = cache.get(value)
    const response = !force && stored && Date.now() - stored.fetchedAt < 60000
      ? stored.response
      : await $fetch<AvailabilityResponse>(`/api/aventures/${props.outing.slug}/availability`, { query: outingCalendarMonthRange(value), signal: controller.signal })
    if (version !== requestId) return
    limits.value = response
    cache.set(value, { response, fetchedAt: Date.now() })
    if (response.unavailableReason) { error.value = response.unavailableReason; return }
    if (!months.value.includes(value)) {
      if (months.value.length) await loadMonth(value < months.value[0]! ? months.value[0]! : months.value[months.value.length - 1]!, true)
      return
    }
    monthSlots.value = response.slots
  } catch (e: any) {
    if (version === requestId) error.value = e?.data?.message || 'Impossible de vérifier les disponibilités de ce mois. Réessaie dans un instant.'
  } finally { if (version === requestId) loading.value = false }
}

const initialize = async () => {
  const version = ++requestId
  controller?.abort()
  controller = new AbortController()
  cache.clear()
  loading.value = true
  initialized.value = false
  error.value = ''
  month.value = ''
  monthSlots.value = []
  clearSelection()
  try {
    const response = await $fetch<AvailabilityResponse>(`/api/aventures/${props.outing.slug}/availability`, { signal: controller.signal })
    if (version !== requestId) return
    limits.value = response
    initialized.value = true
    if (response.unavailableReason) error.value = response.unavailableReason
    else if (months.value.length) await loadMonth(months.value[0]!)
  } catch (e: any) {
    if (version === requestId) error.value = e?.data?.message || 'Impossible de charger le calendrier. Réessaie dans un instant.'
  } finally {
    if (version === requestId) { loading.value = false; initialized.value = true }
  }
}
const chooseDay = (day: string) => {
  if (loading.value || reserving.value || !slotsByDay.value[day]?.length) return
  selectedDay.value = day
  const slots = slotsByDay.value[day]!
  selected.value = slots.length === 1 ? slots[0]!.start : ''
  success.value = ''; error.value = ''
}
const retry = () => month.value ? loadMonth(month.value, true) : initialize()

const reserve = async () => {
  if (!selected.value || loading.value || reserving.value || !bookingGroupSchema.safeParse({ participants: participants.value, groupMembers: groupMembers.value }).success || participants.value > props.outing.placesMax) return
  error.value = ''; success.value = ''
  if (loggedIn.value && user.value?.role !== 'CLIMBER') { error.value = 'Connecte-toi avec un compte grimpeur pour réserver.'; return }
  if (!loggedIn.value || !user.value?.onboarded) {
    localStorage.setItem('bdk_pending_ondemand', JSON.stringify({ slug: props.outing.slug, start: selected.value, participants: participants.value, groupMembers: groupMembers.value, expires: Date.now() + 30 * 60000 }))
    if (!loggedIn.value) openModal()
    else router.push('/onboarding')
    return
  }
  reserving.value = true
  try {
    await $fetch(`/api/aventures/${props.outing.slug}/book-on-demand`, { method: 'POST', body: { start: selected.value, participants: participants.value, groupMembers: groupMembers.value } })
    success.value = 'Ta réservation est enregistrée. Le départ est ouvert ; le moniteur prend le relais sur WhatsApp pour l’organisation et le règlement.'
    clearSelection()
    cache.clear()
    emit('booked')
    if (month.value) await loadMonth(month.value, true)
  } catch (e: any) {
    const message = e?.data?.message || 'La réservation n’a pas pu être enregistrée. Vérifie à nouveau les disponibilités.'
    if (e?.statusCode === 409 || e?.response?.status === 409) {
      cache.clear()
      if (month.value) await loadMonth(month.value, true)
    }
    error.value = message
  } finally { reserving.value = false }
}
const resume = async () => {
  if (!import.meta.client || !initialized.value || loading.value || reserving.value || !loggedIn.value || !user.value?.onboarded) return
  const raw = localStorage.getItem('bdk_pending_ondemand')
  if (!raw) return
  try {
    const pending = JSON.parse(raw)
    if (pending.slug !== props.outing.slug) return
    localStorage.removeItem('bdk_pending_ondemand')
    if (pending.expires < Date.now() || typeof pending.start !== 'string' || !Number.isFinite(+new Date(pending.start))) return
    const group = bookingGroupSchema.safeParse(pending)
    if (!group.success) return
    const day = localDate(new Date(pending.start), timeZone.value)
    if (months.value.includes(day.slice(0, 7)) && month.value !== day.slice(0, 7)) await loadMonth(day.slice(0, 7))
    selectedDay.value = day; selected.value = pending.start; participants.value = group.data.participants
    groupMembers.value = group.data.groupMembers
    await reserve()
  } catch { localStorage.removeItem('bdk_pending_ondemand') }
}
onMounted(initialize)
watch([() => user.value?.onboarded, loggedIn, initialized, loading], resume)
watch(() => props.outing.slug, initialize)
onBeforeUnmount(() => { requestId++; controller?.abort() })
</script>

<template>
  <section class="mt-6 min-w-0 space-y-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
    <div><h3 class="font-semibold text-gray-900">{{ outing.sessions?.length ? 'Choisir une autre date' : 'Réserver une sortie à la demande' }}</h3><p class="mt-1 text-xs text-gray-600">{{ outing.offreType === 'FORFAIT' ? 'Choisis la première séance. L’inscription couvre le forfait complet ; le moniteur organise les suivantes avec le groupe.' : 'Choisis une date disponible dans le calendrier du moniteur. La réservation ouvre un départ que d’autres grimpeurs pourront rejoindre, dans la limite des places disponibles.' }}</p></div>
    <p v-if="limits?.onDemandFrom && limits?.onDemandUntil" class="text-xs font-semibold text-amber-900">{{ outing.offreType === 'FORFAIT' ? 'Première séance proposée' : 'Sortie proposée' }} du {{ dateLabel(limits.onDemandFrom) }} au {{ dateLabel(limits.onDemandUntil) }} inclus.</p>
    <p v-if="lastDateLabel && months.length" class="text-xs font-medium text-gray-600">Réservations possibles jusqu’au {{ lastDateLabel }}.</p>
    <OutingAvailabilityCalendar v-if="month && months.length && limits?.minDate && limits?.maxDate" :month="month" :min-date="limits.minDate" :max-date="limits.maxDate" :available-days="availableDays" :selected-day="selectedDay" :loading="loading" :disabled="reserving" @month="loadMonth" @select="chooseDay" />
    <p v-if="loading" role="status" class="text-sm text-gray-600">Vérification des disponibilités…</p>
    <p v-else-if="!error && !Object.keys(availableDays).length" class="text-sm text-gray-600">{{ months.length ? 'Aucun créneau disponible ce mois-ci. Consulte un autre mois du calendrier.' : 'Aucun créneau disponible sur la période ouverte par le moniteur.' }}</p>
    <p v-else-if="!error && !selectedDay" class="text-sm text-gray-600">Sélectionne une date colorée pour voir les horaires.</p>
    <div v-if="selectedDay && daySlots.length && !loading" class="space-y-3">
      <h4 class="text-sm font-semibold text-gray-900">{{ outingCalendarDateLabel(selectedDay) }}</h4>
      <label v-for="slot in daySlots" :key="slot.start" class="flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 text-sm text-gray-900" :class="selected === slot.start ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200'"><input v-model="selected" type="radio" :value="slot.start" name="outing-slot" :disabled="reserving" class="mt-1" /><span>{{ label(slot.start) }}<span class="mt-1 block text-xs text-gray-500">Fin : {{ label(slot.end) }}</span></span></label>
    </div>
    <template v-if="selected && !loading">
      <BookingGroupFields v-model="participants" v-model:group-members="groupMembers" :max="outing.placesMax" :disabled="reserving" />
      <p class="text-sm font-semibold text-gray-900">{{ (outing.prixParPersonne * participants).toLocaleString('fr-FR') }} €{{ outing.offreType === 'FORFAIT' ? ' pour le forfait complet' : '' }} · règlement auprès du moniteur</p>
      <button type="button" :disabled="reserving || !Number.isInteger(participants) || participants < 1 || participants > outing.placesMax" class="w-full rounded-full bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" @click="reserve">{{ reserving ? 'Réservation…' : 'Réserver ce créneau' }}</button>
    </template>
    <div v-if="error" role="alert" class="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{{ error }}</p><button v-if="!reserving" type="button" class="font-semibold underline" :disabled="loading" @click="retry">Réessayer les disponibilités</button></div>
    <p v-if="success" role="status" class="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{{ success }}</p>
  </section>
</template>
