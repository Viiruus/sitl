export const getPublicFutureSessionThreshold = (now = new Date()) => {
  return new Date(now)
}

export const getPublicFutureSessionThresholdMs = (now = new Date()) =>
  getPublicFutureSessionThreshold(now).getTime()

export const isPublicFutureSession = (
  session?: { dateDebut?: string | Date | null; inscriptionForfait?: boolean } | null,
  thresholdMs = getPublicFutureSessionThresholdMs(),
) => {
  if (!session?.dateDebut || session.inscriptionForfait) return false
  const timestamp = new Date(session.dateDebut).getTime()
  return !Number.isNaN(timestamp) && timestamp >= thresholdMs
}
