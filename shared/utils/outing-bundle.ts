import { z } from 'zod'
import { outingDateSchema, localDate, zonedDateTime } from './outing-availability'
import { formatDurationDays } from './aventure-schedule'

export const bundleFormats = [
  { value: 'DEMI_JOURNEE', label: 'Demi-journées', singular: 'demi-journée', plural: 'demi-journées', days: 0.5 },
  { value: 'JOURNEE', label: 'Journées', singular: 'journée', plural: 'journées', days: 1 },
  { value: 'WEEK_END', label: 'Week-ends', singular: 'week-end', plural: 'week-ends', days: 2 },
] as const
export type BundleFormat = typeof bundleFormats[number]['value']
export const bundleFields = {
  formatSeance: z.enum(['DEMI_JOURNEE', 'JOURNEE', 'WEEK_END']).nullable().optional(),
  forfaitDebut: outingDateSchema.nullable().optional(),
  forfaitFin: outingDateSchema.nullable().optional(),
}
export type Bundle = {
  offreType?: string
  formatSeance?: string | null
  nombreSeances?: number | null
  jours?: number | null
  periodeJours?: number | null
  forfaitDebut?: string | null
  forfaitFin?: string | null
}
export const bundleFormat = (value?: string | null) => bundleFormats.find(format => format.value === value)
export const formatBundleQuantity = (bundle: Bundle) => {
  const count = bundle.nombreSeances ?? 0
  const format = bundleFormat(bundle.formatSeance)
  return `${count} ${format ? count > 1 ? format.plural : format.singular : 'séances'}`
}
const dateLabel = (value: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`))
export const formatBundlePeriod = (bundle: Bundle) => bundle.forfaitDebut && bundle.forfaitFin
  ? `du ${dateLabel(bundle.forfaitDebut)} au ${dateLabel(bundle.forfaitFin)}`
  : `sur ${bundle.periodeJours} jours à partir de la première séance`
export const formatBundleSummary = (bundle: Bundle) => `${formatBundleQuantity(bundle)} ${formatBundlePeriod(bundle)}`
export const bundleSessionLabel = (bundle: Bundle) => bundleFormat(bundle.formatSeance)?.singular || `séance de ${formatDurationDays(bundle.jours)}`
export function completeWeekends(from: string, until: string) {
  const days = Math.round((+new Date(until) - +new Date(from)) / 86400000) + 1
  const firstSaturday = (6 - new Date(`${from}T12:00:00Z`).getUTCDay() + 7) % 7
  return Math.max(0, Math.floor((days - firstSaturday - 2) / 7) + 1)
}
export const isFixedBundle = (bundle: Bundle) => bundle.offreType === 'FORFAIT' && Boolean(bundle.forfaitDebut && bundle.forfaitFin)
export const bundleRegistrationOpen = (bundle: Bundle, now = new Date()) => isFixedBundle(bundle) && bundle.forfaitFin! >= localDate(now, 'Europe/Paris')
export const bundleEnrollmentDates = (bundle: Bundle) => ({
  dateDebut: zonedDateTime(bundle.forfaitDebut!, '00:00', 'Europe/Paris')!,
  dateFin: new Date(+zonedDateTime(bundle.forfaitFin!, '23:59', 'Europe/Paris')! + 59999),
})
export const bundleReservedPlaces = (sessions: any[]) => (sessions || []).filter(session => session.inscriptionForfait && session.statut !== 'ANNULE').reduce((total, session) => total + (session.placesReservees || 0), 0)
