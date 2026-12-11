<script setup lang="ts">
import { StarIcon } from '@heroicons/vue/24/solid'
import type { GooglePlaceSummary } from '~~/shared/types/google-place'

defineProps<{ business: GooglePlaceSummary }>()
const ratingLabel = (rating: number) => rating.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
const visitLabel = (value: string) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T12:00:00Z`))
const publishedLabel = (value: string) => Number.isFinite(+new Date(value)) ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(value)) : ''
</script>

<template>
  <section class="min-w-0 rounded-3xl border border-white/15 bg-brand-900/30 p-5 sm:p-6" aria-labelledby="guide-google-title" data-guide-google>
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="guide-google-title" class="text-lg font-semibold text-white">{{ business.source === 'business-profile' ? 'Les derniers avis Google' : 'Les avis des grimpeurs' }}</h2>
        <div v-if="business.rating != null" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span class="text-xl font-semibold text-white">{{ ratingLabel(business.rating) }}<span class="text-sm font-normal text-brand-100/70"> / 5</span></span>
          <span class="inline-flex text-secondaryBrand-300" aria-hidden="true"><StarIcon v-for="star in 5" :key="star" class="h-4 w-4" :class="star <= Math.round(business.rating) ? '' : 'opacity-30'" /></span>
          <a v-if="business.reviewCount != null && business.reviewsUrl" :href="business.reviewsUrl" target="_blank" rel="noopener noreferrer" class="rounded text-brand-100/85 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">{{ business.reviewCount }} avis</a>
        </div>
      </div>
      <span class="whitespace-nowrap text-sm font-normal not-italic tracking-normal text-white" translate="no">Google Maps</span>
    </header>

    <ul v-if="business.reviews.length" role="list" aria-label="Avis Google" class="mt-4 flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-3 sm:pb-0">
      <li v-for="(review, index) in business.reviews" :key="review.url || index" class="flex w-64 max-w-[90%] shrink-0 flex-col rounded-2xl border border-white/10 bg-white/5 p-4 sm:min-w-0 sm:w-auto sm:max-w-none" data-google-review>
        <div class="flex items-center gap-2">
          <img v-if="review.authorPhotoUrl" :src="review.authorPhotoUrl" alt="" class="h-8 w-8 shrink-0 rounded-full object-cover" width="32" height="32" loading="lazy" referrerpolicy="no-referrer" />
          <div class="min-w-0">
            <a v-if="review.authorUrl" :href="review.authorUrl" target="_blank" rel="noopener noreferrer" class="block break-words rounded text-sm font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">{{ review.authorName || 'Auteur de l’avis' }}</a>
            <p v-else class="break-words text-sm font-semibold text-white">{{ review.authorName || 'Auteur de l’avis' }}</p>
            <time v-if="review.relativeTime" :datetime="review.publishedAt || undefined" class="block text-xs text-brand-100/70">{{ review.relativeTime }}</time>
            <time v-else-if="review.publishedAt" :datetime="review.publishedAt" class="block text-xs text-brand-100/70">{{ publishedLabel(review.publishedAt) }}</time>
          </div>
        </div>
        <div v-if="review.rating != null" class="mt-2 flex text-secondaryBrand-300" :aria-label="`${ratingLabel(review.rating)} sur 5`">
          <StarIcon v-for="star in 5" :key="star" class="h-3.5 w-3.5" :class="star <= Math.round(review.rating) ? '' : 'opacity-30'" aria-hidden="true" />
        </div>
        <blockquote v-if="review.text" class="mt-2 line-clamp-3 break-words text-sm leading-6 text-brand-100/90">{{ review.text }}</blockquote>
        <p v-else class="mt-2 text-sm italic text-brand-100/70">Avis sans commentaire.</p>
        <p v-if="review.visitDate" class="mt-2 text-xs text-brand-100/70">Visite en {{ visitLabel(review.visitDate) }}</p>
        <a v-if="review.url" :href="review.url" target="_blank" rel="noopener noreferrer" class="mt-3 self-start rounded text-xs font-medium text-secondaryBrand-300 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">Lire l’avis sur Google</a>
        <a v-else-if="business.reviewsUrl" :href="business.reviewsUrl" target="_blank" rel="noopener noreferrer" class="mt-3 self-start rounded text-xs font-medium text-secondaryBrand-300 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">Voir les avis sur Google</a>
      </li>
    </ul>
    <p v-else class="mt-3 text-sm leading-6 text-brand-100/80">{{ business.reviewCount === 0 ? 'Aucun avis pour le moment. Partage ton expérience après une sortie.' : 'Retrouve les retours des grimpeurs sur la fiche Google et partage ton expérience après une sortie.' }}</p>

    <div class="mt-4 flex flex-wrap items-center gap-3">
      <a v-if="business.writeReviewUrl" :href="business.writeReviewUrl" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center rounded-xl bg-secondaryBrand-300 px-4 py-2.5 text-sm font-semibold text-brand-950 transition hover:bg-secondaryBrand-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">Laisser un avis</a>
      <a v-if="business.url" :href="business.url" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center rounded-xl border border-white/20 px-4 py-2.5 text-sm font-medium text-white transition hover:border-secondaryBrand-300 hover:text-secondaryBrand-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondaryBrand-300">Voir la fiche Google</a>
    </div>
    <p v-if="business.reviews.length" class="mt-3 text-xs leading-5 text-brand-100/65">{{ business.source === 'business-profile' ? 'Les trois derniers avis, classés par date de mise à jour par Google, avec ou sans commentaire.' : 'Sélection d’avis avec commentaire, classés par pertinence par Google.' }}</p>
  </section>
</template>
