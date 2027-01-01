import { z } from 'zod';

const eventSettingsSchema = z.object({
  publicFields: z.record(z.boolean()).nullable().optional(),
  requiresApproval: z.boolean().default(false),
  galleryForAttendeesOnly: z.boolean().default(false),
  showAddressToInvitees: z.boolean().default(true),
  allowInviteOthers: z.boolean().default(true),
  guestListVisibility: z.enum(['everyone', 'attendees', 'hidden']).default('everyone'),
  rsvpRequired: z.boolean().default(false),
  rsvpOption: z.enum(['three-way', 'two-way']).default('two-way'),
  rsvpDeadline: z.string().datetime().nullable().optional(),
  // Read by lib/event-access.ts and the RLS helpers in supabase/migrations.
  // 'invitees' = hosts plus anyone invited to or joined in the event.
  chatEnabled: z.boolean().default(true),
  whoCanChat: z.enum(['hosts', 'invitees']).default('invitees'),
  mediaEnabled: z.boolean().default(true),
  whoCanShareMedia: z.enum(['hosts', 'invitees']).default('invitees'),
  /** "{amount} {unit} before the event starts" */
  reminders: z
    .array(
      z.object({
        amount: z.number().int().min(1).max(365),
        unit: z.enum(['days', 'hours']),
      })
    )
    .max(5)
    .default([
      { amount: 1, unit: 'days' },
      { amount: 1, unit: 'hours' },
    ]),
  hasAgenda: z.boolean().default(false),
  agendaItems: z.array(z.object({
    id: z.string(),
    time: z.string(),
    title: z.string(),
    icon: z.string(),
  })).default([]),
  whatToBring: z.string().nullable().optional(),
  dressCode: z.string().nullable().optional(),
  accessibilityNotes: z.string().nullable().optional(),
  ageRestriction: z.string().nullable().optional(),
  ticketType: z.enum(['free', 'paid']).default('free'),
  ticketPrice: z.number().nonnegative().nullable().optional(),
  cancellationPolicy: z.string().nullable().optional(),
  feedbackEnabled: z.boolean().default(false),
  feedbackVisibility: z.enum(['public', 'attendees_only', 'host_only']).default('attendees_only'),
}).default({});

export const createEventSchema = z.object({
  title: z.string().min(1).max(200),
  tagline: z.string().max(300).nullable().optional(),
  description: z.string().nullable().optional(),
  communityId: z.string().uuid().nullable().optional(),
  seriesId: z.string().uuid().nullable().optional(),
  externalEventId: z.string().uuid().nullable().optional(),
  organizerType: z.enum(['user', 'community']).default('user'),
  startTime: z.string().datetime(),
  endTime: z.string().datetime().nullable().optional(),
  timezone: z.string().default('UTC'),
  location: z.string().nullable().optional(),
  latitude: z.number().transform(String).nullable().optional(),
  longitude: z.number().transform(String).nullable().optional(),
  address: z.string().nullable().optional(),
  cityRegion: z.string().nullable().optional(),
  isOnline: z.boolean().default(false),
  virtualLink: z.string().url().nullable().optional(),
  visibility: z.enum(['public', 'private', 'invite_only']).default('private'),
  status: z.enum(['draft', 'published', 'cancelled', 'completed']).default('draft'),
  category: z
    .enum(['networking', 'party', 'workshop', 'conference', 'social', 'sports', 'other'])
    .default('other'),
  coverImageUrl: z.string().url().nullable().optional(),
  capacityLimit: z.number().int().positive().nullable().optional(),
  settings: eventSettingsSchema,
});

/** Phone numbers in E.164 form, e.g. +12065550123 */
const phoneSchema = z
  .string()
  .regex(/^\+\d{8,15}$/, 'Phone numbers must look like +12065550123');

export const createEventWithGuestsSchema = createEventSchema.extend({
  status: z
    .enum(['draft', 'published', 'cancelled', 'completed'])
    .default('published'),
  /** GatherUp users to add as co-hosts */
  coHostIds: z.array(z.string().uuid()).max(20).default([]),
  /** GatherUp users to invite */
  invitedUserIds: z.array(z.string().uuid()).max(200).default([]),
  /** People to invite by text who may not be on GatherUp yet */
  phoneInvites: z.array(phoneSchema).max(50).default([]),
});

export const updateEventSchema = createEventSchema.partial();

export const getEventsQuerySchema = z.object({
  visibility: z.enum(['public', 'private', 'invite_only']).optional(),
  status: z.enum(['draft', 'published', 'cancelled', 'completed']).optional(),
  communityId: z.string().uuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  category: z.enum(['networking', 'party', 'workshop', 'conference', 'social', 'sports', 'other']).optional(),
  /** Only events within radiusMiles of this point; send all three together */
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusMiles: z.coerce.number().positive().max(500).optional(),
  /** By start time */
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const getRecommendedQuerySchema = getEventsQuerySchema.pick({
  startDate: true,
  endDate: true,
  category: true,
  page: true,
  limit: true,
});

export const inviteSchema = z.object({
  userId: z.string().uuid(),
});

export const respondInvitationSchema = z.object({
  status: z.enum(['joined', 'declined']),
});

export const memberActionSchema = z.object({
  userId: z.string().uuid(),
});

export type EventSettings = z.infer<typeof eventSettingsSchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type CreateEventWithGuestsInput = z.infer<
  typeof createEventWithGuestsSchema
>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type GetEventsQuery = z.infer<typeof getEventsQuerySchema>;
export type GetRecommendedQuery = z.infer<typeof getRecommendedQuerySchema>;
