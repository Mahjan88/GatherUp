import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@gatherup/api-client';
import { api } from './api';

/**
 * accept / decline answer an invitation (decline also leaves an event you
 * joined); join RSVPs to an event you weren't invited to.
 */
export type RsvpAction = 'accept' | 'decline' | 'join';

/** Every list whose contents depend on the user's answers */
const AFFECTED = [
  'invited-events',
  'joined-events',
  'community-events',
  'discover-events',
];

/** Saves RSVP answers and keeps every screen that shows them up to date */
export function useRsvp() {
  const queryClient = useQueryClient();

  const refresh = useCallback(
    () =>
      Promise.all(
        AFFECTED.map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        )
      ),
    [queryClient]
  );

  const { mutate, isPending, variables } = useMutation({
    mutationFn: async (v: {
      eventId: string;
      action: RsvpAction;
      /** Runs once saved, before the lists reload */
      onSaved?: () => void;
    }) => {
      if (v.action === 'join') await api.events.requestToJoin(v.eventId);
      else {
        await api.events.respond(
          v.eventId,
          v.action === 'accept' ? 'joined' : 'declined'
        );
      }
      v.onSaved?.();
    },
    onError: (e) =>
      Alert.alert(
        'Something went wrong',
        e instanceof ApiError
          ? e.message
          : 'Please check your connection and try again.'
      ),
    // Returned so buttons stay busy until the lists are up to date
    onSettled: (_data, _error, v) =>
      Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: ['event', v.eventId] }),
      ]),
  });

  return {
    answer: (eventId: string, action: RsvpAction, onSaved?: () => void) => {
      if (!isPending) mutate({ eventId, action, onSaved });
    },
    /** The answer being saved for this event, if any */
    savingFor: (eventId: string) =>
      isPending && variables.eventId === eventId ? variables.action : undefined,
    isSaving: isPending,
    refresh,
  };
}

export const confirmLeave = (title: string, onLeave: () => void) =>
  Alert.alert("Can't make it?", `You'll no longer be going to ${title}.`, [
    { text: 'Keep my spot', style: 'cancel' },
    { text: "I can't go", style: 'destructive', onPress: onLeave },
  ]);
