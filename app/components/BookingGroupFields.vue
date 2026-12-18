<script setup lang="ts">
import type { BookingGroupMember } from '~~/shared/utils/booking-group'

const props = defineProps<{ max: number; disabled?: boolean }>()
const participants = defineModel<number>({ required: true })
const members = defineModel<BookingGroupMember[]>('groupMembers', { default: () => [] })
const capacity = computed(() => Math.max(0, Math.min(20, props.max)))
watch(participants, count => {
  const length = Number.isInteger(count) ? Math.min(19, Math.max(0, count - 1)) : 0
  members.value = Array.from({ length }, (_, index) => members.value[index] || { firstName: '', lastName: '', level: '' })
}, { immediate: true, flush: 'sync' })
</script>

<template>
  <div class="min-w-0 space-y-3" data-booking-group>
    <label class="block text-sm font-semibold text-gray-800">Nombre de participants
      <select v-model.number="participants" :disabled="disabled || !capacity" class="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-3 text-sm text-gray-900">
        <option v-for="count in capacity" :key="count" :value="count">{{ count }} personne{{ count > 1 ? 's' : '' }}</option>
      </select>
    </label>
    <p class="text-xs leading-relaxed text-gray-600">Toi compris. Une seule réservation pour tout le groupe : tu restes le contact du moniteur.</p>
    <details v-if="participants > 1" class="rounded-xl border border-gray-200 bg-white p-3">
      <summary class="cursor-pointer text-sm font-semibold text-gray-800">Les autres participants <span class="font-normal text-gray-500">(facultatif)</span></summary>
      <p class="mt-3 text-xs leading-relaxed text-gray-600">Aide le moniteur à préparer la sortie en précisant leur identité et leur niveau. Tu peux réserver sans remplir ces champs.</p>
      <fieldset v-for="(member, index) in members" :key="index" :disabled="disabled" class="mt-4 space-y-3 border-t border-gray-100 pt-3">
        <legend class="text-sm font-semibold text-gray-800">Participant {{ index + 2 }}</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block text-xs font-medium text-gray-700">Prénom<input v-model="member.firstName" type="text" maxlength="80" autocomplete="off" class="mt-1 block w-full min-w-0 rounded-lg border border-gray-300 p-2 text-sm" /></label>
          <label class="block text-xs font-medium text-gray-700">Nom<input v-model="member.lastName" type="text" maxlength="80" autocomplete="off" class="mt-1 block w-full min-w-0 rounded-lg border border-gray-300 p-2 text-sm" /></label>
        </div>
        <label class="block text-xs font-medium text-gray-700">Niveau et expérience<input v-model="member.level" type="text" maxlength="300" placeholder="Ex. : débutant, 5c en tête, à l’aise en grande voie…" class="mt-1 block w-full min-w-0 rounded-lg border border-gray-300 p-2 text-sm" /></label>
      </fieldset>
    </details>
  </div>
</template>
