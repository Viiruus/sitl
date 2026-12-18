import { z } from 'zod'

export const bookingGroupMemberSchema = z.object({
  firstName: z.string().trim().max(80, 'Le prénom ne doit pas dépasser 80 caractères.').default(''),
  lastName: z.string().trim().max(80, 'Le nom ne doit pas dépasser 80 caractères.').default(''),
  level: z.string().trim().max(300, 'Le niveau ne doit pas dépasser 300 caractères.').default(''),
})
export type BookingGroupMember = z.infer<typeof bookingGroupMemberSchema>

export const bookingGroupSchema = z.object({
  participants: z.number().int().min(1).max(20).default(1),
  groupMembers: z.array(bookingGroupMemberSchema).max(19).default([]),
}).refine(value => value.groupMembers.length < value.participants, {
  message: 'Renseigne uniquement les autres participants du groupe, sans dépasser le nombre de places réservé.',
  path: ['groupMembers'],
})

export const groupMemberHasDetails = (member: BookingGroupMember) => Boolean(member.firstName || member.lastName || member.level)

export function listedBookingGroupMembers(value: unknown, participants: number) {
  const parsed = z.array(bookingGroupMemberSchema).max(19).safeParse(value)
  if (!parsed.success) return []
  return parsed.data.slice(0, Math.max(0, participants - 1))
    .map((member, index) => ({ ...member, participantNumber: index + 2 }))
    .filter(groupMemberHasDetails)
}
