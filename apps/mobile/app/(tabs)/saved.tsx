import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Header from '../../components/Header';
import EventCard from '../../components/EventCard';
import { Divider, EmptyState } from '../../components/ui';
import { useSavedEvents } from '../../lib/saved';
import { colors, spacing, GUTTER } from '../../theme';

export default function SavedScreen() {
  const router = useRouter();
  const { events, isLoading, isError, refetch } = useSavedEvents();

  return (
    <View style={styles.container}>
      <Header title="Saved" showNotificationBell={false} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {events.length > 0 ? (
          events.map((event, i) => (
            <View key={event.id}>
              {i > 0 && <Divider />}
              <EventCard event={event} variant="past" />
            </View>
          ))
        ) : isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="Couldn't load saved events"
            actionLabel="Retry"
            onAction={() => refetch()}
          />
        ) : (
          <EmptyState
            icon="bookmark-outline"
            title="No saved events"
            message="Save an event to find it here later."
            actionLabel="Explore events"
            onAction={() => router.push('/discover')}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    paddingBottom: 100,
  },
});
