import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { EventSummary } from '@gatherup/api-client';
import Header from '../../components/Header';
import EventCard from '../../components/EventCard';
import { ChipRow, EmptyState, SearchBar } from '../../components/ui';
import { api } from '../../lib/api';
import { timeWindow, toEventCard, type TimeFilter } from '../../lib/events';
import { getUserLocation } from '../../lib/location';
import { useAuth } from '../../contexts/AuthContext';
import { colors, spacing, typography, GUTTER } from '../../theme';

const TIME_FILTERS: { value: TimeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'weekend', label: 'This Weekend' },
  { value: 'month', label: 'This Month' },
];

/** Set by the shortcuts on Home; without it every public event is listed */
type EventsFilter = 'for-you' | 'near' | 'communities';

const TITLES: Record<EventsFilter, string> = {
  'for-you': 'For You',
  near: 'Near You',
  communities: 'From My Communities',
};

const RADIUS_OPTIONS = ['5', '10', '25', '50', '100'].map((miles) => ({
  value: miles,
  label: `${miles} mi`,
}));
const DEFAULT_RADIUS = '25';
const RADIUS_KEY = 'discover-radius-miles';

const PAGE_SIZE = 10;

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** The distance picked last time, kept on the device */
function useSavedRadius() {
  const [radius, setRadius] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(RADIUS_KEY)
      .catch(() => null)
      .then((saved) =>
        setRadius(
          RADIUS_OPTIONS.some((o) => o.value === saved) ? saved : DEFAULT_RADIUS
        )
      );
  }, []);

  const save = (miles: string) => {
    setRadius(miles);
    AsyncStorage.setItem(RADIUS_KEY, miles).catch(() => {});
  };
  return [radius, save] as const;
}

export default function SeeAllEventsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string }>();
  const filter: EventsFilter | undefined =
    params.filter && params.filter in TITLES
      ? (params.filter as EventsFilter)
      : undefined;
  const isNear = filter === 'near';

  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [query, setQuery] = useState('');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [radiusMiles, setRadiusMiles] = useSavedRadius();

  const location = useQuery({
    queryKey: ['user-location', profile?.city, profile?.state],
    queryFn: () => getUserLocation(profile?.city, profile?.state),
    enabled: isNear,
  });
  const here = location.data;

  const eventsQuery = useInfiniteQuery({
    queryKey: [
      'discover-events',
      filter,
      userId,
      timeFilter,
      isNear && [here?.lat, here?.lng, radiusMiles],
    ],
    queryFn: ({ pageParam }) => {
      const page = {
        ...timeWindow(timeFilter),
        page: pageParam,
        limit: PAGE_SIZE,
      };
      if (filter === 'communities') return api.events.getFromCommunities();
      // Guests have no history to personalize from, so they get everything
      if (filter === 'for-you' && session) {
        return api.events.getRecommended(page);
      }
      return api.events.list({
        ...page,
        visibility: 'public',
        status: 'published',
        order: 'asc',
        ...(isNear && {
          lat: here!.lat,
          lng: here!.lng,
          radiusMiles: Number(radiusMiles),
        }),
      });
    },
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      // The communities list comes in one piece
      filter === 'communities' || last.data.length < PAGE_SIZE
        ? undefined
        : pages.length + 1,
    enabled: !isNear || (!!here && !!radiusMiles),
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = eventsQuery;

  const loading =
    eventsQuery.isLoading || (isNear && (location.isLoading || !radiusMiles));
  const needsLocation = isNear && !location.isLoading && !here;

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  };

  // TODO: search server-side
  const visibleEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (eventsQuery.data?.pages.flatMap((p) => p.data) ?? []).filter(
      (e) =>
        !q ||
        e.title.toLowerCase().includes(q) ||
        (e.location ?? '').toLowerCase().includes(q)
    );
  }, [eventsQuery.data, query]);

  const renderEvent = ({ item }: { item: EventSummary }) => (
    <EventCard
      event={toEventCard(item)}
      variant="feature"
      category={
        item.category !== 'other' ? capitalize(item.category) : undefined
      }
      goingCount={item.goingCount}
    />
  );

  const renderFooter = () => {
    if (isFetchingNextPage) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (!hasNextPage && visibleEvents.length > 0) {
      return <Text style={styles.endText}>You've reached the end</Text>;
    }
    return null;
  };

  const header = (
    <Header title={filter ? TITLES[filter] : 'Explore Events'} showBack>
      <SearchBar
        placeholder="Search events"
        value={query}
        onChangeText={setQuery}
        style={styles.search}
      />
      {filter !== 'communities' && (
        <ChipRow
          options={TIME_FILTERS}
          value={timeFilter}
          onChange={setTimeFilter}
        />
      )}
      {isNear && radiusMiles && (
        <View style={styles.radiusRow}>
          <Text style={[typography.caption, styles.radiusLabel]}>Within</Text>
          <View style={{ flex: 1 }}>
            <ChipRow
              options={RADIUS_OPTIONS}
              value={radiusMiles}
              onChange={setRadiusMiles}
              style={styles.radiusChips}
            />
          </View>
        </View>
      )}
    </Header>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        {header}
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {header}

      {visibleEvents.length > 0 ? (
        <FlatList
          data={visibleEvents}
          keyExtractor={(item) => item.id}
          renderItem={renderEvent}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.lg }} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={renderFooter}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <View style={styles.centered}>
          {eventsQuery.isError ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="Couldn't load events"
              actionLabel="Retry"
              onAction={() => eventsQuery.refetch()}
            />
          ) : needsLocation ? (
            <EmptyState
              icon="location-outline"
              title="Where are you?"
              message="Add your city to your profile, or allow location access, to see events near you."
              actionLabel="Set your city"
              onAction={() => router.push('/settings/profile')}
            />
          ) : (
            <EmptyState
              icon="calendar-outline"
              title="No events found"
              message={
                isNear
                  ? 'Try a larger distance or a different time range'
                  : 'Try a different time range or check back later'
              }
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  search: {
    marginHorizontal: GUTTER,
  },
  radiusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: GUTTER,
  },
  radiusLabel: { marginRight: spacing.sm },
  radiusChips: { paddingLeft: 0 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 80,
  },
  list: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    paddingBottom: 100,
  },
  footerLoader: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  endText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
});
