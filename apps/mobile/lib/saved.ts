import { Alert } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useAuth } from '../contexts/AuthContext';
import type { EventCardData } from '../types/event';

/** The user's saved events, newest save first, and a toggle that's stored */
export function useSavedEvents() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const queryKey = ['saved-events', userId];

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<EventCardData[]> => {
      const { data, error } = await supabase
        .from('saved_events')
        .select(
          `created_at, event:events(id, title, cover_image_url, start_time,
           location, city_region, is_online, visibility, deleted_at)`
        )
        .eq('user_id', userId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      // The event is null when it's no longer visible to this user
      return data.flatMap(({ event: e }) =>
        e && !e.deleted_at
          ? [
              {
                id: e.id,
                title: e.title,
                image: e.cover_image_url ?? '',
                date: new Date(e.start_time),
                location: e.is_online
                  ? 'Online event'
                  : [e.location, e.city_region].filter(Boolean).join(', '),
                hostName: '',
                rsvpStatus: 'none' as const,
                isPast: new Date(e.start_time).getTime() < Date.now(),
                isPrivate: e.visibility !== 'public',
              },
            ]
          : []
      );
    },
    enabled: !!userId,
  });
  const events = query.data ?? [];

  const { mutate, isPending, variables } = useMutation({
    mutationFn: async ({ id, save }: { id: string; save: boolean }) => {
      const table = supabase.from('saved_events');
      const { error } = save
        ? await table.insert({ user_id: userId!, event_id: id })
        : await table.delete().eq('user_id', userId!).eq('event_id', id);
      // 23505: already saved, e.g. from another device
      if (error && error.code !== '23505') throw error;
    },
    onError: () =>
      Alert.alert('Could not save', 'Please check your connection and retry.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const isSaved = (id: string) =>
    isPending && variables.id === id
      ? variables.save
      : events.some((e) => e.id === id);

  return {
    events,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    isSaved,
    toggleSaved: (id: string) => {
      if (!userId) Alert.alert('Sign in to save events');
      else if (!isPending) mutate({ id, save: !isSaved(id) });
    },
  };
}
