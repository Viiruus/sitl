<script setup lang="ts">
import { resolvePublicSiteUrl } from '~~/shared/utils/site-url'

const runtimeConfig = useRuntimeConfig()
const canonicalUrl = computed(() => {
  try {
    return new URL('/sorties-escalade', resolvePublicSiteUrl(runtimeConfig.public.publicUrl)).toString()
  } catch {
    return '/sorties-escalade'
  }
})

useHead(() => ({
  link: [
    {
      rel: 'canonical',
      href: canonicalUrl.value,
    },
  ],
}))

useSeoMeta({
  title: 'Sorties escalade · départs, sorties à la demande et forfaits',
  description:
    'Sorties escalade en falaise, grande voie, bloc et via ferrata. Rejoins un départ, choisis ta date ou progresse avec un forfait de plusieurs séances.',
  robots: 'index, follow, max-image-preview:large',
})
</script>

<template>
  <div class="bg-brand-950">
    <AppHeader />

    <div class="relative isolate overflow-hidden bg-brand-950 pt-32">
      <div class="mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-8">
        <picture class="absolute inset-0 -z-10 block size-full">
          <source
            type="image/webp"
            srcset="/images/optimized/falaise-calanques2-480.webp 480w, /images/optimized/falaise-calanques2-768.webp 768w, /images/optimized/falaise-calanques2-1024.webp 1024w, /images/optimized/falaise-calanques2-1440.webp 1440w, /images/optimized/falaise-calanques2-1920.webp 1920w"
            sizes="100vw"
          />
          <img
            src="/images/falaise-Calanques2.jpg"
            alt="Sorties d'escalade par les moniteurs de la Brigade du kiff"
            class="size-full object-cover opacity-30"
            width="4000"
            height="1848"
            fetchpriority="high"
            loading="eager"
            decoding="async"
          />
        </picture>

        <section class="relative isolate overflow-hidden py-24 sm:py-20">
          <div class="max-w-5xl space-y-6">
            <h1 class="text-4xl font-semibold tracking-tight text-pretty text-white sm:text-5xl">
              Trouve ta prochaine sortie escalade
            </h1>
            <p class="text-base text-brand-100/80">
              Rejoins un prochain départ ou choisis une date dans les disponibilités d’un moniteur. D’une demi-journée de découverte au forfait de plusieurs séances, réserve ta sortie puis prépare-la avec ton moniteur sur WhatsApp. Le règlement se fait directement avec lui.
            </p>
          </div>
        </section>
      </div>
    </div>

    <StageExplorer />
  </div>

  <AppFooter />
</template>
