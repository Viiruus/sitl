export const associationDocuments = {
  statutesUrl: '/legal/statuts-association-bdk.pdf',
  internalRulesUrl: '/legal/reglement-interieur-bdk.pdf?v=2',
} as const

function formatEuroAmount(amountCents: number) {
  if (amountCents % 100 === 0) {
    return `${amountCents / 100}€`
  }

  return `${(amountCents / 100).toFixed(2).replace('.', ',')}€`
}

export function getAssociationMembershipOffer(date = new Date(), role: 'CLIMBER' | 'GUIDE' | 'ADMIN' = 'CLIMBER') {
  const year = date.getFullYear()
  const amountCents = role === 'GUIDE' ? 5000 : 0

  return {
    year,
    amountCents,
    currency: 'EUR' as const,
    amountLabel: formatEuroAmount(amountCents),
    ...associationDocuments,
  }
}
