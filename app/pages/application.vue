<script setup lang="ts">
import { resolvePublicSiteUrl } from '~~/shared/utils/site-url'

const config = useRuntimeConfig()
useSeoMeta({
  title: 'L’application Brigade du kiff',
  description: 'Présentation de Brigade du kiff : sorties d’escalade, réservation et gestion des disponibilités des moniteurs avec Google Agenda.',
  robots: 'noindex, nofollow',
})
useHead({ link: [{ rel: 'canonical', href: new URL('/application', resolvePublicSiteUrl(config.public.publicUrl)).toString() }] })

const permissions = [
  { title: 'Choisir les agendas', scope: 'calendar.calendarlist.readonly', description: 'Afficher la liste des agendas accessibles au moniteur pour lui permettre de choisir les agendas à consulter et celui où inscrire ses départs.' },
  { title: 'Vérifier les disponibilités', scope: 'calendar.events.freebusy', description: 'Consulter les périodes occupées des agendas cochés par le moniteur pour éviter de proposer des créneaux en conflit avec ses engagements.' },
  { title: 'Inscrire et gérer les départs', scope: 'calendar.events.owned', description: 'Créer les événements liés aux réservations dans un agenda dont le moniteur est propriétaire, les déplacer avec le départ ou les retirer lorsque le départ est supprimé. Lors d’un déplacement, les événements de cet agenda servent aussi à vérifier les conflits.' },
]
</script>

<template>
  <div class="min-h-screen bg-brand-950 text-white">
    <AppHeader />
    <main class="mx-auto max-w-5xl px-4 pb-20 pt-32 sm:px-6 sm:pt-40 lg:px-8">
      <header class="max-w-3xl">
        <p class="text-sm font-semibold text-secondaryBrand-300">Présentation de l’application</p>
        <h1 class="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">Brigade du kiff</h1>
        <p class="mt-5 text-lg leading-8 text-brand-100/90">Une plateforme pour trouver une sortie d’escalade encadrée, réserver une place et organiser les départs avec des moniteur·ices locaux.</p>
        <p class="mt-4 text-base leading-7 text-brand-100/80">Le service est porté par l’association Brigade du Kiff. Les sorties et les profils des moniteurs sont consultables librement. Un compte est nécessaire pour réserver ou gérer son activité de moniteur.</p>
      </header>

      <div class="mt-9 grid gap-5 md:grid-cols-2">
        <section class="rounded-2xl border border-white/15 bg-white/5 p-5 sm:p-6" aria-labelledby="climbers-title">
          <h2 id="climbers-title" class="text-xl font-semibold text-secondaryBrand-300">Pour les grimpeurs</h2>
          <p class="mt-3 text-base leading-7 text-brand-100/85">Découvrir les moniteurs, rejoindre un départ programmé, choisir une date pour une sortie à la demande ou s’inscrire à un forfait de plusieurs séances.</p>
          <p class="mt-3 text-base leading-7 text-brand-100/85">Après la réservation, le moniteur organise la suite avec ses clients, notamment par WhatsApp. Le règlement de la sortie se fait auprès du moniteur ; la réservation sur le site ne déclenche aucun paiement en ligne.</p>
        </section>
        <section class="rounded-2xl border border-white/15 bg-white/5 p-5 sm:p-6" aria-labelledby="guides-title">
          <h2 id="guides-title" class="text-xl font-semibold text-secondaryBrand-300">Pour les moniteurs</h2>
          <p class="mt-3 text-base leading-7 text-brand-100/85">Présenter leur activité, publier leurs sorties, gérer leurs départs et leurs inscriptions, et définir les périodes pendant lesquelles ils souhaitent encadrer.</p>
          <p class="mt-3 text-base leading-7 text-brand-100/85">La connexion à Google Agenda permet d’ouvrir de nouvelles dates à la demande en tenant compte des disponibilités réelles du moniteur. Elle n’est pas nécessaire pour consulter le site ou rejoindre un départ déjà programmé.</p>
        </section>
      </div>

      <section id="google-agenda" class="mt-10 rounded-3xl border border-white/15 bg-brand-900/40 p-5 sm:p-8" aria-labelledby="calendar-title">
        <h2 id="calendar-title" class="text-2xl font-semibold text-white">Pourquoi connecter Google Agenda ?</h2>
        <p class="mt-4 text-base leading-7 text-brand-100/85">Le moniteur choisit les agendas à consulter, l’agenda où inscrire les départs, ses plages réservables, ses absences, le préavis minimum et l’horizon de réservation. Les créneaux proposés respectent aussi la saison et la durée de chaque sortie.</p>
        <p class="mt-3 text-base leading-7 text-brand-100/85">Lorsqu’un grimpeur réserve une nouvelle date disponible, Brigade du kiff crée un départ et un événement privé occupé dans l’agenda choisi. D’autres grimpeurs peuvent rejoindre ce départ jusqu’à sa capacité maximale. Pour un forfait, seule la première séance est bloquée dans l’agenda ; le moniteur organise les suivantes avec le groupe.</p>

        <h3 class="mt-7 text-lg font-semibold text-secondaryBrand-300">Les accès demandés et leur utilité</h3>
        <ul class="mt-4 space-y-4" role="list">
          <li v-for="permission in permissions" :key="permission.scope" class="rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
            <h4 class="text-base font-semibold text-white">{{ permission.title }}</h4>
            <p class="mt-2 text-base leading-7 text-brand-100/85">{{ permission.description }}</p>
            <p class="mt-3 break-all font-mono text-xs leading-5 text-brand-100/65">https://www.googleapis.com/auth/{{ permission.scope }}</p>
          </li>
        </ul>
        <p class="mt-5 text-base leading-7 text-brand-100/85">Les visiteurs voient les créneaux disponibles et les départs ouverts, pas le contenu des rendez-vous personnels du moniteur. Un agenda libre ne suffit pas à ouvrir une réservation : le moniteur doit aussi avoir défini des plages réservables.</p>
      </section>

      <section class="mt-10 space-y-4" aria-labelledby="google-services-title">
        <h2 id="google-services-title" class="text-2xl font-semibold text-white">Les autres connexions Google</h2>
        <p class="text-base leading-7 text-brand-100/85">La connexion au compte Brigade du kiff avec Google utilise les informations de base du profil, notamment le nom, l’adresse e-mail et l’identifiant Google. Elle est distincte de l’autorisation d’accès à Google Agenda.</p>
        <p class="text-base leading-7 text-brand-100/85">Un moniteur peut également connecter sa fiche établissement Google pour afficher sa note et ses derniers avis sur son profil public. Il choisit une fiche qu’il gère. Cette connexion est facultative et distincte de Google Agenda ; Brigade du kiff l’utilise pour lire les informations et les avis, sans les modifier sur Google.</p>
      </section>

      <section class="mt-10 rounded-3xl border border-secondaryBrand-300/25 bg-secondaryBrand-300/5 p-5 sm:p-8" aria-labelledby="privacy-title">
        <h2 id="privacy-title" class="text-2xl font-semibold text-white">Tes données et ton contrôle sur les accès</h2>
        <p class="mt-4 text-base leading-7 text-brand-100/85">Les connexions Google sont autorisées à ton initiative. Les jetons permettant l’accès durable à Google Agenda et aux fiches établissement sont chiffrés côté serveur. Les données Google servent aux fonctionnalités décrites sur cette page, sans vente de données ni utilisation à des fins de publicité ciblée.</p>
        <p class="mt-3 text-base leading-7 text-brand-100/85">Tu peux retirer l’autorisation depuis les <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer" class="font-semibold text-secondaryBrand-300 underline underline-offset-4">connexions de ton compte Google</a>. Pour demander la suppression des données ou de la connexion enregistrées par Brigade du kiff, écris à <a href="mailto:yo@brigadedukiff.com" class="font-semibold text-secondaryBrand-300 underline underline-offset-4">yo@brigadedukiff.com</a>.</p>
        <p class="mt-3 text-base leading-7 text-brand-100/85">L’utilisation des informations reçues des API Google respecte la <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" class="font-semibold text-secondaryBrand-300 underline underline-offset-4">Google API Services User Data Policy</a> et les exigences d’utilisation limitée (« Limited Use »), y compris celles applicables aux API Google Workspace.</p>
        <div class="mt-6 flex flex-wrap gap-3">
          <NuxtLink to="/politique-de-confidentialite#services-google" class="rounded-xl bg-secondaryBrand-300 px-4 py-3 text-sm font-semibold text-brand-950 transition hover:bg-secondaryBrand-200">Politique de confidentialité</NuxtLink>
          <NuxtLink to="/mentions-legales" class="rounded-xl border border-white/25 px-4 py-3 text-sm font-semibold text-white transition hover:border-secondaryBrand-300 hover:text-secondaryBrand-300">Mentions légales</NuxtLink>
        </div>
      </section>

      <p class="mt-8 text-sm leading-6 text-brand-100/65">Pour toute question sur l’application : <a href="mailto:yo@brigadedukiff.com" class="text-secondaryBrand-300 underline underline-offset-4">yo@brigadedukiff.com</a>. Présentation mise à jour le 11 décembre 2026.</p>
    </main>
    <AppFooter />
  </div>
</template>
