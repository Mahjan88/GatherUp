import type { EventSummary, JoinedEvent } from '@gatherup/api-client';
import type { EventCardData } from '../types/event';

/** "Online event", or "Golden Gate Park, San Francisco, CA" */
export const eventPlace = (e: EventSummary) =>
  e.isOnline
    ? 'Online event'
    : [e.location, e.cityRegion].filter(Boolean).join(', ');

/** An API event as EventCard props */
export const toEventCard = (
  e: EventSummary & Partial<Pick<JoinedEvent, 'hostName' | 'hostAvatarUrl'>>,
  rsvpStatus: EventCardData['rsvpStatus'] = 'none'
): EventCardData => ({
  id: e.id,
  title: e.title,
  image: e.coverImageUrl ?? '',
  date: new Date(e.startTime),
  location: eventPlace(e),
  hostName: e.hostName ?? '',
  hostAvatar: e.hostAvatarUrl ?? undefined,
  rsvpStatus,
  isPrivate: e.visibility !== 'public',
});

export type TimeFilter = 'all' | 'today' | 'week' | 'weekend' | 'month';

/** Start-time window for a filter; never starts in the past */
export function timeWindow(filter: TimeFilter, now = new Date()) {
  const midnight = (daysAhead: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead);
  // The API's end date is inclusive
  const before = (d: Date) => new Date(d.getTime() - 1).toISOString();
  const startDate = now.toISOString();

  switch (filter) {
    case 'today':
      return { startDate, endDate: before(midnight(1)) };
    case 'week':
      return { startDate, endDate: before(midnight(7)) };
    case 'weekend': {
      // On Sunday "this weekend" is what's left of today
      const daysToSaturday = now.getDay() === 0 ? -1 : 6 - now.getDay();
      const saturday = midnight(daysToSaturday);
      return {
        startDate: (saturday > now ? saturday : now).toISOString(),
        endDate: before(midnight(daysToSaturday + 2)),
      };
    }
    case 'month':
      return {
        startDate,
        endDate: before(new Date(now.getFullYear(), now.getMonth() + 1, 1)),
      };
    default:
      return { startDate };
  }
}
