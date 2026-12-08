<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import { outingCalendarDays, outingCalendarMonths, outingCalendarMonthLabel, outingCalendarDateLabel } from '~~/shared/utils/outing-calendar'

const props = defineProps<{
  month: string
  minDate: string
  maxDate: string
  availableDays: Record<string, number>
  selectedDay: string
  loading: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ month: [value: string]; select: [day: string] }>()
const months = computed(() => outingCalendarMonths(props.minDate, props.maxDate))
const monthIndex = computed(() => months.value.indexOf(props.month))
const days = computed(() => outingCalendarDays(props.month))
const weekdays = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const enabled = (day: string) => !props.loading && !props.disabled && day >= props.minDate && day <= props.maxDate && Boolean(props.availableDays[day])
const changeMonth = (offset: number) => {
  const month = months.value[monthIndex.value + offset]
  if (month) emit('month', month)
}
</script>

<template>
  <div class="min-w-0 rounded-2xl border border-gray-200 bg-white p-3 text-gray-900" role="group" aria-label="Calendrier des disponibilités" :aria-busy="loading">
    <div class="mb-4 flex min-w-0 items-center gap-2">
      <button type="button" aria-label="Mois précédent" :disabled="disabled || monthIndex <= 0" class="shrink-0 rounded-full p-2 text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-30" @click="changeMonth(-1)"><ChevronLeftIcon class="size-5" aria-hidden="true" /></button>
      <label class="min-w-0 flex-1"><span class="sr-only">Choisir un mois</span><select :value="month" :disabled="disabled" aria-label="Choisir un mois" class="block w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm font-semibold capitalize focus:border-brand-500 focus:outline-none" @change="emit('month', ($event.target as HTMLSelectElement).value)"><option v-for="value in months" :key="value" :value="value">{{ outingCalendarMonthLabel(value) }}</option></select></label>
      <button type="button" aria-label="Mois suivant" :disabled="disabled || monthIndex < 0 || monthIndex >= months.length - 1" class="shrink-0 rounded-full p-2 text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-30" @click="changeMonth(1)"><ChevronRightIcon class="size-5" aria-hidden="true" /></button>
    </div>
    <div class="grid grid-cols-7 gap-1 text-center text-xs" aria-hidden="true"><span v-for="(day, index) in weekdays" :key="index" class="py-1 font-semibold text-gray-500">{{ day }}</span></div>
    <div class="grid grid-cols-7 gap-1">
      <template v-for="(day, index) in days" :key="day || `blank-${index}`">
        <button v-if="day" type="button" :data-calendar-day="day" :disabled="!enabled(day)" :aria-pressed="selectedDay === day" :aria-label="`${outingCalendarDateLabel(day)}, ${enabled(day) ? `${availableDays[day]} créneau(x) disponible(s)` : 'indisponible'}`" class="flex min-w-0 items-center justify-center rounded-full py-2.5 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600 disabled:cursor-default" :class="selectedDay === day ? 'bg-brand-600 font-bold text-white' : enabled(day) ? 'bg-brand-50 font-semibold text-brand-700 hover:bg-brand-100' : 'text-gray-300'" @click="emit('select', day)">{{ Number(day.slice(-2)) }}</button>
        <span v-else aria-hidden="true" />
      </template>
    </div>
    <p class="mt-3 flex items-center gap-2 text-xs text-gray-600"><span class="size-2.5 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />Dates disponibles</p>
  </div>
</template>
