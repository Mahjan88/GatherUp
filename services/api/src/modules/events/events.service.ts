import { randomBytes } from 'node:crypto';
import {
  eq,
  and,
  asc,
  desc,
  gte,
  lte,
  count,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { events } from '../../db/schema/events.js';
import { eventMembers } from '../../db/schema/event-members.js';
import { eventInvitations } from '../../db/schema/event-invitations.js';
import { communities } from '../../db/schema/communities.js';
import { users } from '../../db/schema/users.js';
import { httpError } from '../../lib/event-access.js';
import type {
  CreateEventWithGuestsInput,
  UpdateEventInput,
  GetEventsQuery,
  GetRecommendedQuery,
} from './events.schema.js';

/** People going. Table names are spelled out: drizzle drops them otherwise. */
const goingCount = sql<number>`(
  select count(*)::int from event_members em
  where em.event_id = "events"."id" and em.status = 'joined'
)`;

/** The user follows, or is an active member of, the event's community */
const inMyCommunities = (userId: string) => sql<boolean>`(
  exists (
    select 1 from community_follows cf
    where cf.community_id = "events"."community_id"
      and cf.follower_id = ${userId}
  ) or exists (
    select 1 from community_members cm
    where cm.community_id = "events"."community_id"
      and cm.user_id = ${userId} and cm.status = 'active'
  )
)`;

/** Great-circle distance in miles; null when the event has no coordinates */
const milesFrom = (lat: number, lng: number) => sql<number>`(
  3959 * 2 * asin(least(1, sqrt(
    power(sin(radians("events"."latitude"::float8 - ${lat}::float8) / 2), 2) +
    cos(radians(${lat}::float8)) * cos(radians("events"."latitude"::float8)) *
    power(sin(radians("events"."longitude"::float8 - ${lng}::float8) / 2), 2)
  )))
)`;

const needsApproval = (e: { visibility: string; settings: unknown }) =>
  e.visibility !== 'public' ||
  (e.settings as { requiresApproval?: boolean } | null)?.requiresApproval ===
    true;

/** Null for free events */
const ticketPrice = (settings: unknown) => {
  const s = settings as { ticketType?: string; ticketPrice?: number } | null;
  return s?.ticketType === 'paid' ? (s.ticketPrice ?? null) : null;
};

const fullName = (first: string | null, last: string | null) =>
  [first, last].filter(Boolean).join(' ') || null;

export class EventsService {
  constructor(private app: FastifyInstance) {}

  /**
   * Creates the event and its guest list in one transaction. The
   * on_event_created trigger adds the host as a joined member. Co-hosts and
   * invited users become 'invited' members; phone numbers become pending
   * event_invitations rows (with a token) for the SMS step to send later.
   */
  async create(hostId: string, input: CreateEventWithGuestsInput) {
    const { coHostIds, invitedUserIds, phoneInvites, ...eventInput } = input;
    const published = eventInput.status === 'published';

    return this.app.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(events)
        .values({
          ...eventInput,
          hostId,
          startTime: new Date(eventInput.startTime),
          endTime: eventInput.endTime ? new Date(eventInput.endTime) : null,
          publishedAt: published ? new Date() : null,
        })
        .returning();

      // A co-host also listed as an invitee stays a co-host
      const coHosts = new Set(coHostIds.filter((id) => id !== hostId));
      const invitees = new Set(
        invitedUserIds.filter((id) => id !== hostId && !coHosts.has(id))
      );
      const members = [
        ...[...coHosts].map((userId) => ({ userId, role: 'cohost' as const })),
        ...[...invitees].map((userId) => ({ userId, role: 'member' as const })),
      ];
      if (members.length) {
        await tx
          .insert(eventMembers)
          .values(
            members.map((m) => ({
              eventId: created.id,
              userId: m.userId,
              role: m.role,
              status: 'invited' as const,
              invitedBy: hostId,
            }))
          )
          .onConflictDoNothing();
      }

      const phones = [...new Set(phoneInvites)];
      if (phones.length) {
        await tx.insert(eventInvitations).values(
          phones.map((invitedPhone) => ({
            eventId: created.id,
            invitedPhone,
            invitedBy: hostId,
            token: randomBytes(16).toString('base64url'),
          }))
        );
      }

      return {
        ...created,
        invitedCount: members.length,
        phoneInviteCount: phones.length,
      };
    });
  }

  async getById(eventId: string) {
    const result = await this.app.db.query.events.findFirst({
      where: eq(events.id, eventId),
    });

    if (!result) throw Object.assign(new Error('Event not found'), { statusCode: 404 });

    // Get host info
    const host = await this.app.db.query.users.findFirst({
      where: eq(users.id, result.hostId),
    });

    // Get member count
    const [memberCount] = await this.app.db
      .select({ count: count() })
      .from(eventMembers)
      .where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.status, 'joined')));

    return { ...result, host, memberCount: memberCount.count };
  }

  async list(query: GetEventsQuery) {
    const conditions = [isNull(events.deletedAt)];

    if (
      query.lat !== undefined &&
      query.lng !== undefined &&
      query.radiusMiles !== undefined
    ) {
      conditions.push(
        sql`${milesFrom(query.lat, query.lng)} <= ${query.radiusMiles}`
      );
    }
    if (query.visibility) {
      conditions.push(eq(events.visibility, query.visibility));
    }
    if (query.startDate) {
      conditions.push(gte(events.startTime, new Date(query.startDate)));
    }
    if (query.endDate) {
      conditions.push(lte(events.startTime, new Date(query.endDate)));
    }
    if (query.category) {
      conditions.push(eq(events.category, query.category));
    }
    if (query.status) {
      conditions.push(eq(events.status, query.status));
    }
    if (query.communityId) {
      conditions.push(eq(events.communityId, query.communityId));
    }

    const offset = (query.page - 1) * query.limit;

    const results = await this.app.db
      .select({ event: events, goingCount })
      .from(events)
      .where(and(...conditions))
      .orderBy(
        query.order === 'asc' ? asc(events.startTime) : desc(events.startTime),
        events.id
      )
      .limit(query.limit)
      .offset(offset);

    const [total] = await this.app.db
      .select({ count: count() })
      .from(events)
      .where(and(...conditions));

    return {
      events: results.map((r) => ({ ...r.event, goingCount: r.goingCount })),
      total: total.count,
      page: query.page,
      limit: query.limit,
    };
  }

  async update(eventId: string, hostId: string, input: UpdateEventInput) {
    // Verify ownership
    const existing = await this.app.db.query.events.findFirst({
      where: and(eq(events.id, eventId), eq(events.hostId, hostId)),
    });

    if (!existing) throw Object.assign(new Error('Event not found or not authorized'), { statusCode: 404 });

    const updateData: Record<string, unknown> = { ...input };
    if (input.startTime) updateData.startTime = new Date(input.startTime);
    if (input.endTime) updateData.endTime = new Date(input.endTime);

    const [updated] = await this.app.db
      .update(events)
      .set(updateData)
      .where(eq(events.id, eventId))
      .returning();

    return updated;
  }

  async delete(eventId: string, hostId: string) {
    const existing = await this.app.db.query.events.findFirst({
      where: and(eq(events.id, eventId), eq(events.hostId, hostId)),
    });

    if (!existing) throw Object.assign(new Error('Event not found or not authorized'), { statusCode: 404 });

    await this.app.db.delete(events).where(eq(events.id, eventId));
  }

  async getHostedEvents(hostId: string) {
    return this.app.db
      .select()
      .from(events)
      .where(eq(events.hostId, hostId))
      .orderBy(desc(events.startTime));
  }

  async getJoinedEvents(userId: string) {
    const results = await this.app.db
      .select({
        events,
        hostFirstName: users.firstName,
        hostLastName: users.lastName,
        hostAvatarUrl: users.avatarUrl,
      })
      .from(eventMembers)
      .innerJoin(events, eq(eventMembers.eventId, events.id))
      .leftJoin(users, eq(events.hostId, users.id))
      .where(
        and(
          eq(eventMembers.userId, userId),
          eq(eventMembers.status, 'joined'),
          isNull(events.deletedAt)
        )
      )
      .orderBy(desc(events.startTime));

    return results.map((r) => ({
      ...r.events,
      hostName:
        [r.hostFirstName, r.hostLastName].filter(Boolean).join(' ') || null,
      hostAvatarUrl: r.hostAvatarUrl,
    }));
  }

  /** Upcoming events the user was invited to and hasn't answered yet */
  async getInvitedEvents(userId: string) {
    const inviter = alias(users, 'inviter');
    const results = await this.app.db
      .select({
        event: events,
        goingCount,
        hostFirstName: users.firstName,
        hostLastName: users.lastName,
        hostAvatarUrl: users.avatarUrl,
        inviterFirstName: inviter.firstName,
        inviterLastName: inviter.lastName,
        inviterAvatarUrl: inviter.avatarUrl,
      })
      .from(eventMembers)
      .innerJoin(events, eq(eventMembers.eventId, events.id))
      .leftJoin(users, eq(events.hostId, users.id))
      .leftJoin(inviter, eq(eventMembers.invitedBy, inviter.id))
      .where(
        and(
          eq(eventMembers.userId, userId),
          eq(eventMembers.status, 'invited'),
          eq(events.status, 'published'),
          gte(events.startTime, new Date()),
          isNull(events.deletedAt)
        )
      )
      .orderBy(asc(events.startTime));

    return results.map((r) => {
      const hostName = fullName(r.hostFirstName, r.hostLastName);
      const inviterName = fullName(r.inviterFirstName, r.inviterLastName);
      return {
        ...r.event,
        goingCount: r.goingCount,
        hostName,
        hostAvatarUrl: r.hostAvatarUrl,
        // Older invitations didn't record who sent them
        inviterName: inviterName ?? hostName,
        inviterAvatarUrl: inviterName ? r.inviterAvatarUrl : r.hostAvatarUrl,
      };
    });
  }

  /**
   * Newest public events from communities the user follows or belongs to.
   * Leaves out events they already answered; a join request that's waiting
   * for the host stays, with myStatus 'pending'.
   */
  async getCommunityEvents(userId: string) {
    const results = await this.app.db
      .select({
        event: events,
        goingCount,
        communityName: communities.name,
        communityCoverUrl: communities.coverImageUrl,
        myStatus: eventMembers.status,
      })
      .from(events)
      .innerJoin(communities, eq(events.communityId, communities.id))
      .leftJoin(
        eventMembers,
        and(
          eq(eventMembers.eventId, events.id),
          eq(eventMembers.userId, userId)
        )
      )
      .where(
        and(
          inMyCommunities(userId),
          isNull(communities.deletedAt),
          eq(events.visibility, 'public'),
          eq(events.status, 'published'),
          gte(events.startTime, new Date()),
          isNull(events.deletedAt),
          or(isNull(eventMembers.status), eq(eventMembers.status, 'pending'))
        )
      )
      .orderBy(desc(sql`coalesce(${events.publishedAt}, ${events.createdAt})`))
      .limit(10);

    return results.map((r) => ({
      ...r.event,
      goingCount: r.goingCount,
      communityName: r.communityName,
      communityCoverUrl: r.communityCoverUrl,
      myStatus: r.myStatus,
      requiresApproval: needsApproval(r.event),
      price: ticketPrice(r.event.settings),
    }));
  }

  /**
   * Upcoming public events the user has no answer for yet: their communities'
   * events first, then the categories they attend most, then soonest.
   */
  async getRecommendedEvents(userId: string, query: GetRecommendedQuery) {
    const conditions = [
      eq(events.visibility, 'public'),
      eq(events.status, 'published'),
      isNull(events.deletedAt),
      isNull(eventMembers.id),
      gte(
        events.startTime,
        query.startDate ? new Date(query.startDate) : new Date()
      ),
    ];
    if (query.endDate) {
      conditions.push(lte(events.startTime, new Date(query.endDate)));
    }
    if (query.category) conditions.push(eq(events.category, query.category));

    const attendedInCategory = sql`(
      select count(*) from event_members em
      join events past on past.id = em.event_id
      where em.user_id = ${userId} and em.status = 'joined'
        and past.category = "events"."category"
    )`;

    const results = await this.app.db
      .select({ event: events, goingCount })
      .from(events)
      .leftJoin(
        eventMembers,
        and(
          eq(eventMembers.eventId, events.id),
          eq(eventMembers.userId, userId)
        )
      )
      .where(and(...conditions))
      .orderBy(
        desc(inMyCommunities(userId)),
        desc(attendedInCategory),
        asc(events.startTime),
        events.id
      )
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);

    return results.map((r) => ({ ...r.event, goingCount: r.goingCount }));
  }

  // --- Member management ---

  async invite(eventId: string, userId: string) {
    const [member] = await this.app.db
      .insert(eventMembers)
      .values({
        eventId,
        userId,
        status: 'invited',
        role: 'member',
      })
      .returning();

    return member;
  }

  async respondToInvitation(eventId: string, userId: string, status: 'joined' | 'declined') {
    const [updated] = await this.app.db
      .update(eventMembers)
      .set({ status })
      .where(
        and(
          eq(eventMembers.eventId, eventId),
          eq(eventMembers.userId, userId),
          // A pending join request is the host's to answer, not the requester's
          inArray(eventMembers.status, ['invited', 'joined'])
        )
      )
      .returning();

    if (!updated) throw Object.assign(new Error('Invitation not found'), { statusCode: 404 });
    return updated;
  }

  /**
   * RSVP to an event. Public events that don't need approval are joined right
   * away; anything else becomes a 'pending' request for the host. Someone who
   * was already invited joins directly.
   */
  async requestToJoin(eventId: string, userId: string) {
    return this.app.db.transaction(async (tx) => {
      // Lock the event so two people can't take the last spot at once
      const [event] = await tx
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
        .for('update');
      if (!event) throw httpError(404, 'Event not found');
      if (event.status !== 'published' || event.startTime < new Date()) {
        throw httpError(409, 'This event is no longer open');
      }

      const [existing] = await tx
        .select()
        .from(eventMembers)
        .where(
          and(
            eq(eventMembers.eventId, eventId),
            eq(eventMembers.userId, userId)
          )
        );
      if (existing?.status === 'joined' || existing?.status === 'pending') {
        return existing;
      }
      if (existing?.status === 'removed') {
        throw httpError(403, "You can't join this event");
      }

      const status =
        needsApproval(event) && existing?.status !== 'invited'
          ? ('pending' as const)
          : ('joined' as const);

      if (status === 'joined' && event.capacityLimit != null) {
        const [going] = await tx
          .select({ count: count() })
          .from(eventMembers)
          .where(
            and(
              eq(eventMembers.eventId, eventId),
              eq(eventMembers.status, 'joined')
            )
          );
        if (going.count >= event.capacityLimit) {
          throw httpError(409, 'This event is full');
        }
      }

      const [member] = await tx
        .insert(eventMembers)
        .values({ eventId, userId, status, role: 'member' })
        .onConflictDoUpdate({
          target: [eventMembers.eventId, eventMembers.userId],
          set: { status },
        })
        .returning();
      return member;
    });
  }

  async approveJoinRequest(eventId: string, userId: string) {
    const [updated] = await this.app.db
      .update(eventMembers)
      .set({ status: 'joined' })
      .where(
        and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, userId))
      )
      .returning();

    if (!updated) throw Object.assign(new Error('Join request not found'), { statusCode: 404 });
    return updated;
  }

  async declineJoinRequest(eventId: string, userId: string) {
    const [updated] = await this.app.db
      .update(eventMembers)
      .set({ status: 'declined' })
      .where(
        and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, userId))
      )
      .returning();

    if (!updated) throw Object.assign(new Error('Join request not found'), { statusCode: 404 });
    return updated;
  }
}
