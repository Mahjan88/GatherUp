import type { ApiClient } from './client.js';

/** The saved row plus how many guests were invited */
export interface CreatedEvent {
  id: string;
  title: string;
  invitedCount: number;
  phoneInviteCount: number;
  [key: string]: unknown;
}

/** An event as the list endpoints return it */
export interface EventSummary {
  id: string;
  title: string;
  hostId: string;
  communityId: string | null;
  /** Set on events made from a Ticketmaster show */
  externalEventId: string | null;
  deletedAt: string | null;
  coverImageUrl: string | null;
  startTime: string;
  location: string | null;
  cityRegion: string | null;
  isOnline: boolean;
  category: string;
  visibility: 'public' | 'private' | 'invite_only';
  /** Not on hosted or joined rows */
  goingCount?: number;
}

export interface JoinedEvent extends EventSummary {
  hostName: string | null;
  hostAvatarUrl: string | null;
}

export interface InvitedEvent extends JoinedEvent {
  inviterName: string | null;
  inviterAvatarUrl: string | null;
}

export interface CommunityEvent extends EventSummary {
  communityName: string;
  communityCoverUrl: string | null;
  /** 'pending' while a join request waits for the host */
  myStatus: 'pending' | null;
  requiresApproval: boolean;
  /** In dollars; null for free events */
  price: number | null;
}

export class EventsApi {
  constructor(private client: ApiClient) {}

  list(params?: {
    visibility?: string;
    status?: string;
    communityId?: string;
    seriesId?: string;
    startDate?: string;
    endDate?: string;
    category?: string;
    /** Only events within radiusMiles of this point; send all three */
    lat?: number;
    lng?: number;
    radiusMiles?: number;
    order?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }) {
    return this.client.get<{ data: EventSummary[] }>('/api/events', params);
  }

  feed() {
    return this.client.get('/api/events/feed');
  }

  getById(id: string) {
    return this.client.get(`/api/events/${id}`);
  }

  /**
   * Besides the event's own fields, accepts coHostIds and invitedUserIds
   * (GatherUp user ids) and phoneInvites (E.164 numbers, e.g. +12065550123).
   */
  create(data: Record<string, unknown>) {
    return this.client.post<{ data: CreatedEvent }>('/api/events', data);
  }

  update(id: string, data: Record<string, unknown>) {
    return this.client.put(`/api/events/${id}`, data);
  }

  delete(id: string) {
    return this.client.delete(`/api/events/${id}`);
  }

  getHosted() {
    return this.client.get('/api/events/hosted');
  }

  getJoined() {
    return this.client.get<{ data: JoinedEvent[] }>('/api/events/joined');
  }

  /** Upcoming invitations the user hasn't answered */
  getInvited() {
    return this.client.get<{ data: InvitedEvent[] }>('/api/events/invited');
  }

  /** New events from communities the user follows or belongs to */
  getFromCommunities() {
    return this.client.get<{ data: CommunityEvent[] }>(
      '/api/events/communities'
    );
  }

  /** Personalized picks for the user */
  getRecommended(params?: {
    startDate?: string;
    endDate?: string;
    category?: string;
    page?: number;
    limit?: number;
  }) {
    return this.client.get<{ data: EventSummary[] }>(
      '/api/events/recommended',
      params
    );
  }

  invite(eventId: string, userId: string) {
    return this.client.post(`/api/events/${eventId}/invite`, { userId });
  }

  respond(eventId: string, status: 'joined' | 'declined') {
    return this.client.post(`/api/events/${eventId}/respond`, { status });
  }

  /** Joins right away, or 'pending' when the host has to approve */
  requestToJoin(eventId: string) {
    return this.client.post<{ data: { status: 'joined' | 'pending' } }>(`/api/events/${eventId}/join`);
  }

  approveJoinRequest(eventId: string, userId: string) {
    return this.client.post(`/api/events/${eventId}/approve`, { userId });
  }

  declineJoinRequest(eventId: string, userId: string) {
    return this.client.post(`/api/events/${eventId}/decline`, { userId });
  }
}
