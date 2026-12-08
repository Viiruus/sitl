export const GUIDE_STAGE_TERMS_GLOBAL_VARIABLES = [
  'MONITEUR_NOM',
  'MONITEUR_STATUT',
  'MONITEUR_SIREN',
  'MONITEUR_NUM_TVA',
  'TVA_NON_APPLICABLE',
  'DIPLOME_OU_QUALIFICATION',
  'ASSURANCE_RC_PRO',
  'CARTE_PRO_EDUCATEUR',
  'ACOMPTE_OU_ARRHES_POURCENTAGE',
  'SOLDE_ECHEANCE',
  'MODES_DE_PAIEMENT',
  'REGLE_REFUS_PARTICIPATION_ET_REMBOURSEMENT',
  'DELAI_ANNULATION_CLIENT_1',
  'REMBOURSEMENT_CLIENT_1',
  'DELAI_ANNULATION_CLIENT_2',
  'REMBOURSEMENT_CLIENT_2',
  'REGLE_NO_SHOW',
  'REMBOURSEMENT_OU_REPORT_MONITEUR',
  'REGLE_INTERRUPTION',
  'MONITEUR_TELEPHONE',
  'DELAI_RETARD_MAX',
  'REGLE_RETARD',
  'MEDIATEUR_NOM',
  'MEDIATEUR_ADRESSE',
  'MEDIATEUR_SITE',
] as const

export const GUIDE_STAGE_TERMS_STAGE_VARIABLES = [
  'NOM_DU_STAGE',
  'DESCRIPTION_STAGE',
  'DISCIPLINE',
  'PUBLIC_CONCERNE',
  'NIVEAU_REQUIS',
  'AGE_MINIMUM',
  'PRE_REQUIS',
  'LIEU',
  'DATES',
  'HORAIRES',
  'DUREE',
  'EFFECTIF_MIN',
  'EFFECTIF_MAX',
  'PRIX_TTC',
  'CE_QUI_EST_INCLUS',
  'CE_QUI_N_EST_PAS_INCLUS',
  'MATERIEL_FOURNI',
  'MATERIEL_A_PREVOIR_PAR_CLIENT',
] as const

const GUIDE_STAGE_TERMS_GLOBAL_VARIABLE_SET = new Set<string>(GUIDE_STAGE_TERMS_GLOBAL_VARIABLES)

export const GUIDE_STAGE_TERMS_TEMPLATE = `1. Objet

Les présentes conditions générales de vente ("CGV") régissent les ventes de sorties, cours ou prestations d’encadrement sportif proposées par [MONITEUR_NOM], [MONITEUR_STATUT], immatriculé(e) sous le numéro [MONITEUR_SIREN].

Elles s’appliquent à toute réservation d’une sortie intitulée [NOM_DU_STAGE] effectuée par un client particulier via le site Brigade du Kiff ou par tout autre canal de réservation indiqué par le moniteur.

2. Identification du prestataire

Le prestataire est : [MONITEUR_NOM]
Statut juridique : [MONITEUR_STATUT]
SIREN / SIRET : [MONITEUR_SIREN]
TVA : [MONITEUR_NUM_TVA] / [TVA_NON_APPLICABLE]
Qualification / diplôme : [DIPLOME_OU_QUALIFICATION]
Assurance responsabilité civile professionnelle : [ASSURANCE_RC_PRO]
Carte professionnelle éducateur sportif : [CARTE_PRO_EDUCATEUR]

3. Description de la prestation

La sortie [NOM_DU_STAGE] consiste en : [DESCRIPTION_STAGE].

Discipline : [DISCIPLINE]
Public concerné : [PUBLIC_CONCERNE]
Niveau requis : [NIVEAU_REQUIS]
Âge minimum : [AGE_MINIMUM]
Pré-requis techniques / physiques : [PRE_REQUIS]
Lieu : [LIEU]
Date(s) : [DATES]
Horaires : [HORAIRES]
Durée : [DUREE]
Nombre minimum de participants : [EFFECTIF_MIN]
Nombre maximum de participants : [EFFECTIF_MAX]

Le client reconnaît avoir pris connaissance, avant réservation, des caractéristiques essentielles de la prestation, de son niveau d’exigence et de ses éventuelles contraintes matérielles ou physiques. Les caractéristiques essentielles, le prix TTC et les modalités d’exécution doivent être fournis avant la commande.

4. Prix

Le prix total de la prestation est de [PRIX_TTC] TTC par personne, sauf indication contraire expresse.

Le prix comprend : [CE_QUI_EST_INCLUS]
Le prix ne comprend pas : [CE_QUI_N_EST_PAS_INCLUS]

Toute dépense personnelle, transport, hébergement, restauration, location de matériel ou droit d’accès non expressément indiqué comme inclus reste à la charge du client.

5. Réservation et formation du contrat

La réservation devient ferme après :

- validation de la commande,
- acceptation expresse des présentes CGV,
- et paiement de [ACOMPTE_OU_ARRHES_POURCENTAGE] du prix total, ou du prix total si le paiement intégral est exigé à la réservation.

Le solde, lorsqu’il existe, est payable au plus tard le [SOLDE_ECHEANCE] selon les modes de paiement suivants : [MODES_DE_PAIEMENT].

La commande emporte obligation de paiement. Une confirmation de réservation est adressée au client sur un support durable reprenant les éléments essentiels du contrat.

6. Conditions de participation

Le client déclare :

- que les informations communiquées lors de la réservation sont exactes ;
- qu’il remplit les conditions d’âge, de niveau et de prérequis indiqués pour la sortie ;
- qu’il ne présente pas, à sa connaissance, de contre-indication à la pratique de l’activité concernée ;
- qu’il s’engage à respecter les consignes de sécurité données par le moniteur avant et pendant la prestation.

Le moniteur se réserve la possibilité de refuser ou d’interrompre la participation d’une personne dont le niveau, l’équipement, l’état de santé apparent ou le comportement compromettrait sa sécurité, celle du groupe ou le bon déroulement de la sortie. Dans ce cas, [REGLE_REFUS_PARTICIPATION_ET_REMBOURSEMENT].

7. Matériel

Le matériel fourni par le moniteur est le suivant : [MATERIEL_FOURNI].

Le matériel restant à la charge du client est le suivant : [MATERIEL_A_PREVOIR_PAR_CLIENT].

Le client s’engage à utiliser le matériel conformément aux consignes données et à signaler immédiatement toute défectuosité constatée.

8. Droit de rétractation

Conformément au Code de la consommation, le client ne bénéficie pas du droit de rétractation pour les prestations d’activités de loisirs devant être fournies à une date ou à une période déterminée. La sortie [NOM_DU_STAGE] ayant lieu [DATES], toute réservation est donc ferme selon les conditions d’annulation prévues à l’article 9.

9. Annulation, report, absence
9.1 Annulation par le client

En cas d’annulation par le client :

- plus de [DELAI_ANNULATION_CLIENT_1] avant le début de la sortie : [REMBOURSEMENT_CLIENT_1] ;
- entre [DELAI_ANNULATION_CLIENT_2] et le début de la sortie : [REMBOURSEMENT_CLIENT_2] ;
- en cas d’absence non signalée ("no-show") : [REGLE_NO_SHOW].

Le remplacement du participant par une autre personne remplissant les prérequis de la sortie est possible avec l’accord préalable du moniteur.

9.2 Annulation ou report par le moniteur

Le moniteur peut annuler ou reporter la sortie en cas :

- d’intempéries ou conditions de sécurité défavorables ;
- d’effectif insuffisant ;
- de force majeure ;
- d’indisponibilité exceptionnelle du moniteur.

En cas d’annulation du fait du moniteur, le client se verra proposer, selon le cas :
[REMBOURSEMENT_OU_REPORT_MONITEUR].

9.3 Interruption en cours de sortie

En cas d’interruption de la sortie pour motif de sécurité, cas de force majeure, décision d’une autorité compétente ou comportement dangereux d’un participant, [REGLE_INTERRUPTION].

10. Retard - ponctualité

Le client est tenu de se présenter à l’heure et au lieu de rendez-vous indiqués. En cas de retard, le client doit prévenir le moniteur dès que possible au [MONITEUR_TELEPHONE]. Au-delà de [DELAI_RETARD_MAX], la prestation pourra être considérée comme perdue selon la règle suivante : [REGLE_RETARD].

11. Responsabilité

Le moniteur s’engage à exécuter la prestation avec diligence, prudence et conformément aux règles de sécurité applicables à l’activité encadrée.

Le client demeure responsable :

- du respect des consignes données ;
- de son équipement personnel lorsqu’il n’est pas fourni par le moniteur ;
- de ses effets personnels ;
- et de toute fausse déclaration relative à son niveau, son état de santé ou ses aptitudes.

La responsabilité du moniteur ne pourra pas être engagée en cas de dommage résultant :

- d’une faute du client ;
- du non-respect des consignes de sécurité ;
- d’un cas de force majeure ;
- ou du fait imprévisible et insurmontable d’un tiers. En vente à distance, la responsabilité d’exécution existe, mais les cas d’exonération sont limités à la force majeure, à la faute du consommateur ou au fait imprévisible et insurmontable d’un tiers au contrat.

12. Assurance

Le moniteur déclare être couvert par une assurance responsabilité civile professionnelle adaptée à son activité d’encadrement : [ASSURANCE_RC_PRO].

Il est recommandé au client de vérifier qu’il dispose d’une assurance responsabilité civile personnelle ainsi que, le cas échéant, d’une assurance individuelle accident adaptée à la pratique de l’activité.

13. Données personnelles

Les données personnelles collectées dans le cadre de la réservation sont utilisées pour :

- la gestion des inscriptions,
- l’organisation et l’exécution de la sortie,
- la communication avec les participants,
- la gestion comptable et administrative.

Le responsable du traitement est : Brigade du kiff (BDK).
Contact : yo@brigadedukiff.com

Les données sont conservées pendant la durée strictement nécessaire aux finalités ci-dessus, sous réserve des obligations légales de conservation. Le client dispose des droits d’accès, de rectification, d’effacement, de limitation et d’opposition dans les conditions prévues par la réglementation applicable. Le traitement peut reposer sur l’exécution du contrat, sans recueil de consentement distinct lorsqu’il est nécessaire à cette exécution.

14. Réclamations - médiation de la consommation

Toute réclamation doit être adressée en priorité au moniteur.

À défaut d’accord amiable, le client peut saisir gratuitement le médiateur de la consommation dont relève le moniteur :

[MEDIATEUR_NOM]
[MEDIATEUR_ADRESSE]
[MEDIATEUR_SITE]

15. Droit applicable - juridiction compétente

Les présentes CGV sont soumises au droit français.

En cas de litige, les parties rechercheront d’abord une solution amiable. À défaut, le client pourra saisir les juridictions compétentes dans les conditions du droit commun.

16. Acceptation des CGV

Le client reconnaît avoir pris connaissance des présentes CGV avant toute réservation et les avoir acceptées sans réserve.`

const GUIDE_STAGE_TERMS_VARIABLE_REGEX = /\[([^\]]+)\]/g
const GUIDE_STAGE_TERMS_GLOBAL_VARIABLE_REGEX = /\{([^}]+)\}/g

type GuideStageTermsValue = string | number | null | undefined

type GuideStageTermsVariables = Record<string, GuideStageTermsValue>

const normalizeGuideStageTermsValue = (value: GuideStageTermsValue) => {
  if (value === null || value === undefined) return null
  const stringValue = String(value).trim()
  return stringValue ? stringValue : null
}

export const formatGuideStageTermsGlobalVariableMarkers = (template: string) =>
  template.replace(GUIDE_STAGE_TERMS_VARIABLE_REGEX, (match, rawKey) => {
    const key = String(rawKey).trim()
    return GUIDE_STAGE_TERMS_GLOBAL_VARIABLE_SET.has(key) ? `{${key}}` : match
  })

export const replaceGuideStageTermsVariables = (
  template: string,
  variables: GuideStageTermsVariables,
) =>
  template
    .replace(GUIDE_STAGE_TERMS_GLOBAL_VARIABLE_REGEX, (match, rawKey) => {
      const key = String(rawKey).trim()
      const value = normalizeGuideStageTermsValue(variables[key])
      return value ?? match
    })
    .replace(GUIDE_STAGE_TERMS_VARIABLE_REGEX, (match, rawKey) => {
      const key = String(rawKey).trim()
      const value = normalizeGuideStageTermsValue(variables[key])
      return value ?? match
    })

export const buildDefaultGuideStageTerms = (input?: {
  guideName?: string | null
  professionalCardNumber?: string | null
}) => {
  void input
  return formatGuideStageTermsGlobalVariableMarkers(GUIDE_STAGE_TERMS_TEMPLATE)
}
