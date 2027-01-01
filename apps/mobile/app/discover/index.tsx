import { useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import Header from '../../components/Header';
import EventCard from '../../components/EventCard';
import {
  SearchBar,
  ChipRow,
  SectionHeader,
  EmptyState,
  FAB,
  Button,
  Ionicons,
  IconName,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fetchCommunities, type CommunitySummary } from '../../lib/communities';
import { timeWindow, toEventCard } from '../../lib/events';
import { useAuth } from '../../contexts/AuthContext';
import {
  colors,
  radius,
  spacing,
  typography,
  shadows,
  GUTTER,
} from '../../theme';

type CategoryFilter =
  | 'all'
  | 'networking'
  | 'party'
  | 'workshop'
  | 'conference'
  | 'social'
  | 'sports'
  | 'other';

const CATEGORIES: { value: CategoryFilter; label: string; icon?: IconName }[] =
  [
    { value: 'all', label: 'All' },
    { value: 'networking', label: 'Networking', icon: 'briefcase-outline' },
    { value: 'party', label: 'Party', icon: 'musical-notes-outline' },
    { value: 'workshop', label: 'Workshop', icon: 'construct-outline' },
    { value: 'conference', label: 'Conference', icon: 'mic-outline' },
    { value: 'social', label: 'Social', icon: 'people-outline' },
    { value: 'sports', label: 'Sports', icon: 'basketball-outline' },
    { value: 'other', label: 'Other', icon: 'ellipsis-horizontal' },
  ];

const formatMembers = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : `${n}`;

function CommunityTile({ community }: { community: CommunitySummary }) {
  const router = useRouter();
  return (
    <TouchableOpacity
      style={styles.communityTile}
      activeOpacity={0.9}
      onPress={() => router.push(`/community/${community.id}`)}
    >
      {community.cover_image_url ? (
        <Image
          source={{ uri: community.cover_image_url }}
          style={styles.communityImage}
        />
      ) : (
        <View style={[styles.communityImage, styles.communityFallback]}>
          <Ionicons name="people-outline" size={26} color={colors.primary} />
        </View>
      )}
      <View style={styles.communityBody}>
        <Text style={styles.communityName} numberOfLines={1}>
          {community.name}
        </Text>
        <Text style={typography.caption} numberOfLines={1}>
          {formatMembers(community.member_count)} members
          {community.city ? ` · ${community.city}` : ''}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export default function ExploreScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');

  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const category = activeCategory === 'all' ? undefined : activeCategory;
  const city = profile?.city;

  const forYouQuery = useQuery({
    queryKey: ['discover-events', 'explore-for-you', userId, category],
    queryFn: () =>
      session
        ? api.events.getRecommended({ category, limit: 10 })
        : api.events.list({
            ...timeWindow('all'),
            visibility: 'public',
            status: 'published',
            order: 'asc',
            category,
            limit: 10,
          }),
  });
  const weekendQuery = useQuery({
    queryKey: ['discover-events', 'explore-weekend', category],
    queryFn: () =>
      api.events.list({
        ...timeWindow('weekend'),
        visibility: 'public',
        status: 'published',
        order: 'asc',
        category,
        limit: 8,
      }),
  });
  const communitiesQuery = useQuery({
    queryKey: ['discover-communities', 'explore', city],
    queryFn: () => fetchCommunities({ filter: 'nearby', city, limit: 5 }),
  });

  // TODO: search server-side; this only narrows what's already on screen
  const q = searchQuery.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const forYou = (forYouQuery.data?.data ?? []).filter((e) => matches(e.title));
  const weekend = (weekendQuery.data?.data ?? []).filter((e) =>
    matches(e.title)
  );
  const communities = (communitiesQuery.data ?? []).filter((c) =>
    matches(c.name)
  );

  return (
    <View style={styles.container}>
      <Header title="Explore" showBack>
        <View style={styles.searchWrap}>
          <SearchBar
            placeholder="Search events or communities"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </Header>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <ChipRow
          options={CATEGORIES}
          value={activeCategory}
          onChange={setActiveCategory}
          style={styles.chips}
        />

        {/* FOR YOU */}
        <View style={styles.section}>
          <SectionHeader
            title="For You"
            onAction={() => router.push('/discover/events?filter=for-you')}
          />
          {forYou.length > 0 ? (
            <View style={styles.featureList}>
              {forYou.map((event) => (
                <EventCard
                  key={event.id}
                  event={toEventCard(event)}
                  variant="feature"
                  goingCount={event.goingCount}
                />
              ))}
            </View>
          ) : forYouQuery.isLoading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <EmptyState
              icon="compass-outline"
              title="Nothing here yet"
              message="Join a few events or follow communities and we'll tailor picks for you."
              actionLabel="Browse events"
              onAction={() => router.push('/discover/events')}
            />
          )}
        </View>

        {/* THIS WEEKEND */}
        <View style={styles.section}>
          <SectionHeader
            title="This Weekend"
            onAction={() => router.push('/discover/events')}
          />
          {weekend.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rail}
            >
              {weekend.map((event) => (
                <EventCard
                  key={event.id}
                  event={toEventCard(event)}
                  variant="compact"
                  goingCount={event.goingCount}
                />
              ))}
            </ScrollView>
          ) : (
            <View style={styles.inlineEmpty}>
              <Ionicons
                name="calendar-clear-outline"
                size={20}
                color={colors.textMuted}
              />
              <Text style={[typography.bodySecondary, { flex: 1 }]}>
                No events this weekend yet.
              </Text>
              <Button
                label="Host one"
                size="sm"
                variant="soft"
                onPress={() => router.push('/event/create')}
              />
            </View>
          )}
        </View>

        {/* COMMUNITIES NEAR YOU */}
        <View style={styles.section}>
          <SectionHeader
            title="Communities Near You"
            onAction={() => router.push('/discover/communities')}
          />
          {communities.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rail}
            >
              {communities.map((c) => (
                <CommunityTile key={c.id} community={c} />
              ))}
            </ScrollView>
          ) : (
            <EmptyState
              icon="people-outline"
              title="No communities found nearby"
              message="Update your location in settings to discover local communities."
              actionLabel="Explore communities"
              onAction={() => router.push('/discover/communities')}
            />
          )}
        </View>
      </ScrollView>

      <FAB onPress={() => router.push('/event/create')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  searchWrap: { paddingHorizontal: GUTTER },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 100 },
  chips: { paddingTop: spacing.xs, paddingBottom: spacing.lg },
  section: { marginBottom: spacing.xxl },
  featureList: { paddingHorizontal: GUTTER, gap: spacing.lg },
  rail: {
    paddingHorizontal: GUTTER,
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  inlineEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: GUTTER,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  communityTile: {
    width: 170,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.divider,
    overflow: 'hidden',
    ...shadows.card,
  },
  communityImage: { width: '100%', height: 90 },
  communityFallback: {
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  communityBody: { padding: 10, gap: 2 },
  communityName: { fontSize: 14, fontWeight: '700', color: colors.text },
});
