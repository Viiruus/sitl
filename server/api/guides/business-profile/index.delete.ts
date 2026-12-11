import { requireGuide } from '../../../utils/guide-article'
import { prisma } from '../../../utils/prisma'
import { clearBusinessSummary } from '../../../utils/guide-business'

export default defineEventHandler(async event => {
  const { guideId } = await requireGuide(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const db = await prisma()
  await db.guideBusinessConnection.deleteMany({ where: { guideId } })
  clearBusinessSummary(guideId)
  // Ne pas révoquer globalement le client OAuth, qui peut aussi servir à Google Agenda.
  return { disconnected: true }
})
