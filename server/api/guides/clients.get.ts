import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const session = await getUserSession(event)
  if (!session?.user?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Non authentifié' })
  }
  if (session.user.role !== 'GUIDE') {
    throw createError({ statusCode: 403, statusMessage: 'Accès réservé aux moniteurs' })
  }
  if (!session.user.onboarded) {
    throw createError({ statusCode: 403, statusMessage: 'Finalise ton inscription moniteur avant d’accéder au dashboard.' })
  }

  const db = await prisma()
  const guideId = Number(session.user.id)
  // Le même filtre protège la liste des clients et leur historique de réservations.
  const bookingScope = { session: { aventure: { guideId } } }
  const clients = await db.user.findMany({
    where: { bookings: { some: bookingScope } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phoneNumber: true,
      birthDate: true,
      department: true,
      profileImageUrl: true,
      createdAt: true,
      updatedAt: true,
      typesOfClimbing: true,
      climbsMainly: true,
      environments: true,
      autonomy: true,
      frequency: true,
      gradeLevel: true,
      preferredClimbingStyle: true,
      climbingGoal: true,
      boulderingLocations: true,
      boulderingGrade: true,
      belayDevices: true,
      multiAutonomy: true,
      tradProtections: true,
      tradMovingBelay: true,
      tripStyles: true,
      bookings: {
        where: bookingScope,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          statut: true,
          participants: true,
          montant: true,
          createdAt: true,
          session: {
            select: {
              dateDebut: true,
              dateFin: true,
              statut: true,
              aventure: { select: { titre: true, slug: true, lieuLabel: true, devise: true } },
            },
          },
        },
      },
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
  })

  return { clients }
})
