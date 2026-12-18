import { bookingGroupSchema } from '~~/shared/utils/booking-group'

export function parseBookingGroup(value: unknown) {
  const parsed = bookingGroupSchema.safeParse(value)
  if (!parsed.success) throw createError({ statusCode: 422, message: parsed.error.issues[0]?.message || 'Informations du groupe invalides.' })
  return parsed.data
}
