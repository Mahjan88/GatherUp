import { ReactNode, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type {
  CommunityEvent,
  EventSummary,
  InvitedEvent,
  JoinedEvent,
} from '@gatherup/api-client';
import { formatEventDateShort } from '../../components/EventCard';
import {
  Avatar,
  Button,
  Divider,
  IconButton,
  IconName,
  Ionicons,
} from '../../components/ui';
import { api } from '../../lib/api';
import { eventPlace } from '../../lib/events';
import { confirmLeave, useRsvp } from '../../lib/rsvp';
import { useSavedEvents } from '../../lib/saved';
import { useAuth } from '../../contexts/AuthContext';
import { colors, radius, spacing, typography, shadows } from '../../theme';

/** Rows shown before "Show all" / "See All" */
const INVITES_SHOWN = 3;
const UPCOMING_SHOWN = 3;
const COMMUNITY_EVENTS_SHOWN = 3;

type McIconName = keyof typeof MaterialCommunityIcons.glyphMap;

const DISCOVER_CARDS: {
  title: string;
  subtitle: string;
  icon: McIconName;
  tint: string;
  background: string;
  href: Href;
}[] = [
  {
    title: 'For You',
    subtitle: 'Events you might love',
    icon: 'creation-outline',
    tint: colors.brand,
    background: colors.brandSoft,
    href: '/discover/events?filter=for-you',
  },
  {
    title: 'Near You',
    subtitle: 'Events happening around you',
    icon: 'map-marker-outline',
    tint: colors.warning,
    background: colors.peachSoft,
    href: '/discover/events?filter=near',
  },
  {
    title: 'Communities Near You',
    subtitle: 'Discover and follow local communities',
    icon: 'account-group-outline',
    tint: colors.lavender,
    background: colors.lavenderSoft,
    href: '/discover/communities',
  },
];

function HomeHeader() {
  const router = useRouter();
  const { session, profile } = useAuth();
  const unread = useQuery({
    queryKey: ['unread-notifications', session?.user.id],
    queryFn: () => api.notifications.getUnreadCount(),
    enabled: !!session,
  });
  const name = profile?.first_name?.trim();

  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Image
          source={require('../../assets/logo-pin.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.wordmark}>GatherUp</Text>
        <View style={{ flex: 1 }} />
        <IconButton
          name="chatbubble-ellipses-outline"
          onPress={() => router.push('/messages')}
          accessibilityLabel="Chats"
        />
        <IconButton
          name="notifications-outline"
          badge={(unread.data?.data.count ?? 0) > 0}
          onPress={() => router.push('/notifications')}
          accessibilityLabel="Notifications"
        />
        <TouchableOpacity
          onPress={() => router.navigate('/(tabs)/profile')}
          accessibilityRole="button"
          accessibilityLabel="Profile"
        >
          <Avatar uri={profile?.avatar_url} name={name} size={34} />
        </TouchableOpacity>
      </View>
      <Text style={styles.greeting}>{name ? `Hi ${name}` : 'Hi there'} 👋</Text>
      <Text
        style={typography.bodySecondary}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        Your events, communities, and what's happening around you.
      </Text>
    </View>
  );
}

function SectionHeading({
  icon,
  title,
  subtitle,
  count,
  onSeeAll,
}: {
  icon: McIconName;
  title: string;
  subtitle: string;
  /** Red bubble next to the title */
  count?: number;
  onSeeAll?: () => void;
}) {
  return (
    <View style={styles.heading}>
      <MaterialCommunityIcons name={icon} size={28} color={colors.brand} />
      <View style={{ flex: 1 }}>
        <View style={styles.headingTitleRow}>
          <Text style={styles.headingTitle} numberOfLines={1}>
            {title}
          </Text>
          {!!count && (
            <View
              style={styles.count}
              accessible
              accessibilityLabel={`${count} awaiting your reply`}
            >
              <Text style={styles.countText}>{count}</Text>
            </View>
          )}
        </View>
        <Text
          style={typography.caption}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {subtitle}
        </Text>
      </View>
      {onSeeAll && (
        <TouchableOpacity
          style={styles.seeAll}
          onPress={onSeeAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`See all: ${title}`}
        >
          <Text style={styles.seeAllText}>See All</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.brand} />
        </TouchableOpacity>
      )}
    </View>
  );
}

function MetaLine({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.metaLine}>
      <Ionicons name={icon} size={13} color={colors.textSecondary} />
      <Text style={styles.metaText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function Pill({
  label,
  icon,
  color,
  background,
}: {
  label: string;
  icon?: IconName;
  color: string;
  background: string;
}) {
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
      {icon && <Ionicons name={icon} size={12} color={color} />}
    </View>
  );
}

/** The placeholder sits under the photo, so a slow or failed one isn't blank. */
function EventPhoto({ uri }: { uri?: string | null }) {
  return (
    <View style={[styles.photo, styles.photoFallback]}>
      <Ionicons name="image-outline" size={22} color={colors.brand} />
      {uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

/**
 * Photo and details on the left, status and actions on the right. Only the
 * left part opens the event: a pressable around the whole row would hide the
 * actions from screen readers.
 */
function EventRow({
  event,
  communityName,
  status,
  actions,
}: {
  event: EventSummary;
  communityName?: string;
  status: ReactNode;
  actions: ReactNode;
}) {
  const router = useRouter();
  const place = eventPlace(event);
  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={styles.rowMain}
        activeOpacity={0.8}
        onPress={() => router.push(`/event/${event.id}`)}
      >
        <EventPhoto uri={event.coverImageUrl} />
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {event.title}
          </Text>
          {communityName && (
            <MetaLine icon="people-outline" text={communityName} />
          )}
          <MetaLine
            icon="calendar-outline"
            text={formatEventDateShort(new Date(event.startTime))}
          />
          {!!place && <MetaLine icon="location-outline" text={place} />}
        </View>
      </TouchableOpacity>
      <View style={styles.rowSide}>
        {status}
        {actions}
      </View>
    </View>
  );
}

/** One-line message for an empty or failed section */
function Notice({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.notice}>
      <Text style={[typography.bodySecondary, { flex: 1 }]}>{text}</Text>
      {actionLabel && (
        <Button
          label={actionLabel}
          size="sm"
          variant="soft"
          onPress={onAction}
        />
      )}
    </View>
  );
}

function DiscoverCard({ card }: { card: (typeof DISCOVER_CARDS)[number] }) {
  const router = useRouter();
  return (
    <TouchableOpacity
      style={[styles.discoverCard, { backgroundColor: card.background }]}
      activeOpacity={0.85}
      onPress={() => router.push(card.href)}
      accessibilityRole="button"
      accessibilityLabel={`${card.title}. ${card.subtitle}`}
    >
      {/* Faint hills along the bottom edge */}
      <View style={styles.scenery} pointerEvents="none">
        <MaterialCommunityIcons
          name="pine-tree"
          size={34}
          color={card.tint}
          style={{ marginBottom: -6 }}
        />
        <MaterialCommunityIcons
          name="image-filter-hdr"
          size={92}
          color={card.tint}
          style={{ marginLeft: -16, marginBottom: -32 }}
        />
      </View>
      <MaterialCommunityIcons name={card.icon} size={28} color={card.tint} />
      <Text style={styles.discoverTitle}>{card.title}</Text>
      <Text style={styles.discoverSubtitle}>{card.subtitle}</Text>
      <View style={styles.discoverArrow}>
        <Ionicons name="chevron-forward" size={16} color={colors.text} />
      </View>
    </TouchableOpacity>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;
  const enabled = !!session;
  const [showAllInvites, setShowAllInvites] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { answer, savingFor, isSaving, refresh } = useRsvp();
  const { isSaved, toggleSaved } = useSavedEvents();

  const invited = useQuery({
    queryKey: ['invited-events', userId],
    queryFn: () => api.events.getInvited(),
    enabled,
  });
  // Same key as the Events tab, so an answer here shows up there too
  const joined = useQuery({
    queryKey: ['joined-events', userId],
    queryFn: () => api.events.getJoined(),
    enabled,
  });
  const fromCommunities = useQuery({
    queryKey: ['community-events', userId],
    queryFn: () => api.events.getFromCommunities(),
    enabled,
  });

  // Tabs stay mounted, so check for new invitations on each visit
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const onPullToRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const invites = invited.data?.data ?? [];
  const upcoming = (joined.data?.data ?? [])
    .filter((e) => new Date(e.startTime).getTime() >= Date.now())
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const communityEvents = fromCommunities.data?.data ?? [];

  const plansLoading = invited.isLoading || joined.isLoading;
  const plansFailed = invited.isError || joined.isError;

  const openMenu = (event: JoinedEvent) =>
    Alert.alert(event.title, undefined, [
      { text: 'View event', onPress: () => router.push(`/event/${event.id}`) },
      // Hosts can't leave their own event
      ...(event.hostId === userId
        ? []
        : [
            {
              text: "I can't go",
              style: 'destructive' as const,
              onPress: () =>
                confirmLeave(event.title, () => answer(event.id, 'decline')),
            },
          ]),
      { text: 'Cancel', style: 'cancel' },
    ]);

  const renderInvite = (event: InvitedEvent) => {
    const saving = savingFor(event.id);
    return (
      <EventRow
        key={event.id}
        event={event}
        status={
          <Pill
            label="Invited"
            color={colors.brand}
            background={colors.brandSoft}
          />
        }
        actions={
          <View style={styles.inviteActions}>
            <TouchableOpacity
              style={[styles.roundButton, isSaving && styles.disabled]}
              disabled={isSaving}
              hitSlop={6}
              onPress={() => answer(event.id, 'decline')}
              accessibilityRole="button"
              accessibilityLabel={`Decline ${event.title}`}
            >
              {saving === 'decline' ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Ionicons name="close" size={16} color={colors.text} />
              )}
            </TouchableOpacity>
            <RsvpButton
              icon="checkmark"
              label="RSVP"
              accessibilityLabel={`Accept ${event.title}`}
              loading={saving === 'accept'}
              disabled={isSaving}
              onPress={() => answer(event.id, 'accept')}
            />
          </View>
        }
      />
    );
  };

  const renderUpcoming = (event: JoinedEvent) => (
    <EventRow
      key={event.id}
      event={event}
      status={
        <Pill
          label="Going"
          icon="checkmark"
          color={colors.successText}
          background={colors.successSoft}
        />
      }
      actions={
        <TouchableOpacity
          style={[styles.roundButton, styles.moreButton]}
          hitSlop={6}
          onPress={() => openMenu(event)}
          accessibilityRole="button"
          accessibilityLabel={`More options for ${event.title}`}
        >
          <Ionicons name="ellipsis-horizontal" size={16} color={colors.text} />
        </TouchableOpacity>
      }
    />
  );

  const renderCommunityEvent = (event: CommunityEvent) => {
    const saved = isSaved(event.id);
    const requested = event.myStatus === 'pending';
    return (
      <EventRow
        key={event.id}
        event={event}
        communityName={event.communityName}
        status={
          <>
            <TouchableOpacity
              onPress={() => toggleSaved(event.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                saved
                  ? `Remove ${event.title} from saved`
                  : `Save ${event.title}`
              }
            >
              <Ionicons
                name={saved ? 'heart' : 'heart-outline'}
                size={22}
                color={saved ? colors.danger : colors.textSecondary}
              />
            </TouchableOpacity>
            {event.price != null && (
              <Pill
                label={`$${event.price}`}
                color={colors.text}
                background={colors.peachSoft}
              />
            )}
          </>
        }
        actions={
          <RsvpButton
            label={
              requested
                ? 'Requested'
                : event.requiresApproval
                  ? 'Request'
                  : 'RSVP'
            }
            accessibilityLabel={
              requested
                ? `Requested to join ${event.title}`
                : event.requiresApproval
                  ? `Request to join ${event.title}`
                  : `RSVP to ${event.title}`
            }
            loading={savingFor(event.id) === 'join'}
            disabled={isSaving || requested}
            onPress={() => answer(event.id, 'join')}
          />
        }
      />
    );
  };

  const plans = [
    ...(showAllInvites ? invites : invites.slice(0, INVITES_SHOWN)).map(
      renderInvite
    ),
    ...upcoming.slice(0, UPCOMING_SHOWN).map(renderUpcoming),
  ];

  return (
    <View style={styles.container}>
      <HomeHeader />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onPullToRefresh}
            tintColor={colors.brand}
          />
        }
      >
        {/* INVITED & UPCOMING: invitations come first */}
        <View style={styles.panel}>
          <SectionHeading
            icon="email-outline"
            title="Invited & Upcoming"
            subtitle="Events you're invited to or already joined."
            count={invites.length}
            onSeeAll={() => router.navigate('/(tabs)/my-events')}
          />
          <View style={styles.panelCard}>
            <Rows>{plans}</Rows>
            {invites.length > INVITES_SHOWN && (
              <Button
                label={
                  showAllInvites
                    ? 'Show fewer invitations'
                    : `Show all ${invites.length} invitations`
                }
                variant="ghost"
                size="sm"
                onPress={() => setShowAllInvites((s) => !s)}
              />
            )}
            {plansFailed ? (
              <Notice
                text="Couldn't load all your plans."
                actionLabel="Retry"
                onAction={refresh}
              />
            ) : plansLoading ? (
              <ActivityIndicator style={styles.loader} color={colors.brand} />
            ) : (
              plans.length === 0 && (
                <Notice
                  text={
                    session
                      ? 'No invitations or plans yet.'
                      : 'Sign in to see your invitations and plans.'
                  }
                />
              )
            )}
          </View>
        </View>

        {/* FROM MY COMMUNITIES */}
        <View style={styles.panel}>
          <SectionHeading
            icon="account-group-outline"
            title="From My Communities"
            subtitle="New events from the communities you follow."
            onSeeAll={
              communityEvents.length > 0
                ? () => router.push('/discover/events?filter=communities')
                : undefined
            }
          />
          <View style={styles.panelCard}>
            {communityEvents.length > 0 ? (
              <Rows>
                {communityEvents
                  .slice(0, COMMUNITY_EVENTS_SHOWN)
                  .map(renderCommunityEvent)}
              </Rows>
            ) : fromCommunities.isError ? (
              <Notice
                text="Couldn't load community events."
                actionLabel="Retry"
                onAction={refresh}
              />
            ) : fromCommunities.isLoading ? (
              <ActivityIndicator style={styles.loader} color={colors.brand} />
            ) : (
              <Notice
                text="Follow a community to see its new events here."
                actionLabel="Find some"
                onAction={() => router.push('/discover/communities')}
              />
            )}
          </View>
        </View>

        {/* DISCOVER MORE EVENTS: the heading opens the full Explore page */}
        <View>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/discover')}
            accessibilityRole="button"
          >
            <SectionHeading
              icon="compass-outline"
              title="Discover More Events"
              subtitle="Explore events and communities beyond your circles."
            />
          </TouchableOpacity>
          <View style={styles.discoverRow}>
            {DISCOVER_CARDS.map((card) => (
              <DiscoverCard key={card.title} card={card} />
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

/** Rows with a hairline between them */
function Rows({ children }: { children: ReactNode[] }) {
  return children.map((row, i) => (
    <View key={i}>
      {i > 0 && <Divider style={styles.rowDivider} />}
      {row}
    </View>
  ));
}

function RsvpButton({
  label,
  icon,
  accessibilityLabel,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  icon?: IconName;
  accessibilityLabel: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.rsvp, disabled && styles.disabled]}
      activeOpacity={0.85}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.primaryOn} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={13} color={colors.primaryOn} />}
          <Text style={styles.rsvpText}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

/** Narrower than GUTTER so the panels have room for photo, text and actions */
const EDGE = spacing.md;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceMuted },
  scrollContent: {
    paddingHorizontal: EDGE,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  disabled: { opacity: 0.5 },
  loader: { padding: spacing.lg },

  header: {
    paddingTop: 60,
    paddingHorizontal: EDGE + spacing.sm,
    paddingBottom: spacing.md,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  logo: { width: 37, height: 32 },
  wordmark: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.brand,
    letterSpacing: -0.5,
  },
  greeting: { ...typography.h1, marginTop: spacing.lg },

  panel: { borderRadius: radius.xl, backgroundColor: colors.brandSoft },
  panelCard: {
    margin: 5,
    marginTop: 0,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  headingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headingTitle: { ...typography.h3, fontWeight: '700', flexShrink: 1 },
  count: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, fontWeight: '700', color: colors.primaryOn },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { fontSize: 13, fontWeight: '700', color: colors.brand },

  row: {
    flexDirection: 'row',
    gap: 6,
    padding: spacing.sm,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowDivider: { marginHorizontal: spacing.sm },
  photo: {
    width: 74,
    height: 64,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  photoFallback: {
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  rowSide: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { flex: 1, fontSize: 11.5, color: colors.textSecondary },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  pillText: { fontSize: 11, fontWeight: '700' },
  inviteActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roundButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButton: { borderColor: colors.border },
  rsvp: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 60,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  rsvpText: { fontSize: 12, fontWeight: '700', color: colors.primaryOn },

  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },

  discoverRow: { flexDirection: 'row', gap: spacing.sm },
  discoverCard: {
    flex: 1,
    minHeight: 168,
    padding: spacing.md,
    paddingBottom: 46,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  discoverTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginTop: spacing.xs,
  },
  discoverSubtitle: {
    fontSize: 11.5,
    lineHeight: 15,
    color: colors.textSecondary,
    marginTop: 2,
  },
  discoverArrow: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  scenery: {
    position: 'absolute',
    left: -4,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    opacity: 0.14,
  },
});
