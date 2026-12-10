# Nuxt Minimal Starter

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.

## Sorties escalade et Google Agenda

Le catalogue public est `/sorties-escalade` ; les anciennes adresses
`/stages-escalade` redirigent en 301. Les URLs des API et du back-office
`/moniteurs/aventures` sont conservées. La migration
`20261207180000_outings_calendar` est additive et conserve les offres et
réservations existantes comme sorties classiques.

Pour activer les réservations à la demande :

1. Activer Google Calendar API dans le projet Google Cloud OAuth.
2. Configurer `GOOGLE_CALENDAR_CLIENT_ID` et `GOOGLE_CALENDAR_CLIENT_SECRET`
   (sinon la paire `GOOGLE_GUIDE_CLIENT_ID/SECRET`, puis la paire
   `GOOGLE_CLIMBER_CLIENT_ID/SECRET` sont utilisées). Une paire partiellement
   renseignée déclenche une erreur explicite ; les identifiants de clients
   différents ne sont jamais mélangés.
3. Ajouter le callback exact `${PUBLIC_URL}/api/guides/calendar/callback`
   aux URI autorisés ; en production :
   `https://www.brigadedukiff.com/api/guides/calendar/callback`.
   En local avec `PUBLIC_URL=http://localhost:3000`, ajouter
   `http://localhost:3000/api/guides/calendar/callback` au client OAuth retenu,
   même si ses callbacks de connexion au site sont déjà autorisés.
4. Déclarer les scopes `calendar.calendarlist.readonly`,
   `calendar.events.freebusy`, `calendar.events.owned`. Finaliser la
   configuration de consentement Google pour les moniteurs autorisés.
5. Définir une clé stable `GOOGLE_CALENDAR_TOKEN_KEY` d’au moins 32 caractères.
   Sans cette variable, `NUXT_SESSION_PASSWORD` est utilisée : sa rotation
   impose alors de reconnecter tous les agendas. Les tokens sont chiffrés
   en base avec AES-256-GCM et ne sont jamais renvoyés au navigateur.
6. Chaque moniteur connecte son compte depuis **Mes disponibilités**, choisit
   un agenda dont il est propriétaire et définit ses plages, saisons,
   préavis et horizon. Par défaut aucune plage n’est ouverte. Les plages
   non réservables permettent d’exclure des horaires ou journées entières,
   chaque semaine ou sur une période (date de fin incluse), notamment pour
   les vacances. Elles sont prioritaires pour les nouvelles sorties à la
   demande ; les départs déjà programmés conservent leurs inscriptions.

Les plages réservables peuvent être hebdomadaires ou couvrir une période
de plusieurs jours : les mêmes horaires s’appliquent alors à chaque jour,
week-ends et date de fin inclus. Les deux dates sont obligatoires pour une
période. Les exclusions, l’agenda, le préavis et l’horizon restent applicables.

Chaque sortie peut aussi limiter ses dates à la demande à une saison, depuis
sa fiche : début et fin inclus obligatoires si la restriction est activée.
Les créneaux respectent à la fois cette saison et les disponibilités du
moniteur. Une sortie de plusieurs jours doit tenir entièrement dans la saison ;
pour un forfait, la restriction concerne la première séance. Les départs déjà
programmés restent accessibles. Sans restriction, le fonctionnement reste
inchangé. La migration `20261210120000_outing_season` ajoute les deux dates
facultatives sans modifier les sorties existantes.

Le catalogue public masque les sorties sans départ futur si leur moniteur
n’a pas d’agenda connecté avec des plages réservables valides, comme les
profils moniteurs. Chaque connexion ou reconnexion OAuth réussie remet les
sorties du moniteur en non publié, dans la même transaction que la connexion.
Les sessions et inscriptions sont conservées ; une connexion refusée ou en
échec ne change aucun statut de publication.

Une journée entière à la demande exige une plage continue d’au moins huit
heures sur chacune des journées concernées. Une demi-journée occupe quatre
heures ; pour une durée en x,5 jours, elle se place le dernier jour. Les horaires
peuvent varier d’un jour à l’autre, sans raccourcir les journées entières.

Seuls les agendas cochés dans « Agendas à consulter pour éviter les conflits »
sont interrogés. L’agenda choisi pour inscrire les départs n’est pas ajouté
automatiquement à cette sélection. Les départs déjà ouverts sur le site
bloquent les chevauchements, même si leur agenda Google n’est pas coché.

La réservation vérifie Google puis crée un événement privé occupé. Une
transaction courte vérifie à nouveau les départs et crée la session avec
sa réservation. Les appels Google restent hors transaction pour respecter
la limite de Turso. Les demandes concurrentes sont sérialisées en base ;
un éventuel événement doublon est supprimé. Une panne Google
bloque la création, sans enregistrer une réservation incertaine ; une erreur
après insertion Google déclenche une suppression compensatoire. Un échec de
compensation est journalisé en Error (`calendar_cleanup_failed` ou
`reschedule_restore_failed`) et doit être vérifié dans l’agenda. Les
changements simultanés directement dans Google restent possibles entre la
vérification et l’écriture : les deux services n’ont pas de transaction commune.

La réservation est enregistrée immédiatement ; le seuil minimum indique
si le groupe est suffisant pour confirmer le départ, sans ajouter de validation
manuelle de l’inscription. Aucun paiement n’est encaissé sur le site. La
suppression du dernier inscrit conserve le départ et son événement. Le
moniteur peut retirer un départ sans réservation active ; il reste dans
l’historique et la fiche publiée revient à la demande sans prochain départ.
Les départs créés manuellement sont pris en compte dans les disponibilités
du site ; les événements Google sont créés pour les départs à la demande.

Depuis la gestion des inscriptions, un moniteur peut supprimer définitivement
une réservation de ses propres sorties après confirmation. La suppression et
le recalcul des places sont atomiques. Un départ futur complet est rouvert si
des places se libèrent ; les départs supprimés ou en brouillon gardent leur statut.

Un forfait indique le nombre de séances, la durée d’une séance, le prix
complet par personne et une période en jours depuis la première séance.
Une réservation couvre tout le forfait. Seule la première séance bloque
l’agenda ; le moniteur organise les autres avec son groupe sur WhatsApp.
Le format et la durée ne peuvent plus changer tant qu’un départ futur existe.

Vérification locale (Google et WhatsApp simulés, bases temporaires) :

```bash
TSX_TSCONFIG_PATH=.nuxt/tsconfig.server.json node --import tsx --test tests/*.test.ts
npm run build
```

Références Google : [FreeBusy](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query),
[création d’événement](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert),
[scopes](https://developers.google.com/workspace/calendar/api/auth).

Contrainte Turso : [transactions interactives libSQL](https://github.com/tursodatabase/turso-docs/blob/main/sdk/ts/reference.mdx).
