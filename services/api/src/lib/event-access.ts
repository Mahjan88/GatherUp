import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { events } from '../db/schema/events.js';
import { eventMembers } from '../db/schema/event-members.js';

/**
 * Who can post in chat or share photos & videos, stored in events.settings
 * (see eventSettingsSchema in modules/events/events.schema.ts):
 *   chatEnabled, whoCanChat:        "hosts" | "invitees"
 *   mediaEnabled, whoCanShareMedia: "hosts" | "invitees"
 * "invitees" (the default) means hosts plus anyone invited to or joined in
 * the event.
 */
export type EventAudience = 'hosts' | 'invitees';

interface EventSettings {
  chatEnabled?: boolean;
  whoCanChat?: EventAudience;
  mediaEnabled?: boolean;
  whoCanShareMedia?: EventAudience;
}

export function httpError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}

/**
 * The caller's access to an event's chat and media. Mirrors the RLS helpers
 * in supabase/migrations (is_event_invitee and friends): the API connects as
 * the database owner, so RLS doesn't apply to it. Throws 404 for unknown or
 * deleted events.
 */
export async function getEventAccess(
  app: FastifyInstance,
  eventId: string,
  userId: string
) {
  const [row] = await app.db
    .select({
      hostId: events.hostId,
      settings: events.settings,
      memberStatus: eventMembers.status,
      memberRole: eventMembers.role,
    })
    .from(events)
    .leftJoin(
      eventMembers,
      and(eq(eventMembers.eventId, events.id), eq(eventMembers.userId, userId))
    )
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);

  if (!row) throw httpError(404, 'Event not found');

  const settings = (row.settings ?? {}) as EventSettings;
  const isInvited =
    row.memberStatus === 'invited' || row.memberStatus === 'joined';
  const isHost =
    row.hostId === userId ||
    (isInvited && (row.memberRole === 'host' || row.memberRole === 'cohost'));

  return {
    isHost,
    isInvitee: isHost || isInvited,
    chat: {
      enabled: settings.chatEnabled !== false,
      audience: settings.whoCanChat === 'hosts' ? 'hosts' : 'invitees',
    },
    media: {
      enabled: settings.mediaEnabled !== false,
      audience: settings.whoCanShareMedia === 'hosts' ? 'hosts' : 'invitees',
    },
  };
}
