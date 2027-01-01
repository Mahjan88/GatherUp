import { Alert } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useAuth } from '../contexts/AuthContext';

export interface CommunitySummary {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  member_count: number;
  cover_image_url: string | null;
  description: string | null;
}

export type CommunityFilter = 'for-you' | 'nearby' | 'popular' | 'new';

/**
 * Public communities people can discover. `nearby` means the same city as the
 * user's profile: communities only store a city name, not coordinates.
 */
export async function fetchCommunities({
  filter,
  city,
  offset = 0,
  limit,
}: {
  filter: CommunityFilter;
  city?: string | null;
  offset?: number;
  limit: number;
}): Promise<CommunitySummary[]> {
  let query = supabase
    .from('communities')
    .select(
      'id, name, city, category, member_count, cover_image_url, description'
    )
    .eq('visibility', 'public')
    .eq('is_discoverable', true)
    .is('deleted_at', null);

  if (filter === 'nearby') {
    if (!city?.trim()) return [];
    // ilike for case; the prefix also matches "San Jose, CA"
    query = query.ilike('city', `${city.trim().replace(/[\\%_]/g, '\\$&')}%`);
  }
  // TODO: personalize 'for-you'; until then it's the biggest communities
  query =
    filter === 'new'
      ? query.order('created_at', { ascending: false })
      : query.order('member_count', { ascending: false });

  const { data, error } = await query
    .order('id')
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return data;
}

/** The communities the user follows, and a toggle that saves the change */
export function useCommunityFollows() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const queryKey = ['followed-communities', userId];

  const { data: followedIds = [] } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('community_follows')
        .select('community_id')
        .eq('follower_id', userId!);
      if (error) throw error;
      return data.map((f) => f.community_id);
    },
    enabled: !!userId,
  });

  const { mutate, isPending, variables } = useMutation({
    mutationFn: async ({ id, follow }: { id: string; follow: boolean }) => {
      const follows = supabase.from('community_follows');
      const { error } = follow
        ? await follows.insert({ follower_id: userId!, community_id: id })
        : await follows
            .delete()
            .eq('follower_id', userId!)
            .eq('community_id', id);
      // 23505: already following, e.g. from another device
      if (error && error.code !== '23505') throw error;
    },
    onError: () =>
      Alert.alert('Could not save', 'Please check your connection and retry.'),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['community-events'] }),
      ]),
  });

  const isFollowing = (id: string) =>
    isPending && variables.id === id
      ? variables.follow
      : followedIds.includes(id);

  return {
    isFollowing,
    toggleFollow: (id: string) => {
      if (!userId) {
        Alert.alert('Sign in to follow communities');
        return;
      }
      if (!isPending) mutate({ id, follow: !isFollowing(id) });
    },
  };
}
