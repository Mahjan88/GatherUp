import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@gatherup/api-client';
import type {
  ImportedTicketmasterEvent,
  TicketmasterEvent,
} from '@gatherup/types';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { getUserLocation, profilePlace } from '../lib/location';
import { Button, TextField } from './ui';
import { colors, radius, spacing, typography } from '../theme';

const isLink = (value: string) => /^https?:\/\//i.test(value.trim());

const isUnauthorized = (error: unknown) =>
  error instanceof ApiError && error.statusCode === 401;

/** Shows within this distance are listed under "Shows near …" */
const NEAR_MILES = 100;

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  CA: 'Canada',
};

/**
 * Splits distance-sorted results into shows near the user and everything
 * else, e.g. "Shows near Seattle, WA" then "Shows in United States".
 */
function groupByDistance(events: TicketmasterEvent[], place: string) {
  const isNear = (e: TicketmasterEvent) =>
    e.distanceMiles !== null && e.distanceMiles <= NEAR_MILES;
  const rest = events.filter((e) => !isNear(e));
  const countries = Object.keys(COUNTRY_NAMES)
    .filter((code) => rest.some((e) => e.countryCode === code))
    .map((code) => COUNTRY_NAMES[code]);
  const sections = [
    { title: `Shows near ${place}`, events: events.filter(isNear) },
  ];
  // The near section stays even when empty, to say nothing is close by
  if (rest.length) {
    sections.push({
      title: `Shows in ${countries.join(' and ') || 'other cities'}`,
      events: rest,
    });
  }
  return sections;
}

export function formatWhen(e: TicketmasterEvent) {
  if (!e.localDate) return 'Date TBA';
  const date = new Date(`${e.localDate}T${e.localTime ?? '00:00:00'}`);
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(e.localTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export default function TicketmasterSearch({
  onSelect,
}: {
  onSelect: (imported: ImportedTicketmasterEvent) => void;
}) {
  const { session, profile, signOut } = useAuth();
  const [keyword, setKeyword] = useState('');
  const [city, setCity] = useState('');
  const [submitted, setSubmitted] = useState<{
    keyword: string;
    city: string;
  } | null>(null);

  // Looked up once when this opens, so results can be sorted nearest first
  const location = useQuery({
    queryKey: ['user-location', profile?.city ?? null, profile?.state ?? null],
    queryFn: () => getUserLocation(profile?.city, profile?.state),
    enabled: !!session,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const near = location.data ?? null;

  const { data, isFetching, error } = useQuery({
    queryKey: ['ticketmaster-search', submitted, near],
    queryFn: async () => {
      if (isLink(submitted!.keyword)) {
        const { data } = await api.ticketmaster.resolveUrl(
          submitted!.keyword,
          near
        );
        return data;
      }
      const { data } = await api.ticketmaster.search({
        keyword: submitted!.keyword,
        city: submitted!.city || undefined,
        near,
      });
      return { kind: 'search' as const, events: data };
    },
    // Wait for the location so the list isn't fetched twice
    enabled: !!submitted && !location.isPending,
    staleTime: 5 * 60 * 1000,
  });

  // Links the event to external_events before prefilling the form
  const importMutation = useMutation({
    mutationFn: (e: TicketmasterEvent) => api.ticketmaster.importEvent(e.id),
    onSuccess: ({ data }) => onSelect(data),
  });

  const search = () => {
    if (!keyword.trim()) return;
    setSubmitted({ keyword: keyword.trim(), city: city.trim() });
  };

  const results = data?.events ?? [];
  const heading =
    data?.kind === 'event'
      ? data.match
        ? 'Found the show from your link'
        : "We couldn't confirm the exact show. Pick it below."
      : data?.kind === 'artist'
        ? data.attraction
          ? `Upcoming shows for ${data.attraction.name}. Pick a date.`
          : 'No artist found for that link.'
        : null;
  // A confirmed link is a single show, so it isn't grouped
  const sections =
    near && results.length > 0 && !(data?.kind === 'event' && data.match)
      ? groupByDistance(
          results,
          near.source === 'profile'
            ? profilePlace(profile?.city, profile?.state)
            : 'you'
        )
      : [{ title: null, events: results }];
  const linkMode = isLink(keyword);
  const anyError = error || importMutation.error;

  // Every Ticketmaster route needs an account. signOut also ends guest mode,
  // which sends the user to welcome to sign in or sign up.
  if (!session || isUnauthorized(anyError)) {
    return (
      <View style={styles.signIn}>
        <Text style={styles.signInTitle}>
          {session
            ? 'Your session has expired'
            : 'Sign in to import from Ticketmaster'}
        </Text>
        <Text style={styles.signInText}>
          You need a GatherUp account to find shows and create events.
        </Text>
        <Button
          label={session ? 'Sign in again' : 'Sign in or sign up'}
          onPress={signOut}
          fullWidth
        />
      </View>
    );
  }

  return (
    <View>
      <TextField
        icon="search-outline"
        placeholder="Search, or paste a Ticketmaster link"
        value={keyword}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setKeyword}
        onSubmitEditing={search}
        returnKeyType="search"
      />
      {!linkMode && (
        <TextField
          icon="map-outline"
          placeholder="City (optional)"
          value={city}
          onChangeText={setCity}
          onSubmitEditing={search}
          returnKeyType="search"
        />
      )}
      <Button
        label={linkMode ? 'Find this event' : 'Search Ticketmaster'}
        onPress={search}
        disabled={!keyword.trim()}
        loading={isFetching || (!!submitted && location.isPending)}
        fullWidth
      />

      {isFetching && (
        <ActivityIndicator style={styles.status} color={colors.primary} />
      )}

      {!!heading && !isFetching && (
        <Text style={[styles.status, styles.headingText]}>{heading}</Text>
      )}

      {!!anyError && (
        <Text style={[styles.status, styles.errorText]}>
          {(anyError as Error).message}
        </Text>
      )}

      {submitted && !isFetching && !error && results.length === 0 && (
        <Text style={[styles.status, styles.emptyText]}>
          No upcoming events found. Try a different search.
        </Text>
      )}

      {!isFetching &&
        sections.map((section) => (
          <View key={section.title ?? 'results'} style={styles.results}>
            {section.title && (
              <Text style={styles.sectionTitle}>{section.title}</Text>
            )}
            {section.title && section.events.length === 0 && (
              <Text style={styles.emptyText}>
                No upcoming shows within {NEAR_MILES} miles
              </Text>
            )}
            {section.events.map((e) => (
              <TouchableOpacity
                key={e.id}
                style={styles.result}
                onPress={() => importMutation.mutate(e)}
                disabled={importMutation.isPending}
                activeOpacity={0.8}
              >
                <ShowImage uri={e.imageUrl} style={styles.thumb} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultTitle} numberOfLines={2}>
                    {e.name}
                  </Text>
                  <Text style={styles.resultMeta}>{formatWhen(e)}</Text>
                  <Text style={styles.resultMeta} numberOfLines={1}>
                    {[
                      e.venueName,
                      e.cityRegion,
                      e.distanceMiles !== null &&
                        `${Math.round(e.distanceMiles).toLocaleString()} mi`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {importMutation.isPending &&
                  importMutation.variables?.id === e.id && (
                    <ActivityIndicator color={colors.primary} />
                  )}
              </TouchableOpacity>
            ))}
          </View>
        ))}

      <Text style={styles.attribution}>
        Event data provided by Ticketmaster
      </Text>
    </View>
  );
}

/**
 * A show's picture, or a ticket icon when there is none or it fails to load
 * (for example when a network proxy's certificate isn't trusted on the device).
 */
export function ShowImage({
  uri,
  style,
}: {
  uri: string | null;
  style: StyleProp<ImageStyle>;
}) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.imageFallback]}>
        <Ionicons name="ticket-outline" size={22} color={colors.textMuted} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={style}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  signIn: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  signInTitle: {
    ...typography.label,
    textAlign: 'center',
  },
  signInText: {
    ...typography.bodySecondary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  status: {
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  errorText: {
    ...typography.bodySecondary,
    color: colors.danger,
  },
  headingText: {
    ...typography.label,
  },
  emptyText: {
    ...typography.bodySecondary,
  },
  results: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.label,
    marginBottom: spacing.xs,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  thumb: {
    width: 88,
    height: 56,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  resultTitle: {
    ...typography.label,
  },
  resultMeta: {
    ...typography.caption,
    marginTop: 2,
  },
  attribution: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
