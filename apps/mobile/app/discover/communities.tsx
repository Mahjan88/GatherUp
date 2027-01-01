import { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import Header from '../../components/Header';
import {
  Avatar,
  Button,
  ChipRow,
  EmptyState,
  Ionicons,
  SearchBar,
} from '../../components/ui';
import {
  fetchCommunities,
  useCommunityFollows,
  type CommunityFilter,
  type CommunitySummary,
} from '../../lib/communities';
import { useAuth } from '../../contexts/AuthContext';
import {
  colors,
  radius,
  shadows,
  spacing,
  typography,
  GUTTER,
} from '../../theme';

const FILTERS: { value: CommunityFilter; label: string }[] = [
  { value: 'for-you', label: 'For You' },
  { value: 'nearby', label: 'Nearby' },
  { value: 'popular', label: 'Popular' },
  { value: 'new', label: 'New' },
];

const PAGE_SIZE = 10;

const formatCount = (n: number): string =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`;

const AVATAR_SIZE = 52;

function CommunityCard({
  item,
  following,
  onPress,
  onFollow,
}: {
  item: CommunitySummary;
  following: boolean;
  onPress: () => void;
  onFollow: () => void;
}) {
  const meta = [`${formatCount(item.member_count)} members`, item.city]
    .filter(Boolean)
    .join(' · ');

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.9}>
      {item.cover_image_url ? (
        <Image source={{ uri: item.cover_image_url }} style={styles.banner} />
      ) : (
        <View style={[styles.banner, styles.bannerFallback]}>
          <Ionicons name="people-outline" size={28} color={colors.primary} />
        </View>
      )}
      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <Avatar name={item.name} size={AVATAR_SIZE} style={styles.avatar} />
          <Button
            label={following ? 'Following' : 'Follow'}
            size="sm"
            variant={following ? 'outline' : 'primary'}
            onPress={onFollow}
          />
        </View>
        <Text style={typography.h3} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={[typography.caption, { marginTop: 2 }]} numberOfLines={1}>
          {meta}
        </Text>
        {!!item.description && (
          <Text style={styles.description} numberOfLines={2}>
            {item.description}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

export default function SeeAllCommunitiesScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const { isFollowing, toggleFollow } = useCommunityFollows();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CommunityFilter>('nearby');
  const city = profile?.city;

  const {
    data,
    isLoading: loading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage: loadingMore,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ['discover-communities', filter, city],
    queryFn: ({ pageParam }) =>
      fetchCommunities({ filter, city, offset: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.length < PAGE_SIZE ? undefined : pages.length * PAGE_SIZE,
  });
  const loadMore = () => {
    if (hasNextPage && !loadingMore) fetchNextPage();
  };

  // TODO: search server-side
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.pages.flat() ?? []).filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.city ?? '').toLowerCase().includes(q)
    );
  }, [data, query]);

  const needsCity = filter === 'nearby' && !city?.trim();

  const renderCommunity = ({ item }: { item: CommunitySummary }) => (
    <CommunityCard
      item={item}
      following={isFollowing(item.id)}
      onPress={() => router.push(`/community/${item.id}`)}
      onFollow={() => toggleFollow(item.id)}
    />
  );

  const renderFooter = () => {
    if (loadingMore) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (!hasNextPage && visible.length > 0) {
      return <Text style={styles.endText}>You've reached the end</Text>;
    }
    return null;
  };

  const header = (
    <Header
      title={filter === 'nearby' ? 'Communities Near You' : 'Communities'}
      showBack
    >
      <SearchBar
        placeholder="Search communities"
        value={query}
        onChangeText={setQuery}
        style={styles.search}
      />
      <ChipRow options={FILTERS} value={filter} onChange={setFilter} />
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

      {visible.length > 0 ? (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          renderItem={renderCommunity}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.lg }} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={renderFooter}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <View style={styles.centered}>
          {isError ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="Couldn't load communities"
              actionLabel="Retry"
              onAction={() => refetch()}
            />
          ) : needsCity ? (
            <EmptyState
              icon="location-outline"
              title="Where are you?"
              message="Add your city to your profile to see local communities."
              actionLabel="Set your city"
              onAction={() => router.push('/settings/profile')}
            />
          ) : (
            <EmptyState
              icon="people-outline"
              title="No communities found"
              message={
                filter === 'nearby'
                  ? `Nothing in ${city} yet. Try Popular or New.`
                  : 'Check back later, or start your own.'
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

  // Community card
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.divider,
    overflow: 'hidden',
    ...shadows.card,
  },
  banner: {
    width: '100%',
    height: 110,
  },
  bannerFallback: {
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -AVATAR_SIZE / 2,
    marginBottom: spacing.sm,
  },
  avatar: {
    borderWidth: 3,
    borderColor: colors.surface,
  },
  description: {
    ...typography.bodySecondary,
    lineHeight: 20,
    marginTop: spacing.sm,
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
