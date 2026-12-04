# Incidents d’envoi des OTP WhatsApp

Un HTTP 200 de l’API Meta indique l’acceptation d’une demande, pas la livraison
du code. Un refus de paiement peut être signalé ensuite par le webhook
`messages`, avec un statut `failed` et le code Meta `131042`.

## Paiement expiré

Mettre à jour le moyen de paiement du compte WhatsApp Business dans Meta, puis
demander un nouveau code depuis le site. Les anciens codes peuvent avoir expiré
ou avoir été invalidés par une nouvelle demande. Le code applicatif ne peut pas
renouveler une carte ni lever un blocage de facturation Meta.

## Retours de livraison à activer dans Meta

- URL : `https://www.brigadedukiff.com/api/meta/whatsapp/webhook`.
- Jeton de vérification : variable serveur `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
  (ou `META_WEBHOOK_VERIFY_TOKEN`).
- Secret de signature : `WHATSAPP_APP_SECRET` (ou `META_APP_SECRET`).
- Abonner l’application au compte WhatsApp Business et au champ `messages`.

Après une connexion réelle, vérifier que le challenge passe de `accepted` à
`delivered` ou `read` dans `WhatsAppOtpChallenge.messageStatus`. Si tous les
messages restent `accepted`, vérifier la configuration et les appels au webhook :
le serveur ne peut pas journaliser un refus asynchrone qu’il ne reçoit pas.

## Logs Vercel

Les erreurs passent par `console.error` (stderr, niveau Error dans Vercel) :

- `[meta-whatsapp-webhook] delivery_failed` : refus de livraison, avec
  `messageId`, code Meta et détails, même si le message est inconnu en base.
- `[meta-whatsapp-webhook] provider_error` et `message_error` : autres erreurs Meta.
- `[whatsapp-guide-otp] send_failed` et `[whatsapp-climber-otp] send_failed` :
  échec de la demande d’envoi et identifiant du challenge.
- `[whatsapp-otp] transport_failed`, `not_configured`,
  `invalid_provider_response` : réseau, configuration ou réponse inexploitable.
- `[meta-whatsapp-webhook] processing_failed` : impossible de traiter un retour.

Le suivi et les alertes doivent inclure `/api/meta/whatsapp/webhook`, en plus des
routes de connexion. Un webhook valide reste acquitté avec HTTP 200 après
enregistrement d’un refus de livraison : le code HTTP du webhook n’est donc pas
un indicateur d’envoi réussi. L’alerte doit exploiter les logs Error, pas uniquement
les HTTP 5xx. La création d’un log Error ne configure pas à elle seule une
notification ; relier ces événements au système d’alerte ou Log Drain du projet.

Les erreurs de livraison sont conservées dans `failureReason` avec le code et
les détails Meta. Un challenge en attente passe à `SEND_FAILED` lors d’un refus.
Les refus de paiement ne déclenchent pas une seconde tentative automatique.
Les erreurs réseau sont bornées à dix secondes et ne laissent pas le challenge
en attente d’un code qui n’a pas pu être envoyé.

Références : [erreurs Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes),
[webhook messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages),
[niveaux de logs Vercel](https://vercel.com/docs/logs/runtime).
