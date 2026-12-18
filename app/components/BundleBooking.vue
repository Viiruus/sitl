<script setup lang="ts">
import { bookingGroupSchema, type BookingGroupMember } from '~~/shared/utils/booking-group'
import { formatBundleSummary } from '~~/shared/utils/outing-bundle'
const props = defineProps<{ outing: any }>()
const emit = defineEmits<{ booked: [] }>()
const { loggedIn, user } = useUserSession()
const { openModal } = useAuthModal()
const router = useRouter()
const participants = ref(1)
const groupMembers = ref<BookingGroupMember[]>([])
const saving = ref(false)
const error = ref('')
const success = ref('')
const remaining = computed(() => Math.max(0, props.outing.placesMax - (props.outing.bundlePlacesReserved || 0)))
const register = async () => {
  if (saving.value || !bookingGroupSchema.safeParse({ participants: participants.value, groupMembers: groupMembers.value }).success || participants.value > remaining.value) return
  error.value = ''
  if (loggedIn.value && user.value?.role !== 'CLIMBER') { error.value = 'Connecte-toi avec un compte grimpeur pour t’inscrire.'; return }
  if (!loggedIn.value || !user.value?.onboarded) {
    localStorage.setItem('bdk_pending_bundle', JSON.stringify({ slug: props.outing.slug, participants: participants.value, groupMembers: groupMembers.value, expires: Date.now() + 30 * 60000 }))
    if (!loggedIn.value) openModal()
    else await router.push('/onboarding')
    return
  }
  saving.value = true
  try {
    await $fetch(`/api/aventures/${props.outing.slug}/book-bundle`, { method: 'POST', body: { participants: participants.value, groupMembers: groupMembers.value } })
    success.value = 'Ton inscription au forfait est enregistrée. Le moniteur prend le relais sur WhatsApp pour organiser les séances et le règlement.'
    emit('booked')
  } catch (e: any) { error.value = e?.data?.message || 'L’inscription n’a pas pu être enregistrée. Réessaie dans un instant.' }
  finally { localStorage.removeItem('bdk_pending_bundle'); saving.value = false }
}
const resume = async () => {
  if (!import.meta.client || !loggedIn.value || !user.value?.onboarded || user.value?.role !== 'CLIMBER' || saving.value) return
  const raw = localStorage.getItem('bdk_pending_bundle')
  if (!raw) return
  try {
    const pending = JSON.parse(raw)
    if (pending.slug !== props.outing.slug) return
    if (pending.expires <= Date.now() || !Number.isInteger(pending.participants) || pending.participants < 1 || pending.participants > 20) { localStorage.removeItem('bdk_pending_bundle'); return }
    const group = bookingGroupSchema.safeParse(pending)
    if (!group.success) { localStorage.removeItem('bdk_pending_bundle'); return }
    participants.value = group.data.participants
    groupMembers.value = group.data.groupMembers
    await register()
  } catch { localStorage.removeItem('bdk_pending_bundle') }
}
onMounted(resume)
watch([loggedIn, () => user.value?.onboarded], resume)
</script>

<template>
  <section class="mt-6 space-y-4 rounded-3xl border border-amber-200 bg-amber-50/60 p-4" data-bundle-booking>
    <h3 class="font-semibold text-gray-900">Inscription au forfait complet</h3>
    <p class="text-sm font-semibold text-gray-800">{{ formatBundleSummary(outing) }}</p>
    <p class="text-sm text-gray-600">Inscris-toi sans choisir de date de séance. Le moniteur organise ensuite les séances avec toi pendant la période du forfait.</p>
    <p v-if="outing.bundleUserIsBooked || success" role="status" class="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{{ success || 'Tu es déjà inscrit·e à ce forfait.' }}</p>
    <template v-else-if="outing.bundleRegistrationAvailable && remaining > 0">
      <BookingGroupFields v-model="participants" v-model:group-members="groupMembers" :max="remaining" :disabled="saving" />
      <p class="text-xs text-gray-600">{{ remaining }} place{{ remaining > 1 ? 's' : '' }} disponible{{ remaining > 1 ? 's' : '' }}</p>
      <p class="text-sm font-semibold text-gray-900">{{ (outing.prixParPersonne * participants).toLocaleString('fr-FR') }} € pour le forfait complet · règlement auprès du moniteur</p>
      <button type="button" class="w-full rounded-full bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" :disabled="saving || !Number.isInteger(participants) || participants < 1 || participants > remaining" @click="register">{{ saving ? 'Inscription…' : 'M’inscrire au forfait' }}</button>
    </template>
    <p v-else class="text-sm text-gray-600">{{ outing.bundleRegistrationAvailable ? 'Ce forfait est complet.' : 'La période d’inscription à ce forfait est terminée.' }}</p>
    <p v-if="error" role="alert" class="rounded-xl bg-red-50 p-3 text-sm text-red-700">{{ error }}</p>
  </section>
</template>
